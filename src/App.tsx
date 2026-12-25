import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ClipboardList,
  Clock,
  FileCheck2,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  Settings,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AppDatabase,
  ChillerMeasurement,
  MaintenancePlan,
  MeasurementThresholds,
  OfficialDocument,
  SystemGroupId,
  UserRole,
  WorkOrder,
  WorkStatus,
} from './types/operations';
import { apiRequest, ROLE_LABELS } from './utils/api';
import { DashboardView } from './components/DashboardView';
import { WorkOrdersView } from './components/WorkOrdersView';
import { BacklogView } from './components/BacklogView';
import { TelemetryView } from './components/TelemetryView';
import { EquipmentMaintenanceView } from './components/EquipmentMaintenanceView';
import { DocumentsView } from './components/DocumentsView';
import { ReportsImportView } from './components/ReportsImportView';
import { AdminView } from './components/AdminView';

type TabId =
  | 'dashboard'
  | 'work_orders'
  | 'backlog'
  | 'telemetry'
  | 'maintenance'
  | 'documents'
  | 'reports_import'
  | 'admin';

const NAV_ITEMS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Tổng quan điều hành', icon: LayoutDashboard },
  { id: 'work_orders', label: 'Công việc & Sự cố', icon: ClipboardList },
  { id: 'backlog', label: 'Tồn đọng xuyên kỳ', icon: Clock },
  { id: 'telemetry', label: 'Thông số vận hành', icon: Activity },
  { id: 'maintenance', label: 'Thiết bị & Bảo trì PCT', icon: Wrench },
  { id: 'documents', label: 'Công văn chỉ đạo', icon: FileCheck2 },
  { id: 'reports_import', label: 'Báo cáo & Nhập liệu', icon: FileSpreadsheet },
  { id: 'admin', label: 'Quản trị & Kiểm tra', icon: Settings },
];

export default function App() {
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [woFilter, setWoFilter] = useState<{ status?: string; systemGroup?: SystemGroupId } | undefined>();
  const [role, setRole] = useState<UserRole>('leader');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadDb = useCallback(async () => {
    try {
      setError('');
      const data = await apiRequest<AppDatabase>('/api/db', role);
      setDb(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu hệ thống.');
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    loadDb();
  }, [loadDb]);

  const handleNavigate = (tab: string, filter?: { status?: string; systemGroup?: SystemGroupId }) => {
    setWoFilter(filter);
    setActiveTab(tab as TabId);
    setMobileMenuOpen(false);
  };

  const handleCreateWorkOrder = async (data: Partial<WorkOrder>) => {
    await apiRequest('/api/work-orders', role, { method: 'POST', body: JSON.stringify(data) });
    await loadDb();
  };

  const handleAppendUpdate = async (
    id: string,
    payload: { note: string; newStatus: WorkStatus; rootCause?: string; resolution?: string; completedDate?: string }
  ) => {
    await apiRequest(`/api/work-orders/${id}/updates`, role, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadDb();
  };

  const handleQuickBacklogUpdate = async (id: string, newStatus: WorkStatus, note: string) => {
    await apiRequest(`/api/work-orders/${id}/updates`, role, {
      method: 'POST',
      body: JSON.stringify({ newStatus, note }),
    });
    await loadDb();
  };

  const handleAddMeasurement = async (m: Partial<ChillerMeasurement>) => {
    await apiRequest('/api/measurements', role, { method: 'POST', body: JSON.stringify(m) });
    await loadDb();
  };

  const handleSaveThresholds = async (t: MeasurementThresholds) => {
    await apiRequest('/api/thresholds', role, { method: 'PUT', body: JSON.stringify(t) });
    await loadDb();
  };

  const handleCreatePlan = async (p: Partial<MaintenancePlan>) => {
    await apiRequest('/api/maintenance', role, { method: 'POST', body: JSON.stringify(p) });
    await loadDb();
  };

  const handleUpdatePlan = async (id: string, patch: Partial<MaintenancePlan>) => {
    await apiRequest(`/api/maintenance/${id}`, role, { method: 'PATCH', body: JSON.stringify(patch) });
    await loadDb();
  };

  const handleCreateDoc = async (d: Partial<OfficialDocument>) => {
    await apiRequest('/api/documents', role, { method: 'POST', body: JSON.stringify(d) });
    await loadDb();
  };

  const handleUpdateDoc = async (id: string, patch: Partial<OfficialDocument>) => {
    await apiRequest(`/api/documents/${id}`, role, { method: 'PATCH', body: JSON.stringify(patch) });
    await loadDb();
  };

  const handleGenerateReport = async (payload: {
    title: string;
    periodStart: string;
    periodEnd: string;
    recommendations?: string;
    lock?: boolean;
  }) => {
    await apiRequest('/api/reports/generate', role, { method: 'POST', body: JSON.stringify(payload) });
    await loadDb();
  };

  const handleExtractImport = async (content: string, fileName: string) => {
    return apiRequest<{
      method: string;
      workOrders: WorkOrder[];
      measurements: ChillerMeasurement[];
      documents: OfficialDocument[];
    }>('/api/import/extract', role, {
      method: 'POST',
      body: JSON.stringify({ content, fileName }),
    });
  };

  const handleConfirmImport = async (payload: {
    workOrders: WorkOrder[];
    measurements: ChillerMeasurement[];
    documents: OfficialDocument[];
  }) => {
    await apiRequest('/api/import/confirm', role, { method: 'POST', body: JSON.stringify(payload) });
    await loadDb();
  };

  const handleResetFromAssets = async () => {
    await apiRequest('/api/restore', role, {
      method: 'POST',
      body: JSON.stringify({ action: 'reset_from_assets' }),
    });
    await loadDb();
  };

  const handleRestoreJson = async (data: AppDatabase) => {
    await apiRequest('/api/restore', role, {
      method: 'POST',
      body: JSON.stringify({ data }),
    });
    await loadDb();
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0 no-print">
        <div className="p-4 border-b border-slate-200">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
            Cảng HKQT Tân Sơn Nhất
          </div>
          <div className="text-sm font-bold text-slate-900 mt-0.5">
            Đội Vận Hành Điện Quốc Tế
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            Quản lý vận hành &amp; kỹ thuật
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Điều hướng chính">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors text-left ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 text-xs text-slate-500">
          <div>Múi giờ: Asia/Ho_Chi_Minh</div>
          <div className="font-mono mt-0.5">
            {db ? `${db.reports.length} kỳ báo cáo · ${db.workOrders.length} việc` : 'Đang đồng bộ...'}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-slate-900/40 no-print">
          <aside className="w-64 bg-white h-full flex flex-col border-r border-slate-200">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">Đội VH Điện Quốc Tế</div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Đóng menu">
                <X className="w-5 h-5 text-slate-600" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium text-left ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded border border-slate-300 text-slate-700"
              aria-label="Mở điều hướng"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {activeNav?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <label className="hidden sm:flex items-center gap-2 text-xs text-slate-600">
              <span>Vai trò:</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="border border-slate-300 rounded px-2 py-1 text-xs bg-white text-slate-900 font-medium"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>

        {/* Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {error && (
            <div className="mb-4 p-3 rounded border border-rose-200 bg-rose-50 text-sm text-rose-800 flex items-center justify-between">
              <span>{error}</span>
              <button
                type="button"
                onClick={loadDb}
                className="text-xs font-semibold underline ml-3"
              >
                Thử lại
              </button>
            </div>
          )}

          {loading || !db ? (
            <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
              Đang tải dữ liệu vận hành kỹ thuật từ máy chủ...
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView db={db} onNavigate={handleNavigate} />
              )}
              {activeTab === 'work_orders' && (
                <WorkOrdersView
                  workOrders={db.workOrders}
                  systemGroups={db.systems}
                  role={role}
                  initialFilter={woFilter}
                  onCreateWorkOrder={handleCreateWorkOrder}
                  onAppendUpdate={handleAppendUpdate}
                />
              )}
              {activeTab === 'backlog' && (
                <BacklogView
                  workOrders={db.workOrders}
                  role={role}
                  onQuickUpdate={handleQuickBacklogUpdate}
                />
              )}
              {activeTab === 'telemetry' && (
                <TelemetryView
                  measurements={db.measurements}
                  thresholds={db.thresholds}
                  role={role}
                  onAddMeasurement={handleAddMeasurement}
                  onSaveThresholds={handleSaveThresholds}
                />
              )}
              {activeTab === 'maintenance' && (
                <EquipmentMaintenanceView
                  maintenancePlans={db.maintenancePlans}
                  chillerDeepMaintenance={db.chillerDeepMaintenance}
                  workOrders={db.workOrders}
                  systemGroups={db.systems}
                  role={role}
                  onCreatePlan={handleCreatePlan}
                  onUpdatePlan={handleUpdatePlan}
                />
              )}
              {activeTab === 'documents' && (
                <DocumentsView
                  documents={db.documents}
                  role={role}
                  onCreateDoc={handleCreateDoc}
                  onUpdateDoc={handleUpdateDoc}
                />
              )}
              {activeTab === 'reports_import' && (
                <ReportsImportView
                  db={db}
                  role={role}
                  onGenerateReport={handleGenerateReport}
                  onExtractImport={handleExtractImport}
                  onConfirmImport={handleConfirmImport}
                />
              )}
              {activeTab === 'admin' && (
                <AdminView
                  db={db}
                  role={role}
                  onChangeRole={setRole}
                  onResetFromAssets={handleResetFromAssets}
                  onRestoreJson={handleRestoreJson}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
