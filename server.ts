import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  buildInitialDatabase,
  loadOrInitDatabase,
  saveDatabase,
} from './server/dataLoader.ts';
import type {
  AppDatabase,
  ChillerMeasurement,
  MaintenancePlan,
  MeasurementThresholds,
  OfficialDocument,
  SystemGroup,
  UserRole,
  WorkOrder,
} from './src/types/operations.ts';
import {
  detectAnomalies,
  extractEquipmentCodes,
  extractLocation,
  parseMarkdownReport,
} from './src/utils/operationsLogic.ts';

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = path.resolve(process.cwd(), 'data', 'db.json');
const ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');

let db: AppDatabase = loadOrInitDatabase(DB_PATH, ASSETS_DIR);

function persistAndSync() {
  db.anomalies = detectAnomalies(db.workOrders);
  saveDatabase(DB_PATH, db);
}

function getRole(req: express.Request): UserRole {
  const raw = String(req.headers['x-user-role'] || 'leader').toLowerCase();
  if (raw === 'admin' || raw === 'leader' || raw === 'operator' || raw === 'technician' || raw === 'viewer') {
    return raw;
  }
  return 'viewer';
}

function requireRole(allowed: UserRole[]) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const role = getRole(req);
    if (!allowed.includes(role)) {
      res.status(403).json({
        error: `Vai trò "${role}" không có quyền thực hiện thao tác này.`,
      });
      return;
    }
    next();
  };
}

function addAudit(
  user: string,
  role: UserRole,
  action: string,
  targetType: string,
  targetId: string,
  details: string
) {
  db.lastUpdated = new Date().toISOString();
  db.auditLogs.unshift({
    id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    user,
    role,
    action,
    targetType,
    targetId,
    details,
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, workOrders: db.workOrders.length });
  });

  app.get('/api/db', (_req, res) => {
    res.json(db);
  });

  // Create new WorkOrder
  app.post(
    '/api/work-orders',
    requireRole(['admin', 'leader', 'operator']),
    (req, res) => {
      const role = getRole(req);
      const body = req.body as Partial<WorkOrder>;
      if (!body.content || !body.content.trim()) {
        res.status(400).json({ error: 'Nội dung công việc không được để trống.' });
        return;
      }
      const id = `WO-MANUAL-${Date.now().toString().slice(-6)}`;
      const eq = body.equipmentCode?.trim() || extractEquipmentCodes(body.content).slice(0, 2).join(', ') || 'Chung';
      const newWo: WorkOrder = {
        id,
        recordedDate: body.recordedDate || new Date().toLocaleDateString('vi-VN'),
        systemGroup: body.systemGroup || 'power_lighting',
        subsystem: body.subsystem || 'Nhập trực tiếp',
        equipmentCode: eq,
        location: body.location?.trim() || extractLocation(body.content),
        content: body.content.trim(),
        basis: body.basis || 'Nhập thủ công',
        workType: body.workType || 'Kế hoạch',
        priority: body.priority || 'Trung bình',
        assignedTeam: body.assignedTeam || 'Đội VH Điện QT',
        assignee: body.assignee || 'Chưa gán cụ thể',
        dueDate: body.dueDate || undefined,
        completedDate: body.status === 'Đã xong' ? body.completedDate || new Date().toLocaleDateString('vi-VN') : undefined,
        status: body.status || 'Mới',
        rootCause: body.rootCause || 'Chưa xác định',
        resolution: body.resolution || '',
        result: body.result || '',
        notes: body.notes || '',
        isCarryover: body.status !== 'Đã xong',
        carryoverCount: 0,
        needsConfirmation: false,
        rawText: body.content.trim(),
        sourceFile: 'Nhập trực tiếp trên hệ thống',
        sourceReports: ['Nhập trực tiếp trên hệ thống'],
        updatedBy: body.updatedBy || role,
        updatedAt: new Date().toISOString(),
        updates: [
          {
            id: `UPD-${Date.now()}`,
            timestamp: new Date().toLocaleDateString('vi-VN'),
            author: body.updatedBy || role,
            note: `Tạo mới công việc (${body.status || 'Mới'})`,
            newStatus: body.status || 'Mới',
            sourceFile: 'Nhập trực tiếp',
          },
        ],
      };
      db.workOrders.unshift(newWo);
      addAudit(body.updatedBy || role, role, 'CREATE_WORK_ORDER', 'workOrder', id, newWo.content.slice(0, 80));
      persistAndSync();
      res.status(201).json(newWo);
    }
  );

  // Update WorkOrder fields (preserving ID)
  app.patch(
    '/api/work-orders/:id',
    requireRole(['admin', 'leader', 'operator', 'technician']),
    (req, res) => {
      const role = getRole(req);
      const { id } = req.params;
      const idx = db.workOrders.findIndex((w) => w.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Không tìm thấy công việc.' });
        return;
      }
      const prev = db.workOrders[idx];
      const patch = req.body as Partial<WorkOrder>;
      const updated: WorkOrder = {
        ...prev,
        ...patch,
        id: prev.id, // Never change ID
        rawText: prev.rawText, // Never destroy original rawText
        updatedBy: patch.updatedBy || role,
        updatedAt: new Date().toISOString(),
      };
      if (patch.status && patch.status !== prev.status) {
        updated.updates = [
          ...prev.updates,
          {
            id: `UPD-${Date.now()}`,
            timestamp: new Date().toLocaleDateString('vi-VN'),
            author: patch.updatedBy || role,
            note: patch.resolution || patch.notes || `Cập nhật trạng thái: ${prev.status} → ${patch.status}`,
            newStatus: patch.status,
            sourceFile: 'Cập nhật trên hệ thống',
          },
        ];
        if (patch.status === 'Đã xong' && !updated.completedDate) {
          updated.completedDate = new Date().toLocaleDateString('vi-VN');
        }
      }
      db.workOrders[idx] = updated;
      addAudit(updated.updatedBy || role, role, 'UPDATE_WORK_ORDER', 'workOrder', id, `Trạng thái: ${updated.status}`);
      persistAndSync();
      res.json(updated);
    }
  );

  // Append an update entry to WorkOrder
  app.post(
    '/api/work-orders/:id/updates',
    requireRole(['admin', 'leader', 'operator', 'technician']),
    (req, res) => {
      const role = getRole(req);
      const { id } = req.params;
      const idx = db.workOrders.findIndex((w) => w.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Không tìm thấy công việc.' });
        return;
      }
      const { note, newStatus, author, completedDate, rootCause, resolution } = req.body as {
        note: string;
        newStatus?: WorkOrder['status'];
        author?: string;
        completedDate?: string;
        rootCause?: string;
        resolution?: string;
      };
      const prev = db.workOrders[idx];
      const nextStatus = newStatus || prev.status;
      const updEntry = {
        id: `UPD-${Date.now()}`,
        timestamp: new Date().toLocaleDateString('vi-VN'),
        author: author || role,
        note: note || `Cập nhật ${nextStatus}`,
        newStatus: nextStatus,
        sourceFile: 'Cập nhật trên hệ thống',
      };
      const updated: WorkOrder = {
        ...prev,
        status: nextStatus,
        rootCause: rootCause !== undefined ? rootCause : prev.rootCause,
        resolution: resolution !== undefined ? resolution : prev.resolution,
        completedDate:
          nextStatus === 'Đã xong'
            ? completedDate || prev.completedDate || new Date().toLocaleDateString('vi-VN')
            : prev.completedDate,
        updatedBy: author || role,
        updatedAt: new Date().toISOString(),
        updates: [...prev.updates, updEntry],
      };
      db.workOrders[idx] = updated;
      addAudit(author || role, role, 'APPEND_WORK_ORDER_UPDATE', 'workOrder', id, updEntry.note.slice(0, 80));
      persistAndSync();
      res.json(updated);
    }
  );

  // Measurements
  app.post(
    '/api/measurements',
    requireRole(['admin', 'leader', 'operator', 'technician']),
    (req, res) => {
      const role = getRole(req);
      const body = req.body as Partial<ChillerMeasurement>;
      if (!body.chillerCode || !body.measuredDate) {
        res.status(400).json({ error: 'Thiếu mã Chiller hoặc ngày đo.' });
        return;
      }
      const meas: ChillerMeasurement = {
        id: `MEAS-${Date.now()}`,
        measuredDate: body.measuredDate,
        chillerCode: body.chillerCode,
        evapApproach: body.evapApproach ?? null,
        condApproach: body.condApproach ?? null,
        phLevel: body.phLevel ?? null,
        measuredBy: body.measuredBy || role,
        notes: body.notes || '',
        sourceFile: 'Nhập trực tiếp',
      };
      db.measurements.unshift(meas);
      addAudit(meas.measuredBy, role, 'ADD_MEASUREMENT', 'measurement', meas.id, `${meas.chillerCode} (${meas.measuredDate})`);
      persistAndSync();
      res.status(201).json(meas);
    }
  );

  app.put(
    '/api/thresholds',
    requireRole(['admin', 'leader']),
    (req, res) => {
      const role = getRole(req);
      db.thresholds = { ...db.thresholds, ...(req.body as Partial<MeasurementThresholds>) };
      addAudit(role, role, 'UPDATE_THRESHOLDS', 'thresholds', 'chiller', JSON.stringify(db.thresholds));
      persistAndSync();
      res.json(db.thresholds);
    }
  );

  // Official Documents
  app.post(
    '/api/documents',
    requireRole(['admin', 'leader', 'operator']),
    (req, res) => {
      const role = getRole(req);
      const body = req.body as Partial<OfficialDocument>;
      if (!body.title || !body.docNumber) {
        res.status(400).json({ error: 'Thiếu số công văn hoặc trích yếu.' });
        return;
      }
      const doc: OfficialDocument = {
        id: `DOC-${Date.now()}`,
        docNumber: body.docNumber,
        issuedDate: body.issuedDate || new Date().toLocaleDateString('vi-VN'),
        title: body.title,
        assignedUnit: body.assignedUnit || 'Đội VH Điện QT',
        deploymentProgress: body.deploymentProgress || 'Đã phổ biến',
        status: body.status || 'Đã phổ biến',
        linkedWorkOrderIds: body.linkedWorkOrderIds || [],
        sourceFile: 'Nhập trực tiếp',
      };
      db.documents.unshift(doc);
      addAudit(role, role, 'CREATE_DOCUMENT', 'document', doc.id, doc.docNumber);
      persistAndSync();
      res.status(201).json(doc);
    }
  );

  app.patch(
    '/api/documents/:id',
    requireRole(['admin', 'leader', 'operator']),
    (req, res) => {
      const role = getRole(req);
      const idx = db.documents.findIndex((d) => d.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Không tìm thấy công văn.' });
        return;
      }
      db.documents[idx] = { ...db.documents[idx], ...(req.body as Partial<OfficialDocument>), id: db.documents[idx].id };
      addAudit(role, role, 'UPDATE_DOCUMENT', 'document', req.params.id, db.documents[idx].status);
      persistAndSync();
      res.json(db.documents[idx]);
    }
  );

  // Maintenance Plans
  app.post(
    '/api/maintenance',
    requireRole(['admin', 'leader', 'operator']),
    (req, res) => {
      const role = getRole(req);
      const body = req.body as Partial<MaintenancePlan>;
      if (!body.pctNumber || !body.notes) {
        res.status(400).json({ error: 'Thiếu số PCT hoặc nội dung bảo trì.' });
        return;
      }
      const plan: MaintenancePlan = {
        id: `MNT-${Date.now()}`,
        pctNumber: body.pctNumber,
        equipmentCode: body.equipmentCode || 'Chung',
        systemGroup: body.systemGroup || 'power_lighting',
        cycle: body.cycle || 'Tháng',
        lastMaintenanceDate: body.lastMaintenanceDate || new Date().toLocaleDateString('vi-VN'),
        nextDueDate: body.nextDueDate || new Date().toLocaleDateString('vi-VN'),
        status: body.status || 'Đúng hạn',
        assignedTeam: body.assignedTeam || 'Đội VH Điện QT',
        notes: body.notes,
      };
      db.maintenancePlans.unshift(plan);
      addAudit(role, role, 'CREATE_MAINTENANCE', 'maintenance', plan.id, plan.pctNumber);
      persistAndSync();
      res.status(201).json(plan);
    }
  );

  app.patch(
    '/api/maintenance/:id',
    requireRole(['admin', 'leader', 'operator', 'technician']),
    (req, res) => {
      const role = getRole(req);
      const idx = db.maintenancePlans.findIndex((m) => m.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Không tìm thấy kế hoạch bảo trì.' });
        return;
      }
      db.maintenancePlans[idx] = { ...db.maintenancePlans[idx], ...(req.body as Partial<MaintenancePlan>), id: db.maintenancePlans[idx].id };
      addAudit(role, role, 'UPDATE_MAINTENANCE', 'maintenance', req.params.id, db.maintenancePlans[idx].status);
      persistAndSync();
      res.json(db.maintenancePlans[idx]);
    }
  );

  // System Groups config
  app.put(
    '/api/system-groups',
    requireRole(['admin', 'leader']),
    (req, res) => {
      const role = getRole(req);
      const groups = req.body as SystemGroup[];
      if (!Array.isArray(groups) || groups.length === 0) {
        res.status(400).json({ error: 'Danh sách nhóm hệ thống không hợp lệ.' });
        return;
      }
      db.systems = groups;
      addAudit(role, role, 'UPDATE_SYSTEM_GROUPS', 'systems', 'all', `Cập nhật ${groups.length} nhóm hệ thống`);
      persistAndSync();
      res.json(db.systems);
    }
  );

  // Report generation / lock
  app.post(
    '/api/reports/generate',
    requireRole(['admin', 'leader', 'operator']),
    (req, res) => {
      const role = getRole(req);
      const { title, periodStart, periodEnd, staffTotal, recommendations, leaderName, lock } = req.body as {
        title: string;
        periodStart: string;
        periodEnd: string;
        staffTotal?: number | null;
        recommendations?: string;
        leaderName?: string;
        lock?: boolean;
      };
      const meta = {
        id: `RPT-GEN-${Date.now()}`,
        fileName: `${(title || 'BAO_CAO').replace(/\s+/g, '_')}.md`,
        title: title || `Báo cáo tổng hợp ${periodStart} – ${periodEnd}`,
        reportDate: new Date().toLocaleDateString('vi-VN'),
        periodStart: periodStart || '',
        periodEnd: periodEnd || '',
        staffTotal: staffTotal ?? null,
        staffNote: 'Tổng hợp trực tiếp từ hệ thống',
        recommendations: recommendations || '',
        newInstallations: '',
        abnormalEvents: '',
        leaderName: leaderName || 'Nguyễn Đoàn Vạn Vinh',
        isLocked: Boolean(lock),
        version: 1,
      };
      db.reports.unshift(meta);
      addAudit(role, role, 'GENERATE_REPORT', 'report', meta.id, meta.title);
      persistAndSync();
      res.status(201).json(meta);
    }
  );

  // AI / Deterministic Report Import Extraction (Preview before save)
  app.post(
    '/api/import/extract',
    requireRole(['admin', 'leader', 'operator']),
    async (req, res) => {
      const { content, fileName } = req.body as { content: string; fileName?: string };
      if (!content || !content.trim()) {
        res.status(400).json({ error: 'Nội dung tệp nhập trống.' });
        return;
      }
      const safeName = fileName || `Import_${Date.now()}.md`;

      // First run deterministic parser
      const deterministic = parseMarkdownReport(content, safeName);
      if (deterministic.workOrders.length > 0 || deterministic.measurements.length > 0) {
        res.json({
          method: 'deterministic',
          workOrders: deterministic.workOrders.map((w) => ({ ...w, needsConfirmation: true, confirmationReason: w.confirmationReason || 'Chờ xác nhận trước khi lưu' })),
          measurements: deterministic.measurements,
          documents: deterministic.documents,
        });
        return;
      }

      // Fallback to Gemini AI extraction on server if available
      const apiKey = process.env.GEMINI_API_KEY;
      if (apiKey) {
        try {
          const ai = new GoogleGenAI({
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          });
          const response = await ai.models.generateContent({
            model: 'gemini-3.8-flash',
            contents: `Trích xuất danh sách công việc, sự cố, bảo trì từ văn bản báo cáo vận hành kỹ thuật sân bay dưới đây. KHÔNG tự bịa ngày tháng hoặc nguyên nhân nếu văn bản không có. Giữ nguyên rawText.\n\nVăn bản (${safeName}):\n${content.slice(0, 14000)}`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  items: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        content: { type: Type.STRING },
                        recordedDate: { type: Type.STRING },
                        systemGroup: { type: Type.STRING },
                        equipmentCode: { type: Type.STRING },
                        status: { type: Type.STRING },
                        workType: { type: Type.STRING },
                        rawText: { type: Type.STRING },
                      },
                      required: ['content', 'rawText'],
                    },
                  },
                },
              },
            },
          });
          const parsed = JSON.parse(response.text || '{"items":[]}') as {
            items: Array<{
              content: string;
              recordedDate?: string;
              systemGroup?: string;
              equipmentCode?: string;
              status?: string;
              workType?: string;
              rawText: string;
            }>;
          };
          const workOrders: WorkOrder[] = (parsed.items || []).map((it, idx) => ({
            id: `WO-AI-${Date.now()}-${idx + 1}`,
            recordedDate: it.recordedDate || new Date().toLocaleDateString('vi-VN'),
            systemGroup: (['power_lighting', 'hvac', 'water_fire', 'elevator', 'bms', 'other'].includes(it.systemGroup || '')
              ? it.systemGroup
              : 'other') as WorkOrder['systemGroup'],
            subsystem: 'Trích xuất AI',
            equipmentCode: it.equipmentCode || extractEquipmentCodes(it.content).slice(0, 2).join(', ') || 'Chung',
            location: extractLocation(it.content),
            content: it.content,
            basis: 'Trích xuất AI từ báo cáo',
            workType: (it.workType === 'Sự cố' ? 'Sự cố' : 'Kế hoạch') as WorkOrder['workType'],
            priority: it.workType === 'Sự cố' ? 'Cao' : 'Trung bình',
            assignedTeam: 'Đội VH Điện QT',
            assignee: 'Chưa gán cụ thể',
            status: (it.status === 'Đã xong' ? 'Đã xong' : 'Tiếp tục theo dõi') as WorkOrder['status'],
            rootCause: 'Chưa xác định',
            resolution: '',
            result: '',
            notes: '',
            isCarryover: it.status !== 'Đã xong',
            carryoverCount: 0,
            needsConfirmation: true,
            confirmationReason: 'Bản ghi do AI trích xuất — cần người dùng kiểm tra trước khi lưu.',
            rawText: it.rawText || it.content,
            sourceFile: safeName,
            sourceReports: [safeName],
            updatedBy: 'AI Extraction',
            updatedAt: new Date().toISOString(),
            updates: [],
          }));
          res.json({ method: 'gemini', workOrders, measurements: [], documents: [] });
          return;
        } catch (err) {
          console.error('Gemini extract fallback error:', err);
        }
      }

      // Line-based deterministic fallback if unstructured text
      const lines = content
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 15 && !l.startsWith('#'));
      const fallbackOrders: WorkOrder[] = lines.slice(0, 30).map((line, idx) => ({
        id: `WO-TXT-${Date.now()}-${idx + 1}`,
        recordedDate: new Date().toLocaleDateString('vi-VN'),
        systemGroup: 'other',
        subsystem: 'Nhập từ văn bản',
        equipmentCode: extractEquipmentCodes(line).slice(0, 2).join(', ') || 'Chung',
        location: extractLocation(line),
        content: line,
        basis: 'Nhập từ tệp văn bản',
        workType: 'Khác',
        priority: 'Trung bình',
        assignedTeam: 'Đội VH Điện QT',
        assignee: 'Chưa gán cụ thể',
        status: 'Mới',
        rootCause: 'Chưa xác định',
        resolution: '',
        result: '',
        notes: '',
        isCarryover: false,
        carryoverCount: 0,
        needsConfirmation: true,
        confirmationReason: 'Trích xuất từng dòng từ văn bản thô — vui lòng kiểm tra phân loại.',
        rawText: line,
        sourceFile: safeName,
        sourceReports: [safeName],
        updatedBy: 'Hệ thống nhập liệu',
        updatedAt: new Date().toISOString(),
        updates: [],
      }));
      res.json({ method: 'line_fallback', workOrders: fallbackOrders, measurements: [], documents: [] });
    }
  );

  app.post(
    '/api/import/confirm',
    requireRole(['admin', 'leader', 'operator']),
    (req, res) => {
      const role = getRole(req);
      const { workOrders = [], measurements = [], documents = [] } = req.body as {
        workOrders?: WorkOrder[];
        measurements?: ChillerMeasurement[];
        documents?: OfficialDocument[];
      };
      const confirmedOrders = workOrders.map((w) => ({ ...w, needsConfirmation: false, confirmationReason: undefined }));
      db.workOrders.unshift(...confirmedOrders);
      db.measurements.unshift(...measurements);
      db.documents.unshift(...documents);
      addAudit(
        role,
        role,
        'CONFIRM_IMPORT',
        'import',
        'batch',
        `Xác nhận nhập ${confirmedOrders.length} công việc, ${measurements.length} thông số, ${documents.length} công văn.`
      );
      persistAndSync();
      res.json({
        importedWorkOrders: confirmedOrders.length,
        importedMeasurements: measurements.length,
        importedDocuments: documents.length,
      });
    }
  );

  // Backup & Restore
  app.get('/api/backup', (_req, res) => {
    res.setHeader('Content-Disposition', `attachment; filename="backup-vh-dien-qt-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json(db);
  });

  app.post(
    '/api/restore',
    requireRole(['admin']),
    (req, res) => {
      const role = getRole(req);
      const payload = req.body as { action?: string; data?: AppDatabase };
      if (payload.action === 'reset_from_assets') {
        db = buildInitialDatabase(ASSETS_DIR);
        addAudit(role, role, 'RESET_DATABASE', 'database', 'db', 'Khôi phục dữ liệu gốc từ 42 tệp báo cáo nguồn');
        persistAndSync();
        res.json({ ok: true, workOrders: db.workOrders.length });
        return;
      }
      if (payload.data && Array.isArray(payload.data.workOrders)) {
        db = payload.data;
        addAudit(role, role, 'RESTORE_BACKUP', 'database', 'db', `Khôi phục từ tệp JSON (${db.workOrders.length} công việc)`);
        persistAndSync();
        res.json({ ok: true, workOrders: db.workOrders.length });
        return;
      }
      res.status(400).json({ error: 'Dữ liệu khôi phục không hợp lệ.' });
    }
  );

  // Vite / Static serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT} (${db.workOrders.length} work orders loaded)`);
  });
}

startServer();
