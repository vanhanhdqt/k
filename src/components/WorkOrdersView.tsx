import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  SystemGroup,
  SystemGroupId,
  UserRole,
  WorkOrder,
  WorkStatus,
  WorkType,
} from '../types/operations';
import {
  STATUS_DOT_COLOR,
  STATUS_TEXT_COLOR,
  SYSTEM_GROUP_SHORT,
} from '../utils/api';
import { calculateBacklogAgeDays } from '../utils/operationsLogic';

interface WorkOrdersViewProps {
  workOrders: WorkOrder[];
  systemGroups: SystemGroup[];
  role: UserRole;
  initialFilter?: { status?: string; systemGroup?: SystemGroupId };
  onCreateWorkOrder: (data: Partial<WorkOrder>) => Promise<void>;
  onAppendUpdate: (
    id: string,
    payload: {
      note: string;
      newStatus: WorkStatus;
      rootCause?: string;
      resolution?: string;
      completedDate?: string;
    }
  ) => Promise<void>;
}

const ALL_STATUSES: WorkStatus[] = [
  'Mới',
  'Đang xử lý',
  'Tiếp tục theo dõi',
  'Chờ vật tư',
  'Chờ nhà thầu',
  'Tạm dừng',
  'Đã xong',
];

const ALL_TYPES: WorkType[] = [
  'Kế hoạch',
  'Sự cố',
  'Đo thực tế',
  'Kiểm tra',
  'Thời tiết',
  'Khác',
];

export const WorkOrdersView: React.FC<WorkOrdersViewProps> = ({
  workOrders,
  systemGroups,
  role,
  initialFilter,
  onCreateWorkOrder,
  onAppendUpdate,
}) => {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>(initialFilter?.systemGroup || 'all');
  const [statusFilter, setStatusFilter] = useState<string>(initialFilter?.status || 'all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [onlyCarryover, setOnlyCarryover] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [selectedWoId, setSelectedWoId] = useState<string | null>(null);
  const [updateNote, setUpdateNote] = useState('');
  const [updateStatus, setUpdateStatus] = useState<WorkStatus>('Đang xử lý');
  const [updateCause, setUpdateCause] = useState('');
  const [updateResolution, setUpdateResolution] = useState('');
  const [saving, setSaving] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [newGroup, setNewGroup] = useState<SystemGroupId>('power_lighting');
  const [newType, setNewType] = useState<WorkType>('Kế hoạch');
  const [newEq, setNewEq] = useState('');
  const [newLoc, setNewLoc] = useState('');
  const [newStatus, setNewStatus] = useState<WorkStatus>('Mới');
  const [newDueDate, setNewDueDate] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workOrders.filter((w) => {
      if (groupFilter !== 'all' && w.systemGroup !== groupFilter) return false;
      if (statusFilter !== 'all' && w.status !== statusFilter) return false;
      if (typeFilter !== 'all' && w.workType !== typeFilter) return false;
      if (onlyCarryover && !w.isCarryover) return false;
      if (q) {
        const hay = `${w.id} ${w.content} ${w.equipmentCode} ${w.location} ${w.sourceFile}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [workOrders, search, groupFilter, statusFilter, typeFilter, onlyCarryover]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const selectedWo = useMemo(
    () => workOrders.find((w) => w.id === selectedWoId) || null,
    [workOrders, selectedWoId]
  );

  const openDrawer = (wo: WorkOrder) => {
    setSelectedWoId(wo.id);
    setUpdateStatus(wo.status);
    setUpdateCause(wo.rootCause || '');
    setUpdateResolution(wo.resolution || '');
    setUpdateNote('');
  };

  const handleSaveUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWo) return;
    setSaving(true);
    try {
      await onAppendUpdate(selectedWo.id, {
        note: updateNote.trim() || `Cập nhật trạng thái sang "${updateStatus}"`,
        newStatus: updateStatus,
        rootCause: updateCause,
        resolution: updateResolution,
      });
      setUpdateNote('');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setSaving(true);
    try {
      await onCreateWorkOrder({
        content: newContent.trim(),
        systemGroup: newGroup,
        workType: newType,
        equipmentCode: newEq.trim() || undefined,
        location: newLoc.trim() || undefined,
        status: newStatus,
        dueDate: newDueDate.trim() || undefined,
      });
      setShowCreate(false);
      setNewContent('');
      setNewEq('');
      setNewLoc('');
      setNewDueDate('');
    } finally {
      setSaving(false);
    }
  };

  const canCreate = role === 'admin' || role === 'leader' || role === 'operator';
  const canUpdate = role !== 'viewer';

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo nội dung, mã thiết bị (AHU, Chiller, UPS...), vị trí, ID..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
            >
              <Plus className="w-4 h-4" />
              Ghi nhận công việc mới
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            Hệ thống:
            <select
              value={groupFilter}
              onChange={(e) => {
                setGroupFilter(e.target.value);
                setPage(1);
              }}
              className="border border-slate-300 rounded px-2 py-1 text-xs bg-white text-slate-800"
            >
              <option value="all">Tất cả (6 nhóm)</option>
              {systemGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {SYSTEM_GROUP_SHORT[g.id] || g.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            Trạng thái:
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="border border-slate-300 rounded px-2 py-1 text-xs bg-white text-slate-800"
            >
              <option value="all">Tất cả trạng thái</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            Loại việc:
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="border border-slate-300 rounded px-2 py-1 text-xs bg-white text-slate-800"
            >
              <option value="all">Tất cả</option>
              {ALL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyCarryover}
              onChange={(e) => {
                setOnlyCarryover(e.target.checked);
                setPage(1);
              }}
              className="rounded border-slate-300 text-blue-600"
            />
            Chỉ hiện việc tồn đọng xuyên kỳ
          </label>

          <span className="ml-auto text-xs font-mono text-slate-500">
            {filtered.length} bản ghi
          </span>
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-3">Ngày ghi nhận</th>
                <th className="py-2.5 px-3">Hệ thống · Thiết bị</th>
                <th className="py-2.5 px-3">Nội dung công việc / Sự cố</th>
                <th className="py-2.5 px-3">Loại</th>
                <th className="py-2.5 px-3">Trạng thái</th>
                <th className="py-2.5 px-3">Nguồn báo cáo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Không có bản ghi nào khớp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                pageItems.map((wo) => {
                  const ageDays = wo.status !== 'Đã xong' ? calculateBacklogAgeDays(wo.recordedDate) : null;
                  return (
                    <tr
                      key={wo.id}
                      onClick={() => openDrawer(wo)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-xs text-slate-700 align-top">
                        <div>{wo.recordedDate || '—'}</div>
                        {ageDays !== null && ageDays > 30 && (
                          <div className="text-[11px] text-rose-700 font-semibold">
                            Tồn {ageDays} ngày
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top min-w-[160px]">
                        <div className="text-xs font-medium text-slate-800">
                          {SYSTEM_GROUP_SHORT[wo.systemGroup]}
                        </div>
                        <div className="text-xs font-mono text-slate-500 mt-0.5">
                          {wo.equipmentCode} · {wo.location}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top max-w-md">
                        <div className="text-sm text-slate-900 line-clamp-2">{wo.content}</div>
                        {wo.needsConfirmation && (
                          <div className="text-xs text-amber-700 mt-0.5">
                            Cảnh báo dữ liệu: {wo.confirmationReason}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-xs text-slate-700 align-top">
                        {wo.workType}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap align-top">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${STATUS_TEXT_COLOR[wo.status]}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_COLOR[wo.status]}`} />
                          {wo.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-500 align-top max-w-[180px] truncate">
                        {wo.sourceReports.length > 1
                          ? `${wo.sourceReports.length} kỳ báo cáo`
                          : wo.sourceFile}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="border-t border-slate-200 px-4 py-2.5 flex items-center justify-between text-xs text-slate-600">
          <div>
            Trang <span className="font-mono font-semibold">{safePage}</span> /{' '}
            <span className="font-mono">{totalPages}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-50"
              aria-label="Trang trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-50"
              aria-label="Trang sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Detail & Update Drawer */}
      {selectedWo && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" role="dialog" aria-modal="true">
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 shadow-xl flex flex-col gap-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="font-mono text-xs text-slate-500">{selectedWo.id}</div>
                <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                  Chi tiết công việc &amp; Lịch sử cập nhật
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWoId(null)}
                className="p-1.5 text-slate-500 hover:text-slate-800 rounded"
                aria-label="Đóng chi tiết"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3 text-xs">
                <div>
                  <span className="text-slate-500">Nhóm hệ thống:</span>
                  <div className="font-medium text-slate-900">{SYSTEM_GROUP_SHORT[selectedWo.systemGroup]}</div>
                </div>
                <div>
                  <span className="text-slate-500">Mã thiết bị · Vị trí:</span>
                  <div className="font-mono text-slate-900">{selectedWo.equipmentCode} · {selectedWo.location}</div>
                </div>
                <div>
                  <span className="text-slate-500">Ngày ghi nhận:</span>
                  <div className="font-mono text-slate-900">{selectedWo.recordedDate}</div>
                </div>
                <div>
                  <span className="text-slate-500">Cơ sở / Nguồn:</span>
                  <div className="text-slate-900">{selectedWo.basis}</div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-500 uppercase">Nội dung chuẩn hóa</div>
                <p className="mt-1 text-slate-900">{selectedWo.content}</p>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-500 uppercase">Dữ liệu gốc (Raw Text)</div>
                <pre className="mt-1 p-2.5 bg-slate-50 border border-slate-200 rounded text-xs font-mono text-slate-700 whitespace-pre-wrap break-words">
                  {selectedWo.rawText}
                </pre>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-500 uppercase">
                  Xuất hiện tại ({selectedWo.sourceReports.length} báo cáo)
                </div>
                <div className="mt-1 text-xs font-mono text-slate-600 space-y-0.5">
                  {selectedWo.sourceReports.map((r) => (
                    <div key={r}>{r}</div>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-500 uppercase">Lịch sử cập nhật ({selectedWo.updates.length})</div>
                <div className="mt-2 space-y-2 max-h-48 overflow-y-auto border border-slate-200 rounded p-3">
                  {selectedWo.updates.map((u) => (
                    <div key={u.id} className="text-xs border-b border-slate-100 pb-2 last:border-b-0 last:pb-0">
                      <div className="flex items-center justify-between text-slate-500 font-mono">
                        <span>{u.timestamp} · {u.author}</span>
                        <span className={STATUS_TEXT_COLOR[u.newStatus || selectedWo.status]}>
                          {u.newStatus || selectedWo.status}
                        </span>
                      </div>
                      <div className="text-slate-800 mt-0.5">{u.note}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {canUpdate && (
              <form onSubmit={handleSaveUpdate} className="border-t border-slate-200 pt-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Cập nhật tiến độ (giữ nguyên ID)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-slate-700">
                    Trạng thái mới
                    <select
                      value={updateStatus}
                      onChange={(e) => setUpdateStatus(e.target.value as WorkStatus)}
                      className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm bg-white"
                    >
                      {ALL_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    Nguyên nhân
                    <input
                      type="text"
                      value={updateCause}
                      onChange={(e) => setUpdateCause(e.target.value)}
                      placeholder="VD: Chờ vật tư, hư cảm biến..."
                      className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
                    />
                  </label>
                </div>
                <label className="block text-xs font-medium text-slate-700">
                  Phương án xử lý / Kết quả
                  <input
                    type="text"
                    value={updateResolution}
                    onChange={(e) => setUpdateResolution(e.target.value)}
                    placeholder="Ghi rõ biện pháp đã hoặc đang thực hiện..."
                    className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Nhật ký cập nhật kỳ này
                  <textarea
                    rows={2}
                    value={updateNote}
                    onChange={(e) => setUpdateNote(e.target.value)}
                    placeholder="Nội dung cập nhật tiến độ..."
                    className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedWoId(null)}
                    className="px-3 py-1.5 text-sm border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-1.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50"
                  >
                    {saving ? 'Đang lưu...' : 'Lưu cập nhật'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreate}
            className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-semibold text-slate-900">Ghi nhận công việc / sự cố mới</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-500 hover:text-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Nội dung công việc *
              <textarea
                required
                rows={3}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Mô tả chi tiết hạng mục công việc hoặc sự cố..."
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Nhóm hệ thống
                <select
                  value={newGroup}
                  onChange={(e) => setNewGroup(e.target.value as SystemGroupId)}
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm bg-white"
                >
                  {systemGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {SYSTEM_GROUP_SHORT[g.id] || g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Loại công việc
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as WorkType)}
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm bg-white"
                >
                  {ALL_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Mã thiết bị
                <input
                  type="text"
                  value={newEq}
                  onChange={(e) => setNewEq(e.target.value)}
                  placeholder="VD: Chiller 3, AHU-C-05"
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Vị trí
                <input
                  type="text"
                  value={newLoc}
                  onChange={(e) => setNewLoc(e.target.value)}
                  placeholder="VD: Trạm ST2, Central Plant"
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Trạng thái ban đầu
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as WorkStatus)}
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm bg-white"
                >
                  {ALL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Hạn hoàn thành (DD/MM/YYYY)
                <input
                  type="text"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  placeholder="VD: 20/11/2026"
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded text-slate-700"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-50"
              >
                {saving ? 'Đang lưu...' : 'Tạo công việc'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
