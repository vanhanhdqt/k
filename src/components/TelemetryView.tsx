import React, { useMemo, useState } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import type {
  ChillerMeasurement,
  MeasurementThresholds,
  UserRole,
} from '../types/operations';
import { parseVietnameseDate } from '../utils/operationsLogic';

interface TelemetryViewProps {
  measurements: ChillerMeasurement[];
  thresholds: MeasurementThresholds;
  role: UserRole;
  onAddMeasurement: (m: Partial<ChillerMeasurement>) => Promise<void>;
  onSaveThresholds: (t: MeasurementThresholds) => Promise<void>;
}

const CHILLERS = ['Chiller 1', 'Chiller 3', 'Chiller 4', 'Chiller 5'];

export const TelemetryView: React.FC<TelemetryViewProps> = ({
  measurements,
  thresholds,
  role,
  onAddMeasurement,
  onSaveThresholds,
}) => {
  const [selectedChiller, setSelectedChiller] = useState<string>('Chiller 1');
  const [showAdd, setShowAdd] = useState(false);
  const [showConfig, setShowConfig] = useState(false);

  const [mChiller, setMChiller] = useState('Chiller 1');
  const [mDate, setMDate] = useState(new Date().toLocaleDateString('vi-VN'));
  const [mEvap, setMEvap] = useState('');
  const [mCond, setMCond] = useState('');
  const [mPh, setMPh] = useState('');
  const [mNotes, setMNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [cfg, setCfg] = useState<MeasurementThresholds>(thresholds);

  const canAdd = role !== 'viewer';
  const canConfig = role === 'admin' || role === 'leader';

  const sortedForChiller = useMemo(() => {
    return measurements
      .filter((m) => m.chillerCode.toLowerCase() === selectedChiller.toLowerCase())
      .slice()
      .sort((a, b) => {
        const da = parseVietnameseDate(a.measuredDate).date?.getTime() || 0;
        const db = parseVietnameseDate(b.measuredDate).date?.getTime() || 0;
        return da - db;
      });
  }, [measurements, selectedChiller]);

  const latestByChiller = useMemo(() => {
    return CHILLERS.map((ch) => {
      const list = measurements
        .filter((m) => m.chillerCode.toLowerCase() === ch.toLowerCase())
        .sort((a, b) => {
          const da = parseVietnameseDate(a.measuredDate).date?.getTime() || 0;
          const db = parseVietnameseDate(b.measuredDate).date?.getTime() || 0;
          return db - da;
        });
      return { chiller: ch, latest: list[0] || null, count: list.length };
    });
  }, [measurements]);

  // SVG chart coordinates
  const chartPoints = sortedForChiller.slice(-16);
  const maxVal = Math.max(
    (thresholds.condApproachMax ?? 3.0) + 1.5,
    ...chartPoints.map((p) => Math.max(p.evapApproach ?? 0, p.condApproach ?? 0))
  );

  const buildPolyline = (getter: (m: ChillerMeasurement) => number | null) => {
    if (chartPoints.length === 0) return '';
    const w = 640;
    const h = 180;
    const padX = 28;
    const padY = 16;
    const pts: string[] = [];
    chartPoints.forEach((p, idx) => {
      const val = getter(p);
      if (val === null) return;
      const x =
        chartPoints.length === 1
          ? w / 2
          : padX + (idx / (chartPoints.length - 1)) * (w - padX * 2);
      const y = h - padY - (val / maxVal) * (h - padY * 2);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    });
    return pts.join(' ');
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAddMeasurement({
        chillerCode: mChiller,
        measuredDate: mDate,
        evapApproach: mEvap.trim() ? Number(mEvap.replace(',', '.')) : null,
        condApproach: mCond.trim() ? Number(mCond.replace(',', '.')) : null,
        phLevel: mPh.trim() ? Number(mPh.replace(',', '.')) : null,
        notes: mNotes.trim(),
      });
      setShowAdd(false);
      setMEvap('');
      setMCond('');
      setMPh('');
      setMNotes('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCfg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveThresholds(cfg);
      setShowConfig(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Thông số vận hành Chiller (Evaporator / Condenser Approach &amp; pH)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ngưỡng hiện tại: Evap ≤ {thresholds.evapApproachMax ?? '—'}°C · Cond ≤ {thresholds.condApproachMax ?? '—'}°C · pH {thresholds.phMin ?? '—'}–{thresholds.phMax ?? '—'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canConfig && (
            <button
              type="button"
              onClick={() => {
                setCfg(thresholds);
                setShowConfig(!showConfig);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Cấu hình ngưỡng
            </button>
          )}
          {canAdd && (
            <button
              type="button"
              onClick={() => setShowAdd(!showAdd)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded"
            >
              <Plus className="w-3.5 h-3.5" />
              Nhập thông số đo mới
            </button>
          )}
        </div>
      </div>

      {/* Threshold Config Form */}
      {showConfig && canConfig && (
        <form onSubmit={handleSaveCfg} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Thiết lập ngưỡng cảnh báo Chiller</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label className="font-medium text-slate-700">
              Evap Approach Tối đa (°C)
              <input
                type="number"
                step="0.1"
                value={cfg.evapApproachMax ?? ''}
                onChange={(e) => setCfg({ ...cfg, evapApproachMax: e.target.value ? Number(e.target.value) : null })}
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              Cond Approach Tối đa (°C)
              <input
                type="number"
                step="0.1"
                value={cfg.condApproachMax ?? ''}
                onChange={(e) => setCfg({ ...cfg, condApproachMax: e.target.value ? Number(e.target.value) : null })}
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              pH Tối thiểu
              <input
                type="number"
                step="0.1"
                value={cfg.phMin ?? ''}
                onChange={(e) => setCfg({ ...cfg, phMin: e.target.value ? Number(e.target.value) : null })}
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              pH Tối đa
              <input
                type="number"
                step="0.1"
                value={cfg.phMax ?? ''}
                onChange={(e) => setCfg({ ...cfg, phMax: e.target.value ? Number(e.target.value) : null })}
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1 text-sm font-mono"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowConfig(false)} className="px-3 py-1 text-xs border border-slate-300 rounded">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="px-3 py-1 text-xs font-medium text-white bg-blue-700 rounded">
              Lưu ngưỡng
            </button>
          </div>
        </form>
      )}

      {/* Add Measurement Form */}
      {showAdd && canAdd && (
        <form onSubmit={handleAddSubmit} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Ghi nhận lượt đo Chiller mới</h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <label className="font-medium text-slate-700">
              Thiết bị
              <select
                value={mChiller}
                onChange={(e) => setMChiller(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 text-sm bg-white"
              >
                {CHILLERS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="font-medium text-slate-700">
              Ngày đo (DD/MM/YYYY)
              <input
                type="text"
                required
                value={mDate}
                onChange={(e) => setMDate(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              Evap Approach (°C)
              <input
                type="text"
                value={mEvap}
                onChange={(e) => setMEvap(e.target.value)}
                placeholder="Để trống nếu chưa đo"
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              Cond Approach (°C)
              <input
                type="text"
                value={mCond}
                onChange={(e) => setMCond(e.target.value)}
                placeholder="Để trống nếu chưa đo"
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              Độ pH
              <input
                type="text"
                value={mPh}
                onChange={(e) => setMPh(e.target.value)}
                placeholder="VD: 8.5"
                className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 text-sm font-mono"
              />
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-700">
            Ghi chú ca đo
            <input
              type="text"
              value={mNotes}
              onChange={(e) => setMNotes(e.target.value)}
              className="mt-1 w-full border border-slate-300 rounded px-2 py-1.5 text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded">
              Lưu thông số
            </button>
          </div>
        </form>
      )}

      {/* Summary Cards per Chiller */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {latestByChiller.map(({ chiller, latest, count }) => {
          const isSelected = selectedChiller === chiller;
          const evapWarn =
            latest?.evapApproach !== null &&
            latest?.evapApproach !== undefined &&
            thresholds.evapApproachMax !== null &&
            latest.evapApproach > thresholds.evapApproachMax;
          const condWarn =
            latest?.condApproach !== null &&
            latest?.condApproach !== undefined &&
            thresholds.condApproachMax !== null &&
            latest.condApproach > thresholds.condApproachMax;
          return (
            <button
              key={chiller}
              type="button"
              onClick={() => setSelectedChiller(chiller)}
              className={`text-left bg-white rounded-lg p-4 border transition-colors ${
                isSelected ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">{chiller}</span>
                <span className="text-xs font-mono text-slate-500">{count} lượt đo</span>
              </div>
              {latest ? (
                <div className="mt-2 space-y-1 text-xs font-mono">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Evap App:</span>
                    <span className={evapWarn ? 'text-rose-700 font-bold' : 'text-slate-900'}>
                      {latest.evapApproach !== null ? `${latest.evapApproach} °C` : 'Chưa có dữ liệu'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Cond App:</span>
                    <span className={condWarn ? 'text-amber-700 font-bold' : 'text-slate-900'}>
                      {latest.condApproach !== null ? `${latest.condApproach} °C` : 'Chưa có dữ liệu'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">pH:</span>
                    <span className="text-slate-900">
                      {latest.phLevel !== null ? latest.phLevel : 'Chưa có dữ liệu'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 pt-1">Cập nhật: {latest.measuredDate}</div>
                </div>
              ) : (
                <div className="mt-3 text-xs text-slate-500">Chưa có dữ liệu</div>
              )}
            </button>
          );
        })}
      </div>

      {/* SVG Trend Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Biểu đồ xu hướng Approach — {selectedChiller}
            </h3>
            <p className="text-xs text-slate-500">16 lượt đo gần nhất theo trình tự thời gian</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-blue-600 inline-block" /> Evap Approach (°C)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-amber-600 inline-block" /> Cond Approach (°C)
            </span>
          </div>
        </div>

        {chartPoints.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">Chưa có dữ liệu đo cho {selectedChiller}.</div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 640 190" className="w-full min-w-[480px] h-48">
              <line x1="28" y1="164" x2="612" y2="164" stroke="#E2E8F0" strokeWidth="1" />
              <line x1="28" y1="90" x2="612" y2="90" stroke="#F1F5F9" strokeWidth="1" />
              <line x1="28" y1="16" x2="612" y2="16" stroke="#F1F5F9" strokeWidth="1" />
              <polyline
                fill="none"
                stroke="#2563EB"
                strokeWidth="2.5"
                points={buildPolyline((m) => m.evapApproach)}
              />
              <polyline
                fill="none"
                stroke="#D97706"
                strokeWidth="2.5"
                points={buildPolyline((m) => m.condApproach)}
              />
              {chartPoints.map((p, idx) => {
                const x =
                  chartPoints.length === 1
                    ? 320
                    : 28 + (idx / (chartPoints.length - 1)) * (640 - 56);
                return (
                  <text
                    key={p.id}
                    x={x}
                    y="182"
                    textAnchor="middle"
                    className="fill-slate-400 text-[9px] font-mono"
                  >
                    {p.measuredDate.slice(0, 5)}
                  </text>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Measurement History Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
          Lịch sử đo thông số ({measurements.length} bản ghi)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 bg-slate-50/50">
                <th className="py-2 px-3">Ngày đo</th>
                <th className="py-2 px-3">Thiết bị</th>
                <th className="py-2 px-3">Evap Approach</th>
                <th className="py-2 px-3">Cond Approach</th>
                <th className="py-2 px-3">Độ pH</th>
                <th className="py-2 px-3">Nguồn dữ liệu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {measurements.slice(0, 40).map((m) => {
                const evapBad =
                  m.evapApproach !== null &&
                  thresholds.evapApproachMax !== null &&
                  m.evapApproach > thresholds.evapApproachMax;
                const condBad =
                  m.condApproach !== null &&
                  thresholds.condApproachMax !== null &&
                  m.condApproach > thresholds.condApproachMax;
                const phBad =
                  m.phLevel !== null &&
                  ((thresholds.phMin !== null && m.phLevel < thresholds.phMin) ||
                    (thresholds.phMax !== null && m.phLevel > thresholds.phMax));
                return (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono text-xs text-slate-700">{m.measuredDate}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{m.chillerCode}</td>
                    <td className={`py-2 px-3 font-mono text-xs ${evapBad ? 'text-rose-700 font-bold' : 'text-slate-800'}`}>
                      {m.evapApproach !== null ? `${m.evapApproach} °C` : 'Chưa có dữ liệu'}
                    </td>
                    <td className={`py-2 px-3 font-mono text-xs ${condBad ? 'text-amber-700 font-bold' : 'text-slate-800'}`}>
                      {m.condApproach !== null ? `${m.condApproach} °C` : 'Chưa có dữ liệu'}
                    </td>
                    <td className={`py-2 px-3 font-mono text-xs ${phBad ? 'text-rose-700 font-bold' : 'text-slate-800'}`}>
                      {m.phLevel !== null ? m.phLevel : 'Chưa có dữ liệu'}
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-500 truncate max-w-[220px]">{m.sourceFile}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
