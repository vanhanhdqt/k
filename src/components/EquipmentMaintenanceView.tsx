import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Wrench } from 'lucide-react';
import type {
  ChillerDeepMaintenanceItem,
  MaintenancePlan,
  SystemGroup,
  SystemGroupId,
  UserRole,
  WorkOrder,
} from '../types/operations';
import { SYSTEM_GROUP_SHORT } from '../utils/api';

interface EquipmentMaintenanceViewProps {
  maintenancePlans: MaintenancePlan[];
  chillerDeepMaintenance?: ChillerDeepMaintenanceItem[];
  workOrders: WorkOrder[];
  systemGroups: SystemGroup[];
  role: UserRole;
  onCreatePlan: (p: Partial<MaintenancePlan>) => Promise<void>;
  onUpdatePlan: (id: string, patch: Partial<MaintenancePlan>) => Promise<void>;
}

export const EquipmentMaintenanceView: React.FC<EquipmentMaintenanceViewProps> = ({
  maintenancePlans,
  chillerDeepMaintenance = [],
  workOrders,
  systemGroups,
  role,
  onCreatePlan,
  onUpdatePlan,
}) => {
  const [subTab, setSubTab] = useState<'pct' | 'deep_chiller' | 'equipment'>('pct');
  const [showAdd, setShowAdd] = useState(false);
  const [pctCode, setPctCode] = useState('');
  const [eqCode, setEqCode] = useState('');
  const [sysGroup, setSysGroup] = useState<SystemGroupId>('power_lighting');
  const [title, setTitle] = useState('');
  const [freq, setFreq] = useState<MaintenancePlan['cycle']>('Tháng');
  const [plannedDate, setPlannedDate] = useState(new Date().toLocaleDateString('vi-VN'));

  const canCreate = role === 'admin' || role === 'leader' || role === 'operator';
  const canUpdate = role !== 'viewer';

  const equipmentDirectory = useMemo(() => {
    const map = new Map<
      string,
      { code: string; group: SystemGroupId; location: string; total: number; open: number; lastDate: string }
    >();
    for (const w of workOrders) {
      if (!w.equipmentCode || w.equipmentCode === 'Chung') continue;
      const existing = map.get(w.equipmentCode);
      if (existing) {
        existing.total += 1;
        if (w.status !== 'Đã xong') existing.open += 1;
      } else {
        map.set(w.equipmentCode, {
          code: w.equipmentCode,
          group: w.systemGroup,
          location: w.location,
          total: 1,
          open: w.status !== 'Đã xong' ? 1 : 0,
          lastDate: w.recordedDate,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [workOrders]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pctCode.trim() || !title.trim()) return;
    await onCreatePlan({
      pctNumber: pctCode.trim().toUpperCase(),
      equipmentCode: eqCode.trim() || 'Chung',
      systemGroup: sysGroup,
      notes: title.trim(),
      cycle: freq,
      lastMaintenanceDate: plannedDate,
      nextDueDate: plannedDate,
      status: 'Đúng hạn',
    });
    setShowAdd(false);
    setPctCode('');
    setEqCode('');
    setTitle('');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('pct')}
            className={`px-3 py-1.5 text-sm font-medium rounded border ${
              subTab === 'pct'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Kế hoạch bảo trì PCT ({maintenancePlans.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('deep_chiller')}
            className={`px-3 py-1.5 text-sm font-medium rounded border ${
              subTab === 'deep_chiller'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Bảo trì chuyên sâu Chiller ({chillerDeepMaintenance.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('equipment')}
            className={`px-3 py-1.5 text-sm font-medium rounded border ${
              subTab === 'equipment'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Danh bạ thiết bị ({equipmentDirectory.length})
          </button>
        </div>

        {canCreate && subTab === 'pct' && (
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm phiếu PCT
          </button>
        )}
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Tạo kế hoạch bảo trì theo Phiếu công tác (PCT)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="font-medium text-slate-700">
              Mã PCT *
              <input
                required
                type="text"
                value={pctCode}
                onChange={(e) => setPctCode(e.target.value)}
                placeholder="VD: PCT 199"
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              Mã thiết bị
              <input
                type="text"
                value={eqCode}
                onChange={(e) => setEqCode(e.target.value)}
                placeholder="VD: UPS-11, STS-1"
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              Nhóm hệ thống
              <select
                value={sysGroup}
                onChange={(e) => setSysGroup(e.target.value as SystemGroupId)}
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm bg-white"
              >
                {systemGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {SYSTEM_GROUP_SHORT[g.id] || g.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Chu kỳ
              <select
                value={freq}
                onChange={(e) => setFreq(e.target.value as MaintenancePlan['cycle'])}
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm bg-white"
              >
                <option value="Tuần">Tuần</option>
                <option value="Tháng">Tháng</option>
                <option value="3 tháng">3 tháng</option>
                <option value="6 tháng">6 tháng</option>
                <option value="Năm">Năm</option>
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Ngày kế hoạch
              <input
                type="text"
                value={plannedDate}
                onChange={(e) => setPlannedDate(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm font-mono"
              />
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-700">
            Nội dung bảo trì *
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Mô tả hạng mục bảo trì theo PCT..."
              className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
              Hủy
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded">
              Lưu kế hoạch
            </button>
          </div>
        </form>
      )}

      {subTab === 'deep_chiller' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <h3 className="text-sm font-semibold text-slate-900">
              Tổng hợp bảo trì chuyên sâu Chiller (Cty Konia, Cty Vpower &amp; Đội Điện lạnh)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Chiller 1, 3, 4, 5 đã bảo trì chuyên sâu tập trung tháng 09–10/2026 (PCT 055A, đo rung động). Chiller 2 đang OFF chờ sửa từ 24/06/2024.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Ngày</th>
                  <th className="py-2.5 px-3">Thiết bị</th>
                  <th className="py-2.5 px-3">Đơn vị / PCT</th>
                  <th className="py-2.5 px-3">Nội dung bảo trì chuyên sâu</th>
                  <th className="py-2.5 px-3">Kết quả ghi nhận</th>
                  <th className="py-2.5 px-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {chillerDeepMaintenance.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap align-top">
                      {item.date}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap align-top">
                      {item.chillerCode}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 align-top">
                      <div className="font-medium">{item.contractor}</div>
                      <div className="font-mono text-slate-500">{item.pctCode}</div>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-800 max-w-sm align-top">{item.content}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 max-w-sm align-top">{item.result}</td>
                    <td className="py-2.5 px-3 text-xs font-medium whitespace-nowrap align-top">
                      <span
                        className={
                          item.status === 'Đã xong'
                            ? 'text-emerald-700'
                            : item.status === 'Tạm dừng (OFF)'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                        }
                      >
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === 'pct' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Mã PCT</th>
                  <th className="py-2.5 px-3">Hệ thống · Thiết bị</th>
                  <th className="py-2.5 px-3">Nội dung bảo trì</th>
                  <th className="py-2.5 px-3">Chu kỳ</th>
                  <th className="py-2.5 px-3">Ngày KH</th>
                  <th className="py-2.5 px-3">Trạng thái</th>
                  <th className="py-2.5 px-3">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {maintenancePlans.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {p.pctNumber}
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      <div className="font-medium text-slate-800">{SYSTEM_GROUP_SHORT[p.systemGroup]}</div>
                      <div className="font-mono text-slate-500">{p.equipmentCode}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 max-w-md">{p.notes || 'Bảo trì định kỳ theo PCT'}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">{p.cycle}</td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">{p.lastMaintenanceDate}</td>
                    <td className="py-2.5 px-3 text-xs font-medium whitespace-nowrap">
                      <span className={p.status === 'Đã hoàn thành' ? 'text-emerald-700' : 'text-amber-700'}>
                        {p.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {canUpdate && p.status !== 'Đã hoàn thành' && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePlan(p.id, {
                              status: 'Đã hoàn thành',
                              lastMaintenanceDate: new Date().toLocaleDateString('vi-VN'),
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Hoàn thành
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Mã thiết bị</th>
                  <th className="py-2.5 px-3">Nhóm hệ thống</th>
                  <th className="py-2.5 px-3">Vị trí ghi nhận</th>
                  <th className="py-2.5 px-3">Số lượt phát sinh</th>
                  <th className="py-2.5 px-3">Đang mở</th>
                  <th className="py-2.5 px-3">Ghi nhận gần nhất</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {equipmentDirectory.map((eq) => (
                  <tr key={eq.code} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-slate-400" />
                      {eq.code}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700">{SYSTEM_GROUP_SHORT[eq.group]}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">{eq.location}</td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-800">{eq.total}</td>
                    <td className={`py-2.5 px-3 font-mono text-xs font-semibold ${eq.open > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {eq.open}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-600">{eq.lastDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
