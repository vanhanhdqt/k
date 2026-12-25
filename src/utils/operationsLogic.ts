import type {
  AnomalyFlag,
  ChillerMeasurement,
  OfficialDocument,
  SystemGroupId,
  WeeklyReportMeta,
  WorkOrder,
  WorkStatus,
  WorkType,
} from '../types/operations';

export interface ParsedDateResult {
  date: Date | null;
  isValid: boolean;
  normalized: string;
  warning?: string;
}

/**
 * Parse Vietnamese date strings like "02/02/2026", "6/9/2026", "10-13/03/2026", "02,03/05/2026".
 * Never guesses missing dates; flags impossible calendar dates (e.g. 31/04/2026) as invalid.
 */
export function parseVietnameseDate(raw?: string): ParsedDateResult {
  if (!raw || !raw.trim()) {
    return { date: null, isValid: false, normalized: '' };
  }
  const cleaned = raw.trim();
  // Handle range like "02-08/03/2026" or "10,11/06/2026" first so we take the start date
  const rangePrefix = cleaned.match(/^(\d{1,2})\s*[-,]\s*\d{1,2}\s*[\/\-]\s*(\d{1,2})\s*[\/\-]\s*(\d{4})/);
  if (rangePrefix) {
    return validateCalendarDate(Number(rangePrefix[1]), Number(rangePrefix[2]), Number(rangePrefix[3]), cleaned);
  }
  const match = cleaned.match(/(\d{1,2})\s*[\/\-]\s*(\d{1,2})\s*[\/\-]\s*(\d{4})/);
  if (!match) {
    const rangeMatch = cleaned.match(/(\d{1,2})\s*[\/\-]\s*(\d{4})$/);
    const dayMatch = cleaned.match(/^(\d{1,2})/);
    if (rangeMatch && dayMatch) {
      const day = Number(dayMatch[1]);
      const month = Number(rangeMatch[1]);
      const year = Number(rangeMatch[2]);
      return validateCalendarDate(day, month, year, cleaned);
    }
    return {
      date: null,
      isValid: false,
      normalized: cleaned,
      warning: `Không nhận diện được định dạng ngày: "${cleaned}"`,
    };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  return validateCalendarDate(day, month, year, cleaned);
}

function validateCalendarDate(
  day: number,
  month: number,
  year: number,
  raw: string
): ParsedDateResult {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) {
    return {
      date: null,
      isValid: false,
      normalized: raw,
      warning: `Ngày không hợp lệ: "${raw}"`,
    };
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return {
      date: null,
      isValid: false,
      normalized: raw,
      warning: `Ngày lịch không tồn tại: "${raw}"`,
    };
  }
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return {
    date: d,
    isValid: true,
    normalized: `${dd}/${mm}/${year}`,
  };
}

export function calculateBacklogAgeDays(
  recordedDateStr: string,
  referenceDate: Date = new Date('2026-11-10T00:00:00Z')
): number | null {
  const parsed = parseVietnameseDate(recordedDateStr);
  if (!parsed.isValid || !parsed.date) return null;
  const diffMs = referenceDate.getTime() - parsed.date.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export type BacklogAgeBucket = '0-7' | '8-30' | '31-90' | '>90' | 'unknown';

export function getBacklogAgeBucket(days: number | null): BacklogAgeBucket {
  if (days === null) return 'unknown';
  if (days <= 7) return '0-7';
  if (days <= 30) return '8-30';
  if (days <= 90) return '31-90';
  return '>90';
}

export interface DashboardKPIs {
  total: number;
  planned: number;
  incidents: number;
  completed: number;
  unfinished: number;
  monitoring: number;
  carryover: number;
  overdue: number;
  onTimeRatePercent: number | null;
  onTimeDenominator: number;
  onTimeExplanation: string;
}

export function computeDashboardKPIs(
  workOrders: WorkOrder[],
  referenceDate: Date = new Date('2026-11-10T00:00:00Z')
): DashboardKPIs {
  const confirmed = workOrders.filter((w) => !w.needsConfirmation);
  const total = workOrders.length;
  const planned = workOrders.filter((w) => w.workType === 'Kế hoạch').length;
  const incidents = workOrders.filter((w) => w.workType === 'Sự cố').length;
  const completed = workOrders.filter((w) => w.status === 'Đã xong').length;
  const monitoring = workOrders.filter((w) => w.status === 'Tiếp tục theo dõi').length;
  const unfinished = workOrders.filter(
    (w) => w.status !== 'Đã xong' && w.status !== 'Tiếp tục theo dõi'
  ).length;
  const carryover = workOrders.filter((w) => w.isCarryover && w.status !== 'Đã xong').length;

  let overdue = 0;
  let onTimeNumerator = 0;
  let onTimeDenominator = 0;

  for (const wo of confirmed) {
    const due = parseVietnameseDate(wo.dueDate);
    const done = parseVietnameseDate(wo.completedDate);
    if (wo.status !== 'Đã xong' && due.isValid && due.date && due.date < referenceDate) {
      overdue += 1;
    }
    if (wo.status === 'Đã xong' && due.isValid && due.date && done.isValid && done.date) {
      onTimeDenominator += 1;
      if (done.date <= due.date) {
        onTimeNumerator += 1;
      }
    }
  }

  const onTimeRatePercent =
    onTimeDenominator > 0 ? Math.round((onTimeNumerator / onTimeDenominator) * 1000) / 10 : null;

  const onTimeExplanation =
    onTimeDenominator > 0
      ? `Tính trên ${onTimeDenominator} bản ghi có đủ Hạn hoàn thành và Ngày hoàn thành`
      : 'Chưa đủ dữ liệu (thiếu Hạn hoàn thành hoặc Ngày hoàn thành trên bản ghi nguồn)';

  return {
    total,
    planned,
    incidents,
    completed,
    unfinished,
    monitoring,
    carryover,
    overdue,
    onTimeRatePercent,
    onTimeDenominator,
    onTimeExplanation,
  };
}

export function detectAnomalies(
  workOrders: WorkOrder[],
  referenceDate: Date = new Date('2026-11-10T00:00:00Z')
): AnomalyFlag[] {
  const flags: AnomalyFlag[] = [];
  const seenKeys = new Map<string, WorkOrder>();

  for (const wo of workOrders) {
    const recDate = parseVietnameseDate(wo.recordedDate);
    if (wo.recordedDate && !recDate.isValid && !wo.recordedDate.toLowerCase().includes('hàng ngày')) {
      flags.push({
        id: `ANM-DATE-${wo.id}`,
        workOrderId: wo.id,
        severity: 'Cao',
        type: 'INVALID_DATE',
        message: recDate.warning || `Ngày ghi nhận bất thường: "${wo.recordedDate}"`,
        sourceFile: wo.sourceFile,
        rawText: wo.rawText,
      });
    }

    if (wo.status === 'Đã xong' && !wo.completedDate) {
      flags.push({
        id: `ANM-COMP-${wo.id}`,
        workOrderId: wo.id,
        severity: 'Thấp',
        type: 'COMPLETED_WITHOUT_DATE',
        message: 'Trạng thái "Đã xong" nhưng chưa tách riêng Ngày hoàn thành chuẩn hóa.',
        sourceFile: wo.sourceFile,
        rawText: wo.rawText,
      });
    }

    if (wo.status !== 'Đã xong' && wo.completedDate) {
      flags.push({
        id: `ANM-UNFIN-${wo.id}`,
        workOrderId: wo.id,
        severity: 'Cao',
        type: 'UNFINISHED_WITH_DATE',
        message: `Trạng thái "${wo.status}" nhưng lại có Ngày hoàn thành (${wo.completedDate}).`,
        sourceFile: wo.sourceFile,
        rawText: wo.rawText,
      });
    }

    const ageDays = calculateBacklogAgeDays(wo.recordedDate, referenceDate);
    if (wo.status !== 'Đã xong' && ageDays !== null && ageDays > 90) {
      flags.push({
        id: `ANM-STALE-${wo.id}`,
        workOrderId: wo.id,
        severity: 'Cao',
        type: 'STALE_BACKLOG',
        message: `Tồn đọng kéo dài ${ageDays} ngày (>90 ngày) từ ${wo.recordedDate}, cần rà soát phương án xử lý.`,
        sourceFile: wo.sourceFile,
        rawText: wo.rawText,
      });
    }

    if (wo.needsConfirmation) {
      flags.push({
        id: `ANM-CONF-${wo.id}`,
        workOrderId: wo.id,
        severity: 'Trung bình',
        type: 'NEEDS_CONFIRMATION',
        message: wo.confirmationReason || 'Bản ghi trích xuất cần người có thẩm quyền xác nhận.',
        sourceFile: wo.sourceFile,
        rawText: wo.rawText,
      });
    }

    if (wo.equipmentCode && wo.equipmentCode !== 'Chung') {
      const dupKey = `${wo.equipmentCode.toLowerCase()}::${wo.recordedDate}::${wo.content.slice(0, 45).toLowerCase()}`;
      const prev = seenKeys.get(dupKey);
      if (prev) {
        flags.push({
          id: `ANM-DUP-${wo.id}`,
          workOrderId: wo.id,
          severity: 'Trung bình',
          type: 'DUPLICATE_CANDIDATE',
          message: `Nghi ngờ trùng lặp với bản ghi ${prev.id} (${prev.sourceFile}).`,
          sourceFile: wo.sourceFile,
          rawText: wo.rawText,
        });
      } else {
        seenKeys.set(dupKey, wo);
      }
    }
  }

  return flags;
}

export function extractEquipmentCodes(text: string): string[] {
  const patterns = [
    /\b(?:AHU|FCU|PAU|EF|SF|ESN|EVN|MSN|UPS|STS|MDB|LTN|GPN|ACE|CAP|MBA|BIP|CP|WTP|MDP|FEP)\s*[-–]?\s*[A-Z0-9]+(?:[-./][A-Z0-9]+)*/g,
    /\bChiller\s*(?:số\s*)?[1-5]\b/gi,
    /\bTGN\s*(?:số\s*)?[1-5]\b/gi,
    /\bmáy phát(?:\s*điện)?(?:\s*số)?\s*G?[1-4]\b/gi,
    /\btrạm(?:\s*điện)?\s*ST[1-3]\b/gi,
  ];
  const found = new Set<string>();
  for (const re of patterns) {
    const matches = text.match(re);
    if (matches) {
      for (const m of matches) {
        const clean = m.trim().replace(/\s+/g, ' ');
        if (clean.length >= 3 && clean.length <= 28) {
          found.add(clean);
        }
      }
    }
  }
  return Array.from(found);
}

export function extractLocation(text: string): string {
  const locPatterns = [
    /(?:trạm(?:\s*điện)?\s*ST[1-3])/i,
    /(?:phòng\s+(?:CIP(?:\s+Rose)?|VIP|Digital|Analog|Central\s*Plant|máy\s*biến\s*áp|[A-Z]?\s*\d+(?:\.\d+)+))/i,
    /(?:gate\s*\d+(?:\s*[-–]\s*\d+)?)/i,
    /(?:cầu\s*(?:ống(?:\s*lồng)?\s*)?\d+)/i,
    /(?:đảo\s*[A-Z]\s*[-–]\s*[A-Z])/i,
    /(?:băng\s*chuyền(?:\s*đến)?(?:\s*số)?\s*\d+(?:\s*[-–]\s*\d+)?)/i,
    /(?:tầng\s*(?:trệt|lửng|hầm|[1-3G])|lầu\s*[1-3])/i,
    /(?:Central\s*Plant|kho\s*vật\s*tư|bãi\s*xe[^,.;]*)/i,
  ];
  const parts: string[] = [];
  for (const re of locPatterns) {
    const m = text.match(re);
    if (m && !parts.includes(m[0].trim())) {
      parts.push(m[0].trim());
    }
  }
  return parts.length > 0 ? parts.slice(0, 2).join(', ') : 'Nhà ga QT (T2)';
}

export function mapBasisToWorkType(basis: string, content: string): WorkType {
  const b = basis.toLowerCase();
  const c = content.toLowerCase();
  if (b.includes('sự cố') || b.includes('bất thường')) return 'Sự cố';
  if (b.includes('đo thực tế')) return 'Đo thực tế';
  if (b.includes('kiểm tra')) return 'Kiểm tra';
  if (b.includes('thời tiết')) return 'Thời tiết';
  if (b.includes('kế hoạch') || b.includes('yêu cầu') || b.includes('pct') || b.includes('bảo trì')) {
    return 'Kế hoạch';
  }
  if (c.includes('hư') || c.includes('lỗi') || c.includes('tràn') || c.includes('cháy') || c.includes('dừng')) {
    return 'Sự cố';
  }
  return 'Khác';
}

export function mapProgressToStatus(progress: string, content: string = ''): WorkStatus {
  const p = (progress || '').toLowerCase().trim();
  const c = (content || '').toLowerCase();
  if (p.includes('đã xong') || p.includes('hoàn thành')) return 'Đã xong';
  if (p.includes('tiếp tục theo dõi') || p === 'theo dõi') return 'Tiếp tục theo dõi';
  if (p.includes('chờ vật tư') || c.includes('chờ vật tư')) return 'Chờ vật tư';
  if (p.includes('chờ nhà thầu') || c.includes('chuyên gia')) return 'Chờ nhà thầu';
  if (p.includes('tạm dừng') || p.includes('cô lập') || content.toLowerCase().includes('tạm off')) {
    return 'Tạm dừng';
  }
  if (
    p.includes('chưa xong') ||
    p.includes('đang xử lý') ||
    p.includes('đang thực hiện') ||
    p.includes('tiếp tục xử lý')
  ) {
    return 'Đang xử lý';
  }
  return 'Mới';
}

function detectSubsystem(group: SystemGroupId, content: string): string {
  const c = content.toLowerCase();
  if (group === 'power_lighting') {
    if (c.includes('máy phát') || c.includes('mpđ') || c.includes('mfđ')) return 'Máy phát điện';
    if (c.includes('ups')) return 'UPS';
    if (c.includes('battery') || c.includes('ắc quy') || c.includes('acquy')) return 'Battery Charger / Ắc quy';
    if (c.includes('tụ bù') || c.includes('cap-')) return 'Tủ tụ bù';
    if (c.includes('mba') || c.includes('biến áp')) return 'Máy biến áp';
    if (c.includes('đèn') || c.includes('chiếu sáng') || c.includes('led')) return 'Chiếu sáng';
    return 'Tủ điện / Nguồn';
  }
  if (group === 'hvac') {
    if (c.includes('chiller')) return 'Chiller';
    if (c.includes('ahu')) return 'AHU';
    if (c.includes('fcu')) return 'FCU';
    if (c.includes('pau')) return 'PAU';
    if (c.includes('tháp giải nhiệt') || c.includes('tgn')) return 'Tháp giải nhiệt';
    if (c.includes('bơm')) return 'Bơm nước lạnh';
    return 'Thông gió / Khác';
  }
  if (group === 'water_fire') {
    if (c.includes('nito')) return 'Chữa cháy Nitrogen';
    if (c.includes('chữa cháy') || c.includes('cứu hỏa') || c.includes('alarm valve') || c.includes('sprinkler')) {
      return 'Bơm & Hệ thống chữa cháy';
    }
    if (c.includes('hóa chất')) return 'Bơm hóa chất';
    return 'Cấp / Xử lý nước';
  }
  if (group === 'elevator') {
    if (c.includes('esn')) return 'Thang cuốn (ESN)';
    if (c.includes('evn')) return 'Thang máy (EVN)';
    if (c.includes('msn')) return 'Thang đi bộ (MSN)';
    return 'Thang máy / Thang cuốn';
  }
  if (group === 'bms') {
    if (c.includes('bip')) return 'Tủ BIP / Mạng BMS';
    if (c.includes('rs/cp') || c.includes('controller')) return 'Controller / Tủ RS';
    if (c.includes('đèn') || c.includes('tăng cường')) return 'Điều khiển chiếu sáng';
    return 'Giám sát BMS';
  }
  if (c.includes('báo cháy')) return 'Báo cháy';
  if (c.includes('sump') || c.includes('sumpit')) return 'Bơm Sump-pit';
  return 'Hệ thống khác';
}

export function parseMarkdownReport(
  markdown: string,
  fileName: string
): {
  reportMeta: WeeklyReportMeta | null;
  workOrders: WorkOrder[];
  measurements: ChillerMeasurement[];
  documents: OfficialDocument[];
} {
  const workOrders: WorkOrder[] = [];
  const measurements: ChillerMeasurement[] = [];
  const documents: OfficialDocument[] = [];

  if (!markdown.includes('BÁO CÁO TUẦN') && !markdown.includes('BÁO CÁOCÔNG TÁC ĐẢM BẢO')) {
    return { reportMeta: null, workOrders, measurements, documents };
  }

  const periodMatch = markdown.match(/\(Từ ngày\s+([0-9\/]+)\s+đến ngày\s+([0-9\/]+)\)/i);
  const reportDateMatch = markdown.match(/Tp\.\s*Hồ Chí Minh,\s*ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})/i);
  const reportDate = reportDateMatch
    ? `${reportDateMatch[1].padStart(2, '0')}/${reportDateMatch[2].padStart(2, '0')}/${reportDateMatch[3]}`
    : periodMatch?.[2] || '';

  const staffMatch = markdown.match(/Tổng số nhân viên:\s*(\d+)([^\n]*)/i);
  const recMatch = markdown.match(/VI\.\s*ĐỀ XUẤT\s*-\s*KIẾN NGHỊ:\s*([^\n#]*)/i);
  const newInstMatch = markdown.match(/4\.\s*Các thiết bị kỹ thuật[^\n]*:\s*\n+([\s\S]*?)(?=\n5\.|\nIII\.)/i);

  const reportMeta: WeeklyReportMeta = {
    id: `RPT-${fileName.replace(/\.md$/i, '').replace(/[^a-zA-Z0-9]/g, '_')}`,
    fileName,
    title: fileName.replace(/_[a-f0-9]{8}\.md$/i, '').replace(/_/g, ' '),
    reportDate,
    periodStart: periodMatch?.[1] || '',
    periodEnd: periodMatch?.[2] || '',
    staffTotal: staffMatch ? Number(staffMatch[1]) : null,
    staffNote: staffMatch?.[2]?.trim() || '',
    recommendations: recMatch?.[1]?.trim() || '',
    newInstallations: newInstMatch?.[1]?.trim() || '',
    abnormalEvents: '',
    leaderName: 'Nguyễn Đoàn Vạn Vinh',
    isLocked: true,
    version: 1,
  };

  // Extract Bảng 2 (main operations table) or fallback to any markdown table with >= 5 columns
  const table2Match = markdown.match(/### Bảng 2\s*\n([\s\S]*?)(?=\n\(Mục trạng thái|\n2\. Kết quả|\n### Bảng 3)/i);
  const tableSource = table2Match ? table2Match[1] : markdown;
  const lines = tableSource
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.startsWith('|') &&
        !l.startsWith('| ---') &&
        !l.startsWith('|---') &&
        !l.startsWith('| TT ') &&
        !l.startsWith('| STT ')
    );

  if (lines.length > 0) {
    let currentGroup: SystemGroupId = 'power_lighting';
    let seenSectionHeader = false;
    let rowIdx = 0;

    const inferGroup = (text: string): SystemGroupId => {
      const t = text.toLowerCase();
      if (t.includes('chiller') || t.includes('ahu') || t.includes('fcu') || t.includes('pau') || t.includes('điều hòa') || t.includes('tháp giải nhiệt')) return 'hvac';
      if (t.includes('chữa cháy') || t.includes('cấp nước') || t.includes('nito') || t.includes('bơm hóa chất') || t.includes('sprinkler')) return 'water_fire';
      if (t.includes('esn') || t.includes('evn') || t.includes('msn') || t.includes('thang máy') || t.includes('thang cuốn')) return 'elevator';
      if (t.includes('bms') || t.includes('bip') || t.includes('controller') || t.includes('rs/cp')) return 'bms';
      if (t.includes('báo cháy') || t.includes('sump')) return 'other';
      return 'power_lighting';
    };

    for (const line of lines) {
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      if (cells.length < 5) continue;

      const [, content, basis, progress, statusDate] = cells;
      const cLower = content.toLowerCase();

      if (cLower.startsWith('hệ thống điện nguồn')) {
        currentGroup = 'power_lighting';
        seenSectionHeader = true;
        continue;
      }
      if (cLower.startsWith('hệ thống điều hòa')) {
        currentGroup = 'hvac';
        seenSectionHeader = true;
        continue;
      }
      if (cLower.startsWith('hệ thống cấp nước')) {
        currentGroup = 'water_fire';
        seenSectionHeader = true;
        continue;
      }
      if (cLower.startsWith('hệ thống thang máy')) {
        currentGroup = 'elevator';
        seenSectionHeader = true;
        continue;
      }
      if (cLower.startsWith('hệ thống điều khiển trung tâm')) {
        currentGroup = 'bms';
        seenSectionHeader = true;
        continue;
      }
      if (cLower.startsWith('hệ thống khác')) {
        currentGroup = 'other';
        seenSectionHeader = true;
        if (content.replace(/hệ thống khác:\s*(bình thường)?/i, '').trim().length < 5) {
          continue;
        }
      }
      const effectiveGroup = seenSectionHeader ? currentGroup : inferGroup(content);

      if (!content || content === 'Bình thường') continue;

      // Check if it's a Chiller measurement row
      if (cLower.includes('approach evaporator')) {
        const chillers = ['Chiller 1', 'Chiller 3', 'Chiller 4', 'Chiller 5'];
        const phMatch = content.match(/PH[^:]*:\s*([0-9]+[.,][0-9]+|[0-9]+)/i);
        const phVal = phMatch ? Number(phMatch[1].replace(',', '.')) : null;
        const measDate = parseVietnameseDate(statusDate).isValid ? parseVietnameseDate(statusDate).normalized : reportDate;

        for (const ch of chillers) {
          const chRegex = new RegExp(
            `${ch}\\s*:\\s*([0-9.,]+)\\s*(?:0C|°C)?\\s*\\/\\s*([0-9.,]+)`,
            'i'
          );
          const m = content.match(chRegex);
          if (m) {
            measurements.push({
              id: `MEAS-${reportMeta.id}-${ch.replace(/\s+/g, '')}-${measurements.length + 1}`,
              measuredDate: measDate,
              chillerCode: ch,
              evapApproach: Number(m[1].replace(',', '.')),
              condApproach: Number(m[2].replace(',', '.')),
              phLevel: phVal,
              measuredBy: 'Ca trực VH',
              sourceFile: fileName,
            });
          }
        }
      }

      rowIdx += 1;
      const workType = mapBasisToWorkType(basis, content);
      const status = mapProgressToStatus(progress, content);
      const parsedDate = parseVietnameseDate(statusDate);
      const eqCodes = extractEquipmentCodes(content);
      const equipmentCode = eqCodes.length > 0 ? eqCodes.slice(0, 2).join(', ') : 'Chung';
      const isExistingBacklog =
        cLower.includes('các việc còn tồn đọng') ||
        cLower.includes('chiller số 2') ||
        cLower.includes('ahu-c-05') ||
        cLower.includes('bơm hóa chất cip 4-1') ||
        cLower.includes('máy phát điện số 3 hư bộ avr');

      workOrders.push({
        id: `WO-${reportMeta.id}-${String(rowIdx).padStart(2, '0')}`,
        recordedDate: parsedDate.isValid ? parsedDate.normalized : statusDate || reportDate,
        systemGroup: effectiveGroup,
        subsystem: detectSubsystem(effectiveGroup, content),
        equipmentCode,
        location: extractLocation(content),
        content,
        basis: basis || 'Không ghi rõ',
        workType,
        priority: workType === 'Sự cố' ? 'Cao' : 'Trung bình',
        assignedTeam: 'Đội VH Điện QT',
        assignee: 'Chưa gán cụ thể',
        startDate: parsedDate.isValid ? parsedDate.normalized : undefined,
        completedDate: status === 'Đã xong' && parsedDate.isValid ? parsedDate.normalized : undefined,
        status,
        rootCause: 'Chưa xác định',
        resolution: status === 'Đã xong' ? content : '',
        result: status === 'Đã xong' ? progress : '',
        notes: parsedDate.warning || '',
        isCarryover: isExistingBacklog || status !== 'Đã xong',
        carryoverCount: isExistingBacklog ? 1 : 0,
        needsConfirmation: Boolean(parsedDate.warning),
        confirmationReason: parsedDate.warning,
        rawText: line,
        sourceFile: fileName,
        sourceReports: [fileName],
        updatedBy: 'Hệ thống nhập liệu',
        updatedAt: new Date().toISOString(),
        updates: [
          {
            id: `UPD-${reportMeta.id}-${rowIdx}`,
            timestamp: parsedDate.isValid ? parsedDate.normalized : reportDate,
            author: 'Báo cáo tuần',
            note: `${progress || status} (${basis || 'Nguồn báo cáo'})`,
            newStatus: status,
            sourceFile: fileName,
          },
        ],
      });
    }
  }

  // Extract Bảng 3 (Official Documents)
  const table3Match = markdown.match(/### Bảng 3\s*\n([\s\S]*?)(?=\n4\. Các thiết bị|\n### Bảng 4)/i);
  if (table3Match) {
    const lines = table3Match[1]
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('|') && !l.startsWith('| ---') && !l.startsWith('| TT '));

    let docIdx = 0;
    for (const line of lines) {
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      if (cells.length < 5) continue;
      const [, title, docNumber, progress, docDate] = cells;
      if (!title || title === docNumber) continue;
      docIdx += 1;
      const pLower = progress.toLowerCase();
      let docStatus: OfficialDocument['status'] = 'Đã phổ biến';
      if (pLower.includes('triển khai') || pLower.includes('triễn khai') || pLower.includes('thực hiện')) {
        docStatus = 'Đã triển khai';
      }
      documents.push({
        id: `DOC-${reportMeta.id}-${docIdx}`,
        docNumber: docNumber || 'Chưa ghi số',
        issuedDate: docDate || reportDate,
        title,
        assignedUnit: 'Đội VH Điện QT',
        deploymentProgress: progress || 'Đã phổ biến',
        status: docStatus,
        linkedWorkOrderIds: [],
        sourceFile: fileName,
      });
    }
  }

  // Also extract inline Chiller measurements if not already extracted from table
  const chillerLineRegex = /(Chiller\s*[1345])\s*:\s*Evap\s*App\s*=\s*([0-9.,]+)\s*°?C\s*,\s*Cond\s*App\s*=\s*([0-9.,]+)\s*°?C(?:\s*,\s*pH\s*=\s*([0-9.,]+))?/gi;
  let cm: RegExpExecArray | null;
  while ((cm = chillerLineRegex.exec(markdown)) !== null) {
    const ch = cm[1].replace(/\s+/g, ' ');
    if (!measurements.some((m) => m.chillerCode.toLowerCase() === ch.toLowerCase())) {
      measurements.push({
        id: `MEAS-${reportMeta.id}-${ch.replace(/\s+/g, '')}-${measurements.length + 1}`,
        measuredDate: reportDate || periodMatch?.[2] || '',
        chillerCode: ch,
        evapApproach: Number(cm[2].replace(',', '.')),
        condApproach: Number(cm[3].replace(',', '.')),
        phLevel: cm[4] ? Number(cm[4].replace(',', '.')) : null,
        measuredBy: 'Ca trực VH',
        sourceFile: fileName,
      });
    }
  }

  // Also extract inline CV lines if not already extracted from Bảng 3
  const cvLineRegex = /^-\s*(CV\s+[^\s:]+)\s*(?:ngày\s+([0-9\/]+))?\s*:\s*(.+)$/gim;
  let cvm: RegExpExecArray | null;
  let inlineDocIdx = documents.length;
  while ((cvm = cvLineRegex.exec(markdown)) !== null) {
    inlineDocIdx += 1;
    documents.push({
      id: `DOC-${reportMeta.id}-${inlineDocIdx}`,
      docNumber: cvm[1].trim(),
      issuedDate: cvm[2]?.trim() || reportDate,
      title: cvm[3].trim(),
      assignedUnit: 'Đội VH Điện QT',
      deploymentProgress: 'Đã phổ biến',
      status: 'Đã phổ biến',
      linkedWorkOrderIds: [],
      sourceFile: fileName,
    });
  }

  return { reportMeta, workOrders, measurements, documents };
}
