export type SystemGroupId =
  | 'power_lighting'
  | 'hvac'
  | 'water_fire'
  | 'elevator'
  | 'bms'
  | 'other';

export type WorkType =
  | 'Kế hoạch'
  | 'Sự cố'
  | 'Kiểm tra'
  | 'Đo thực tế'
  | 'Thời tiết'
  | 'Khác';

export type WorkStatus =
  | 'Mới'
  | 'Đang xử lý'
  | 'Chờ vật tư'
  | 'Chờ nhà thầu'
  | 'Tiếp tục theo dõi'
  | 'Tạm dừng'
  | 'Đã xong';

export type PriorityLevel = 'Thấp' | 'Trung bình' | 'Cao' | 'Khẩn cấp';

export type UserRole = 'admin' | 'leader' | 'operator' | 'technician' | 'viewer';

export interface SystemGroup {
  id: SystemGroupId;
  code: string;
  name: string;
  description: string;
  subsystems: string[];
}

export interface WorkOrderUpdate {
  id: string;
  timestamp: string;
  author: string;
  note: string;
  previousStatus?: WorkStatus;
  newStatus?: WorkStatus;
  sourceFile?: string;
}

export interface WorkOrder {
  id: string;
  recordedDate: string; // DD/MM/YYYY or raw from source
  recordedTime?: string;
  systemGroup: SystemGroupId;
  subsystem: string;
  equipmentCode: string;
  location: string;
  content: string;
  basis: string; // Căn cứ thực hiện gốc (Theo kế hoạch, Sự cố, Đo thực tế...)
  workType: WorkType;
  priority: PriorityLevel;
  assignedTeam: string;
  assignee: string;
  startDate?: string;
  dueDate?: string;
  completedDate?: string;
  status: WorkStatus;
  rootCause: string; // 'Chưa xác định' if not verified
  resolution: string;
  result: string;
  notes: string;
  isCarryover: boolean;
  carryoverCount: number;
  needsConfirmation: boolean;
  confirmationReason?: string;
  isDemo?: boolean;
  rawText: string;
  sourceFile: string;
  sourceReports: string[];
  updatedBy: string;
  updatedAt: string;
  updates: WorkOrderUpdate[];
}

export interface ChillerMeasurement {
  id: string;
  measuredDate: string; // DD/MM/YYYY
  chillerCode: string; // Chiller 1, Chiller 3, Chiller 4, Chiller 5
  evapApproach: number | null;
  condApproach: number | null;
  chwsTemp?: number | null;
  chwrTemp?: number | null;
  phLevel: number | null;
  measuredBy: string;
  sourceFile: string;
  notes?: string;
}

export interface MeasurementThresholds {
  evapApproachMax: number | null;
  condApproachMax: number | null;
  phMin: number | null;
  phMax: number | null;
  configuredBy: string;
  configuredAt: string;
}

export interface OfficialDocument {
  id: string;
  docNumber: string;
  issuedDate: string;
  title: string;
  assignedUnit: string;
  deploymentProgress: string;
  status: 'Chưa triển khai' | 'Đã phổ biến' | 'Đang thực hiện' | 'Đã triển khai' | 'Hoàn thành';
  dueDate?: string;
  result?: string;
  linkedWorkOrderIds: string[];
  sourceFile: string;
}

export interface MaintenancePlan {
  id: string;
  equipmentCode: string;
  systemGroup: SystemGroupId;
  cycle: 'Tuần' | 'Tháng' | '3 tháng' | '6 tháng' | 'Năm';
  pctNumber: string;
  lastMaintenanceDate: string;
  nextDueDate: string;
  assignedTeam: string;
  status: 'Đúng hạn' | 'Sắp đến hạn' | 'Quá hạn' | 'Đã hoàn thành';
  notes?: string;
}

export interface WeeklyReportMeta {
  id: string;
  fileName: string;
  title: string;
  reportDate: string;
  periodStart: string;
  periodEnd: string;
  staffTotal: number | null;
  staffNote: string;
  recommendations: string;
  newInstallations: string;
  abnormalEvents: string;
  leaderName: string;
  isLocked: boolean;
  version: number;
}

export interface AnomalyFlag {
  id: string;
  workOrderId: string;
  severity: 'Cao' | 'Trung bình' | 'Thấp';
  type:
    | 'INVALID_DATE'
    | 'COMPLETED_WITHOUT_DATE'
    | 'UNFINISHED_WITH_DATE'
    | 'DUPLICATE_CANDIDATE'
    | 'STALE_BACKLOG'
    | 'NEEDS_CONFIRMATION'
    | 'OUT_OF_PERIOD';
  message: string;
  sourceFile: string;
  rawText: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  user: string;
  role: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}

export interface ChillerDeepMaintenanceItem {
  id: string;
  chillerCode: string;
  contractor: string;
  pctCode: string;
  date: string;
  content: string;
  result: string;
  sourceReport: string;
  status: 'Đã xong' | 'Tiếp tục theo dõi' | 'Tạm dừng (OFF)';
}

export interface ExecutivePeriodSummary {
  periodLabel: string;
  staffCurrent: number;
  staffInitial: number;
  staffReduced: number;
  staffAdded: number;
  staffProposed: number;
  staffProposalDetail: string[];
  bulbsReplaced: number;
  batteriesReplaced: number;
  wastewaterM3: number;
  waterSamples: number;
  fireIncidents: {
    total: number;
    falseAlarm: number;
    techError: number;
    realFire: number;
    realFireDate: string;
  };
  materialRecommendations: string[];
  priorityActions: string[];
}

export interface AppDatabase {
  version: string;
  lastUpdated: string;
  systems: SystemGroup[];
  workOrders: WorkOrder[];
  measurements: ChillerMeasurement[];
  thresholds: MeasurementThresholds;
  documents: OfficialDocument[];
  maintenancePlans: MaintenancePlan[];
  reports: WeeklyReportMeta[];
  chillerDeepMaintenance?: ChillerDeepMaintenanceItem[];
  executiveSummary?: ExecutivePeriodSummary;
  anomalies?: AnomalyFlag[];
  auditLogs: AuditLogEntry[];
}
