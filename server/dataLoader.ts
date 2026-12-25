import fs from 'node:fs';
import path from 'node:path';
import type {
  AppDatabase,
  ChillerDeepMaintenanceItem,
  ChillerMeasurement,
  ExecutivePeriodSummary,
  MaintenancePlan,
  MeasurementThresholds,
  OfficialDocument,
  SystemGroup,
  SystemGroupId,
  WeeklyReportMeta,
  WorkOrder,
} from '../src/types/operations.ts';
import {
  detectAnomalies,
  extractEquipmentCodes,
  extractLocation,
  parseMarkdownReport,
  parseVietnameseDate,
} from '../src/utils/operationsLogic.ts';

export const DEFAULT_SYSTEM_GROUPS: SystemGroup[] = [
  {
    id: 'power_lighting',
    code: 'HT-01',
    name: 'Hệ thống điện nguồn và chiếu sáng',
    description: 'Nguồn SA/SB, Máy phát điện G1–G4, UPS, STS, Tủ tụ bù, Máy biến áp, Chiếu sáng nhà ga & sân đỗ',
    subsystems: ['Máy phát điện', 'UPS', 'Battery Charger / Ắc quy', 'Tủ tụ bù', 'Máy biến áp', 'Chiếu sáng', 'Tủ điện / Nguồn'],
  },
  {
    id: 'hvac',
    code: 'HT-02',
    name: 'Hệ thống điều hòa không khí (HVAC)',
    description: 'Chiller 1–5, AHU, PAU, FCU, Tháp giải nhiệt, Bơm nước lạnh & giải nhiệt, Quạt thông gió',
    subsystems: ['Chiller', 'AHU', 'FCU', 'PAU', 'Tháp giải nhiệt', 'Bơm nước lạnh', 'Thông gió / Khác'],
  },
  {
    id: 'water_fire',
    code: 'HT-03',
    name: 'Hệ thống cấp nước & chữa cháy nước/nitrogen',
    description: 'Bơm cấp nước, Xử lý nước, Bơm hóa chất CIP, Bơm chữa cháy, Alarm Valve, Sprinkler, Chữa cháy Nitrogen',
    subsystems: ['Cấp / Xử lý nước', 'Bơm hóa chất', 'Bơm & Hệ thống chữa cháy', 'Chữa cháy Nitrogen'],
  },
  {
    id: 'elevator',
    code: 'HT-04',
    name: 'Hệ thống thang máy, thang cuốn',
    description: 'Thang cuốn (ESN), Thang máy (EVN), Thang đi bộ (MSN) tại Nhà ga QT',
    subsystems: ['Thang cuốn (ESN)', 'Thang máy (EVN)', 'Thang đi bộ (MSN)', 'Thang máy / Thang cuốn'],
  },
  {
    id: 'bms',
    code: 'HT-05',
    name: 'Hệ thống điều khiển trung tâm (BMS)',
    description: 'Tủ BIP, Mạng BMS, Controller RS/CP, Điều khiển chiếu sáng tự động',
    subsystems: ['Tủ BIP / Mạng BMS', 'Controller / Tủ RS', 'Điều khiển chiếu sáng', 'Giám sát BMS'],
  },
  {
    id: 'other',
    code: 'HT-06',
    name: 'Hệ thống khác',
    description: 'Hệ thống báo cháy, Bơm Sump-pit, Hạ tầng phụ trợ và các hạng mục phát sinh khác',
    subsystems: ['Báo cháy', 'Bơm Sump-pit', 'Hệ thống khác'],
  },
];

export const DEFAULT_THRESHOLDS: MeasurementThresholds = {
  evapApproachMax: 2.0,
  condApproachMax: 3.0,
  phMin: 7.5,
  phMax: 9.2,
  configuredBy: 'Hệ thống (Mặc định)',
  configuredAt: new Date().toISOString(),
};

function getBacklogCanonicalKey(wo: WorkOrder): string | null {
  const c = wo.content.toLowerCase();
  if (c.includes('chiller số 2') || c.includes('chiller 2') || c.includes('contactor 2k1')) {
    return 'BACKLOG-CHILLER-2-2K1';
  }
  if (c.includes('cip 1.4.7') || c.includes('cip rose 1.7.8')) {
    return 'BACKLOG-CIP-LIGHTING-2024';
  }
  if (c.includes('ahu-c-05') && (c.includes('ahu-c-06') || c.includes('hư van'))) {
    return 'BACKLOG-AHU-C05-C06';
  }
  if (c.includes('bơm hóa chất cip 4-1') || c.includes('cip 4-1 và cip 4-2')) {
    return 'BACKLOG-CIP-4-1-4-2';
  }
  if (c.includes('máy phát điện số 3') && c.includes('avr')) {
    return 'BACKLOG-GEN3-AVR';
  }
  if (c.includes('lò xo') && c.includes('nâng cần') && c.includes('máy cắt')) {
    return 'BACKLOG-MV-BREAKER-SPRING';
  }
  if (wo.isCarryover && wo.equipmentCode !== 'Chung') {
    return `CARRY-${wo.systemGroup}-${wo.equipmentCode.toLowerCase()}-${c.slice(0, 36)}`;
  }
  return null;
}

function parseCldvReport(markdown: string, fileName: string): {
  meta: WeeklyReportMeta;
  workOrders: WorkOrder[];
} {
  const workOrders: WorkOrder[] = [];
  const meta: WeeklyReportMeta = {
    id: 'RPT-CLDV-0211-0811-2026',
    fileName,
    title: 'BÁO CÁO CLDV TUẦN 02/11 – 08/11/2026',
    reportDate: '08/11/2026',
    periodStart: '02/11/2026',
    periodEnd: '08/11/2026',
    staffTotal: null,
    staffNote: 'Báo cáo chất lượng dịch vụ tuần',
    recommendations: 'Không ghi nhận phản hồi/khiếu nại từ hành khách.',
    newInstallations: '',
    abnormalEvents: '',
    leaderName: 'Nguyễn Đoàn Vạn Vinh',
    isLocked: true,
    version: 1,
  };

  const table2Match = markdown.match(/### Bảng 2\s*\n([\s\S]*?)(?=\n2\. Công tác kiểm tra)/i);
  if (table2Match) {
    const lines = table2Match[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('|') && !l.startsWith('| ---') && !l.startsWith('| Hạng mục'));

    const mapGroup = (h: string): SystemGroupId => {
      const l = h.toLowerCase();
      if (l.includes('điện nguồn')) return 'power_lighting';
      if (l.includes('điều hòa')) return 'hvac';
      if (l.includes('thang máy')) return 'elevator';
      if (l.includes('bms')) return 'bms';
      if (l.includes('pccc') || l.includes('cấp nước')) return 'water_fire';
      return 'other';
    };

    let idx = 0;
    for (const line of lines) {
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length < 2) continue;
      const [category, body] = cells;
      const group = mapGroup(category);
      const bullets = body.split('•').map((b) => b.trim()).filter(Boolean);
      for (const b of bullets) {
        idx += 1;
        const eq = extractEquipmentCodes(b);
        const isDone =
          b.toLowerCase().includes('đã xong') ||
          b.toLowerCase().includes('bình thường') ||
          b.toLowerCase().includes('bảo trì') ||
          b.toLowerCase().includes('thay ');
        const isIncident =
          b.toLowerCase().includes('sự cố') ||
          b.toLowerCase().includes('mất điện') ||
          b.toLowerCase().includes('nhá điện') ||
          b.toLowerCase().includes('rỉ chảy') ||
          b.toLowerCase().includes('bung khớp');

        workOrders.push({
          id: `WO-CLDV-${String(idx).padStart(2, '0')}`,
          recordedDate: '08/11/2026',
          systemGroup: group,
          subsystem: category,
          equipmentCode: eq.length > 0 ? eq.slice(0, 2).join(', ') : 'Chung',
          location: extractLocation(b),
          content: b,
          basis: 'Báo cáo CLDV Tuần',
          workType: isIncident ? 'Sự cố' : 'Kế hoạch',
          priority: isIncident ? 'Cao' : 'Trung bình',
          assignedTeam: 'Đội VH Điện QT',
          assignee: 'Ca trực VH',
          completedDate: isDone ? '08/11/2026' : undefined,
          status: isDone ? 'Đã xong' : 'Tiếp tục theo dõi',
          rootCause: 'Chưa xác định',
          resolution: isDone ? b : '',
          result: isDone ? 'Đã thực hiện' : 'Đang theo dõi',
          notes: '',
          isCarryover: !isDone,
          carryoverCount: !isDone ? 1 : 0,
          needsConfirmation: false,
          rawText: line,
          sourceFile: fileName,
          sourceReports: [fileName],
          updatedBy: 'Hệ thống nhập liệu',
          updatedAt: new Date().toISOString(),
          updates: [
            {
              id: `UPD-CLDV-${idx}`,
              timestamp: '08/11/2026',
              author: 'Báo cáo CLDV',
              note: b,
              newStatus: isDone ? 'Đã xong' : 'Tiếp tục theo dõi',
              sourceFile: fileName,
            },
          ],
        });
      }
    }
  }
  return { meta, workOrders };
}

function parseShiftLog(markdown: string, fileName: string): WorkOrder[] {
  const items: { content: string; group: SystemGroupId; status: WorkOrder['status']; type: WorkOrder['workType'] }[] = [
    {
      content: 'Bảo trì định kỳ máy phát số 3 + 4 (Máy số 3: 4 bình ắc quy đỏ; Máy số 4: 2 đỏ, 2 vàng; chạy kiểm tra hòa bình thường)',
      group: 'power_lighting',
      status: 'Tiếp tục theo dõi',
      type: 'Kế hoạch',
    },
    {
      content: 'Đội Điện lạnh (Hải) phối hợp Cty Tiến Phát kết nối ống các tháp giải nhiệt về bồn chứa nước thải theo PCT số 096',
      group: 'hvac',
      status: 'Đang xử lý',
      type: 'Kế hoạch',
    },
    {
      content: 'Đội ĐCN bảo trì định kỳ 3 tháng các tủ máy cắt trung thế ga QT và tuyến cáp trung thế ga quốc tế',
      group: 'power_lighting',
      status: 'Đã xong',
      type: 'Kế hoạch',
    },
    {
      content: 'Cơ khí bảo trì định kỳ thang EVN-2G42, EVN-2G43',
      group: 'elevator',
      status: 'Đã xong',
      type: 'Kế hoạch',
    },
  ];

  return items.map((item, idx) => ({
    id: `WO-NHATKY-160626-${String(idx + 1).padStart(2, '0')}`,
    recordedDate: '16/06/2026',
    systemGroup: item.group,
    subsystem: 'Nhật ký ca trực',
    equipmentCode: extractEquipmentCodes(item.content).slice(0, 2).join(', ') || 'Chung',
    location: extractLocation(item.content),
    content: item.content,
    basis: 'Sổ nhật ký điện tử ca ngày 16/06/2026',
    workType: item.type,
    priority: item.status === 'Tiếp tục theo dõi' ? 'Cao' : 'Trung bình',
    assignedTeam: 'Đội VH Điện QT (12 người)',
    assignee: 'Ca ngày 16/06/2026',
    completedDate: item.status === 'Đã xong' ? '16/06/2026' : undefined,
    status: item.status,
    rootCause: 'Chưa xác định',
    resolution: item.status === 'Đã xong' ? item.content : '',
    result: item.status,
    notes: '',
    isCarryover: item.status !== 'Đã xong',
    carryoverCount: item.status !== 'Đã xong' ? 1 : 0,
    needsConfirmation: false,
    rawText: markdown.slice(0, 300),
    sourceFile: fileName,
    sourceReports: [fileName],
    updatedBy: 'Hệ thống nhập liệu',
    updatedAt: new Date().toISOString(),
    updates: [
      {
        id: `UPD-NK-${idx + 1}`,
        timestamp: '16/06/2026',
        author: 'Ca ngày 16/06/2026',
        note: item.content,
        newStatus: item.status,
        sourceFile: fileName,
      },
    ],
  }));
}

export function buildInitialDatabase(assetsDir: string): AppDatabase {
  const files = fs.existsSync(assetsDir)
    ? fs.readdirSync(assetsDir).filter((f) => f.endsWith('.md')).sort()
    : [];

  const canonicalMap = new Map<string, WorkOrder>();
  const allWorkOrders: WorkOrder[] = [];
  const allMeasurements: ChillerMeasurement[] = [];
  const docMap = new Map<string, OfficialDocument>();
  const reportMetas: WeeklyReportMeta[] = [];

  for (const fileName of files) {
    const raw = fs.readFileSync(path.join(assetsDir, fileName), 'utf8');

    if (fileName.startsWith('BAO_CAO_CLDV_')) {
      const { meta, workOrders } = parseCldvReport(raw, fileName);
      reportMetas.push(meta);
      allWorkOrders.push(...workOrders);
      continue;
    }

    if (fileName.includes('NH_T_K')) {
      const shiftWos = parseShiftLog(raw, fileName);
      allWorkOrders.push(...shiftWos);
      continue;
    }

    const parsed = parseMarkdownReport(raw, fileName);
    if (parsed.reportMeta) {
      reportMetas.push(parsed.reportMeta);
    }

    for (const wo of parsed.workOrders) {
      const canonKey = getBacklogCanonicalKey(wo);
      if (canonKey) {
        const existing = canonicalMap.get(canonKey);
        if (existing) {
          if (!existing.sourceReports.includes(wo.sourceFile)) {
            existing.sourceReports.push(wo.sourceFile);
          }
          existing.carryoverCount += 1;
          existing.isCarryover = true;
          // Preserve older recordedDate if valid
          const exDate = parseVietnameseDate(existing.recordedDate);
          const newDate = parseVietnameseDate(wo.recordedDate);
          if (!exDate.isValid && newDate.isValid) {
            existing.recordedDate = wo.recordedDate;
          } else if (exDate.isValid && newDate.isValid && newDate.date! < exDate.date!) {
            existing.recordedDate = wo.recordedDate;
          }
          // Append update history without closing existing unfinished carryover unless explicitly closed later
          existing.updates.push({
            id: `UPD-${existing.id}-${existing.updates.length + 1}`,
            timestamp: wo.recordedDate || parsed.reportMeta?.reportDate || '',
            author: 'Báo cáo tuần',
            note: `Theo dõi tiếp tại ${wo.sourceFile}: ${wo.updates[0]?.note || wo.status}`,
            newStatus: existing.status,
            sourceFile: wo.sourceFile,
          });
          continue;
        } else {
          wo.id = canonKey;
          canonicalMap.set(canonKey, wo);
        }
      }
      allWorkOrders.push(wo);
    }

    allMeasurements.push(...parsed.measurements);

    for (const doc of parsed.documents) {
      const docKey = `${doc.docNumber.toLowerCase()}::${doc.title.slice(0, 40).toLowerCase()}`;
      if (!docMap.has(docKey)) {
        docMap.set(docKey, doc);
      }
    }
  }

  // Extract Maintenance Plans from PCT references
  const maintenancePlans: MaintenancePlan[] = [];
  const seenPct = new Set<string>();
  for (const wo of allWorkOrders) {
    const pctMatches = wo.content.match(/PCT\s*(?:số\s*)?\d+(?:\/\d+)?/gi);
    if (pctMatches) {
      for (const pct of pctMatches) {
        const code = pct.replace(/\s+/g, ' ').toUpperCase();
        if (!seenPct.has(code)) {
          seenPct.add(code);
          maintenancePlans.push({
            id: `MNT-${code.replace(/[^A-Z0-9]/g, '-')}`,
            pctNumber: code,
            equipmentCode: wo.equipmentCode,
            systemGroup: wo.systemGroup,
            cycle: wo.content.toLowerCase().includes('03 tháng') || wo.content.toLowerCase().includes('3 tháng')
              ? '3 tháng'
              : wo.content.toLowerCase().includes('6 tháng')
              ? '6 tháng'
              : wo.content.toLowerCase().includes('năm')
              ? 'Năm'
              : 'Tháng',
            lastMaintenanceDate: wo.recordedDate || '01/06/2026',
            nextDueDate: wo.status === 'Đã xong' ? 'Định kỳ tiếp theo' : wo.recordedDate || '01/06/2026',
            status: wo.status === 'Đã xong' ? 'Đã hoàn thành' : 'Sắp đến hạn',
            assignedTeam: wo.assignedTeam,
            notes: wo.content.slice(0, 140),
          });
        }
      }
    }
  }

  const anomalies = detectAnomalies(allWorkOrders);

  const chillerDeepMaintenance: ChillerDeepMaintenanceItem[] = [
    {
      id: 'CDM-01',
      chillerCode: 'Chiller 3',
      contractor: 'Cty Konia',
      pctCode: 'PCT 055A',
      date: '14,15/09/2026',
      content: 'Bảo trì chuyên sâu: đánh ống bình ngưng, kiểm tra sensor đầu ra bình bay hơi',
      result: 'Trước: Evap 1.9 / Cond 7.3 (tải 81%). Sau: Evap -0.5 (bất thường) / Cond 1.2 (tải 82%). Đã thay mới 1 sensor nước lạnh đầu ra → Evap về 0.6°C.',
      sourceReport: 'BAO CAO TUAN 03 THANG 09.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-02',
      chillerCode: 'Chiller 1',
      contractor: 'Cty Konia',
      pctCode: 'PCT 055A',
      date: '15/09/2026',
      content: 'Bảo trì chuyên sâu: đánh ống bình ngưng, kiểm tra sensor đầu ra bình bay hơi',
      result: 'Trước & Sau: Evap 1.2 / Cond 2.1 (tải 89%), không thay đổi. Tiếp tục vận hành và theo dõi.',
      sourceReport: 'BAO CAO TUAN 03 THANG 09.2026.md',
      status: 'Tiếp tục theo dõi',
    },
    {
      id: 'CDM-03',
      chillerCode: 'Chiller 4',
      contractor: 'Cty Konia + Đội Điện lạnh + Đội Điện',
      pctCode: 'PCT 055A',
      date: '16/09/2026',
      content: 'Lấy thanh đồng động lực số 5 của Chiller 2 thay cho thanh đồng động lực số 5 của Chiller 4 (phát hiện cháy cách nhiệt, nám ngày 31/07/2026)',
      result: 'Đã xong',
      sourceReport: 'BAO CAO TUAN 03 THANG 09.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-04',
      chillerCode: 'Chiller 1',
      contractor: 'Cty Konia',
      pctCode: 'PCT 055A',
      date: '17/09/2026',
      content: 'Vệ sinh tủ động lực, kiểm tra sensor nước lạnh, gas, purge, bơm dầu, đo điện trở, điện trở cách điện',
      result: 'Đã xong',
      sourceReport: 'BAO CAO TUAN 03 THANG 09.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-05',
      chillerCode: 'Chiller 3',
      contractor: 'Cty Konia',
      pctCode: 'PCT 055A',
      date: '18,19/09/2026',
      content: 'Vệ sinh tủ động lực, kiểm tra sensor/gas/purge/bơm dầu, đo cách điện; vệ sinh tiếp điểm khởi động từ 2K3 (taro lại bulong tuôn ren); thay phin lọc ẩm, lọc gas, lọc dầu',
      result: 'Chiller 3 hoạt động bình thường sau bảo trì',
      sourceReport: 'BAO CAO TUAN 03 THANG 09.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-06',
      chillerCode: 'Chiller 5',
      contractor: 'Cty Konia',
      pctCode: 'PCT 055A',
      date: '19/09/2026',
      content: 'Vệ sinh, kiểm tra, đo cách điện, đo điện trở tủ động lực; thay phin lọc ẩm, lọc gas; đo cách điện bơm dầu/purge/pump out; kiểm tra sensor bảo vệ',
      result: 'Đã xong',
      sourceReport: 'BAO CAO TUAN 03 THANG 09.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-07',
      chillerCode: 'Chiller 1, 4, 5',
      contractor: 'Cty Konia',
      pctCode: 'Bảo trì chuyên sâu',
      date: '21/09/2026',
      content: 'Đo nhiệt độ tủ động lực & chạy tuần hoàn gas Chiller 5; thay phin lọc ẩm & lọc gas Chiller 4; thay phin lọc ẩm Chiller 1',
      result: 'Đã xong',
      sourceReport: 'BAO CAO TUAN 04 THANG 09.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-08',
      chillerCode: 'Chiller 1, 3, 4, 5',
      contractor: 'Cty Konia',
      pctCode: 'Bảo trì chuyên sâu',
      date: '22,23/09/2026',
      content: 'Thay lọc dầu Chiller 1, 4; thay phin lọc gas Chiller 1; kiểm tra sensor & bảo vệ áp thấp/cao Chiller 4; thay dầu & lọc dầu Chiller 5; đo rung động motor Chiller 1, 3, 4, 5',
      result: 'Đã xong',
      sourceReport: 'BAO CAO TUAN 04 THANG 09.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-09',
      chillerCode: 'Chiller 1, 4',
      contractor: 'Cty Vpower + Đội Điện lạnh',
      pctCode: 'Đo rung động',
      date: '28/09/2026',
      content: 'Bảo trì chuyên sâu đo rung động, đo điện online & offline Chiller 1 và Chiller 4',
      result: 'Đã xong',
      sourceReport: 'BAO CAO TUAN 01 THANG 10.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-10',
      chillerCode: 'Chiller 5',
      contractor: 'Đội Điện lạnh',
      pctCode: 'Xử lý lỗi',
      date: '15/04/2026',
      content: 'Báo lỗi "Low differential oil press" — kiểm tra, bấm lại đầu cos bơm dầu',
      result: 'Hoạt động bình thường',
      sourceReport: 'BAO CAO TUAN 03 THANG 04.2026.md',
      status: 'Đã xong',
    },
    {
      id: 'CDM-11',
      chillerCode: 'Chiller 4 & Chiller 3',
      contractor: 'Đội Điện lạnh & Cty Konia',
      pctCode: 'Xử lý lỗi / Hóa chất',
      date: '30/07/2026',
      content: 'Chiller 4 xử lý xong lỗi "low differential oil press"; Cty Konia xử lý hóa chất cho Chiller 3',
      result: 'Chiller 4 xong; Chiller 3 tiếp tục theo dõi',
      sourceReport: 'BAO CAO TUAN 05 THANG 07.2026.md',
      status: 'Tiếp tục theo dõi',
    },
    {
      id: 'CDM-12',
      chillerCode: 'Chiller 2',
      contractor: 'Chưa bảo trì chuyên sâu',
      pctCode: 'Tồn đọng',
      date: '24/06/2024',
      content: 'Contactor 2K1 dính tiếp điểm chính, cách điện cuộn dây motor giữa 1 và 3 bị ngắn mạch — thiết bị duy nhất chưa đưa vào bảo trì chuyên sâu',
      result: 'Đang OFF chờ sửa chữa',
      sourceReport: 'Xuyên suốt các báo cáo tuần',
      status: 'Tạm dừng (OFF)',
    },
  ];

  const executiveSummary: ExecutivePeriodSummary = {
    periodLabel: 'Tháng 02/2026 – 11/2026',
    staffCurrent: 34,
    staffInitial: 36,
    staffReduced: 2,
    staffAdded: 1,
    staffProposed: 4,
    staffProposalDetail: [
      '01 Trực VH BMS',
      '01 Trực VH Máy phát',
      '02 Trực VH Điện tầng',
    ],
    bulbsReplaced: 1100,
    batteriesReplaced: 150,
    wastewaterM3: 400,
    waterSamples: 30,
    fireIncidents: {
      total: 11,
      falseAlarm: 7,
      techError: 3,
      realFire: 1,
      realFireDate: '18/08/2026',
    },
    materialRecommendations: [
      'Hoàn tất hợp đồng hóa chất Chiller',
      'Sửa chữa Chiller số 2 (Contactor 2K1 & cuộn dây motor)',
      'Thay bộ AVR máy phát điện G3',
      'Sửa chữa các thang máy/thang cuốn tồn đọng (ESN-2G22, G93, MSN-3261, MSN-2197, MSN-293, EVN-192)',
      'Cung cấp vật tư thay thế cho AHU-C-05/06, bơm hóa chất CIP 4-2 và đèn CIP 1.4.7',
    ],
    priorityActions: [
      'Chiller 2 (tồn đọng từ 24/06/2024)',
      'Máy phát điện G3 hư AVR (từ 04/08/2026)',
      'Thang ESN-2G22, ESN-G93 (từ 06/07/2026)',
      'Bơm hóa chất CIP 4-2 (từ 21/05/2026)',
    ],
  };

  return {
    version: '1.1.0',
    lastUpdated: new Date().toISOString(),
    systems: DEFAULT_SYSTEM_GROUPS,
    workOrders: allWorkOrders,
    measurements: allMeasurements,
    thresholds: DEFAULT_THRESHOLDS,
    documents: Array.from(docMap.values()),
    maintenancePlans,
    reports: reportMetas,
    chillerDeepMaintenance,
    executiveSummary,
    anomalies,
    auditLogs: [
      {
        id: 'AUD-INIT-001',
        timestamp: new Date().toISOString(),
        user: 'Hệ thống',
        role: 'admin',
        action: 'IMPORT_INITIAL_DATASET',
        targetType: 'database',
        targetId: 'db',
        details: `Khởi tạo dữ liệu từ ${files.length} tệp nguồn: ${allWorkOrders.length} công việc, ${allMeasurements.length} bản ghi thông số Chiller, ${docMap.size} công văn, ${maintenancePlans.length} kế hoạch PCT.`,
      },
    ],
  };
}

export function loadOrInitDatabase(dbPath: string, assetsDir: string): AppDatabase {
  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, 'utf8');
      const parsed = JSON.parse(raw) as AppDatabase;
      if (parsed && Array.isArray(parsed.workOrders) && parsed.workOrders.length > 0) {
        return parsed;
      }
    } catch {
      // Fallback to rebuild
    }
  }
  const db = buildInitialDatabase(assetsDir);
  saveDatabase(dbPath, db);
  return db;
}

export function saveDatabase(dbPath: string, db: AppDatabase): void {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf8');
}
