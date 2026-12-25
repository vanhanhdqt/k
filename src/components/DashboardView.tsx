import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Wrench,
} from 'lucide-react';
import type { AppDatabase, SystemGroupId } from '../types/operations';
import {
  calculateBacklogAgeDays,
  computeDashboardKPIs,
  getBacklogAgeBucket,
} from '../utils/operationsLogic';
import { STATUS_DOT_COLOR, STATUS_TEXT_COLOR, SYSTEM_GROUP_SHORT } from '../utils/api';

interface DashboardViewProps {
  db: AppDatabase;
  onNavigate: (tab: string, filter?: { status?: string; systemGroup?: SystemGroupId }) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ db, onNavigate }) => {
  const kpi = computeDashboardKPIs(db.workOrders);
  const unfinishedItems = db.workOrders.filter((w) => w.status !== 'Đã xong');
  const stale90 = unfinishedItems.filter((w) => {
    const d = calculateBacklogAgeDays(w.recordedDate);
    return d !== null && d > 90;
  });

  // Group counts
  const groupStats = db.systems.map((g) => {
    const items = db.workOrders.filter((w) => w.systemGroup === g.id);
    const open = items.filter((w) => w.status !== 'Đã xong').length;
    return {
      id: g.id,
      name: SYSTEM_GROUP_SHORT[g.id] || g.name,
      total: items.length,
      open,
      done: items.length - open,
    };
  });
  const maxGroupTotal = Math.max(1, ...groupStats.map((g) => g.total));

  // Backlog age distribution
  const ageBuckets = {
    '0-7': 0,
    '8-30': 0,
    '31-90': 0,
    '>90': 0,
    unknown: 0,
  };
  for (const w of unfinishedItems) {
    const bucket = getBacklogAgeBucket(calculateBacklogAgeDays(w.recordedDate));
    ageBuckets[bucket] += 1;
  }

  // Top recurring equipment
  const eqCount = new Map<string, { total: number; open: number }>();
  for (const w of db.workOrders) {
    if (!w.equipmentCode || w.equipmentCode === 'Chung') continue;
    const prev = eqCount.get(w.equipmentCode) || { total: 0, open: 0 };
    prev.total += 1;
    if (w.status !== 'Đã xong') prev.open += 1;
    eqCount.set(w.equipmentCode, prev);
  }
  const topEquipment = Array.from(eqCount.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 6);

  // Chiller threshold breaches
  const latestMeas = db.measurements.slice(0, 8);
  const breaches = latestMeas.filter((m) => {
    const evapBad =
      m.evapApproach !== null &&
      db.thresholds.evapApproachMax !== null &&
      m.evapApproach > db.thresholds.evapApproachMax;
    const condBad =
      m.condApproach !== null &&
      db.thresholds.condApproachMax !== null &&
      m.condApproach > db.thresholds.condApproachMax;
    const phBad =
      m.phLevel !== null &&
      ((db.thresholds.phMin !== null && m.phLevel < db.thresholds.phMin) ||
        (db.thresholds.phMax !== null && m.phLevel > db.thresholds.phMax));
    return evapBad || condBad || phBad;
  });

  const pendingDocs = db.documents.filter((d) => d.status !== 'Hoàn thành');
  const pendingMaint = db.maintenancePlans.filter((m) => m.status !== 'Đã hoàn thành');

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section aria-label="Chỉ số tổng hợp">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-500">Tổng bản ghi công việc</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {kpi.total}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {kpi.planned} kế hoạch · {kpi.incidents} sự cố
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-500">Đã hoàn thành</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {kpi.completed}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {kpi.total > 0 ? `${Math.round((kpi.completed / kpi.total) * 100)}% tổng số việc` : 'Chưa có dữ liệu'}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-500">Tiếp tục theo dõi</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">
              {kpi.monitoring}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              Chưa đóng · {kpi.unfinished} đang xử lý/chờ
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs font-medium text-slate-500">Tồn đọng &gt;90 ngày</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-rose-700">
              {stale90.length}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              Tổng {kpi.carryover} việc tồn xuyên kỳ
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 col-span-2 lg:col-span-1">
            <div className="text-xs font-medium text-slate-500">Tỷ lệ đúng hạn</div>
            {kpi.onTimeRatePercent !== null ? (
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {kpi.onTimeRatePercent}%
              </div>
            ) : (
              <div className="mt-1.5 text-base font-semibold text-slate-700">
                Chưa đủ dữ liệu
              </div>
            )}
            <div className="mt-1 text-xs text-slate-500" title={kpi.onTimeExplanation}>
              {kpi.onTimeDenominator > 0 ? `Mẫu: ${kpi.onTimeDenominator} việc có hạn` : 'Thiếu hạn hoàn thành nguồn'}
            </div>
          </div>
        </div>
      </section>

      {/* 5 Management Questions */}
      <section aria-label="5 câu hỏi điều hành trọng tâm" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Layers className="w-4 h-4 text-blue-600" />
              1. Tình hình kỳ báo cáo mới nhất
            </div>
            <p className="mt-2 text-sm text-slate-800">
              Hệ thống đã đồng bộ <strong>{db.reports.length}</strong> kỳ báo cáo (Tuần 02–10/2026 &amp; CLDV 11/2026) cùng{' '}
              <strong>{(db.anomalies || []).length}</strong> cảnh báo cần rà soát dữ liệu gốc.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('work_orders')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 self-start"
          >
            Xem danh sách công việc <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Clock className="w-4 h-4 text-rose-600" />
              2. Việc tồn đọng xuyên kỳ &amp; quá 90 ngày
            </div>
            <p className="mt-2 text-sm text-slate-800">
              Hiện còn <strong>{unfinishedItems.length}</strong> hạng mục chưa hoàn thành, trong đó{' '}
              <strong className="text-rose-700">{stale90.length}</strong> hạng mục kéo dài trên 90 ngày (như Chiller 2, đèn CIP 1.4.7, AHU-C-05/06).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('backlog')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 self-start"
          >
            Mở bảng Tồn đọng xuyên kỳ <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              3. Thiết bị lặp lỗi &amp; ngưỡng Chiller
            </div>
            <p className="mt-2 text-sm text-slate-800">
              Ghi nhận <strong>{db.measurements.length}</strong> lượt đo Chiller 1, 3, 4, 5; phát hiện{' '}
              <strong className={breaches.length > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                {breaches.length}
              </strong>{' '}
              lượt gần nhất vượt ngưỡng cảnh báo Approach/pH.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('telemetry')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 self-start"
          >
            Kiểm tra Thông số vận hành <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <FileText className="w-4 h-4 text-slate-700" />
              4. Công văn chỉ đạo &amp; Kế hoạch PCT
            </div>
            <p className="mt-2 text-sm text-slate-800">
              Có <strong>{pendingDocs.length}</strong>/{db.documents.length} công văn đang triển khai và{' '}
              <strong>{pendingMaint.length}</strong>/{db.maintenancePlans.length} phiếu công tác (PCT) chưa đóng.
            </p>
          </div>
          <div className="mt-3 flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
            >
              Công văn <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('maintenance')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800"
            >
              Bảo trì PCT <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between md:col-span-2 xl:col-span-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              5. Phân bổ tuổi tồn đọng hiện tại
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { label: '0–7 ngày', count: ageBuckets['0-7'], color: 'text-emerald-700' },
                { label: '8–30 ngày', count: ageBuckets['8-30'], color: 'text-blue-700' },
                { label: '31–90 ngày', count: ageBuckets['31-90'], color: 'text-amber-700' },
                { label: '>90 ngày', count: ageBuckets['>90'], color: 'text-rose-700' },
                { label: 'Chưa rõ ngày', count: ageBuckets.unknown, color: 'text-slate-600' },
              ].map((b) => (
                <div key={b.label} className="border border-slate-200 rounded p-2.5 bg-slate-50/60">
                  <div className="text-xs text-slate-500">{b.label}</div>
                  <div className={`mt-0.5 text-lg font-bold font-mono tabular-nums ${b.color}`}>
                    {b.count}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Charts & Breakdown Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 6 System Groups */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900">Khối lượng theo 6 Nhóm Hệ Thống</h2>
          <p className="text-xs text-slate-500 mt-0.5">Nhấn vào từng nhóm để lọc danh sách công việc</p>
          <div className="mt-4 space-y-3">
            {groupStats.map((g) => {
              const widthPct = Math.round((g.total / maxGroupTotal) * 100);
              const donePct = g.total > 0 ? Math.round((g.done / g.total) * 100) : 0;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onNavigate('work_orders', { systemGroup: g.id })}
                  className="w-full text-left group"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-800 group-hover:text-blue-700">
                      {g.name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {g.total} việc · {g.open} chưa xong
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded transition-all flex"
                      style={{ width: `${Math.max(widthPct, 4)}%` }}
                    >
                      <div
                        className="h-full bg-emerald-600"
                        style={{ width: `${donePct}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" /> Đã xong
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" /> Đang theo dõi / Chưa xong
            </span>
          </div>
        </div>

        {/* Top Recurring Equipment & Recent Unfinished */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900">Thiết bị phát sinh nhiều hạng mục</h2>
          <p className="text-xs text-slate-500 mt-0.5">Thống kê theo mã thiết bị trích xuất từ báo cáo nguồn</p>
          <div className="mt-4 divide-y divide-slate-100">
            {topEquipment.length === 0 ? (
              <div className="py-6 text-sm text-slate-500 text-center">Chưa có dữ liệu mã thiết bị</div>
            ) : (
              topEquipment.map(([code, stat]) => (
                <div key={code} className="py-2.5 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <Wrench className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-mono font-medium text-slate-900 truncate">{code}</span>
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-600 shrink-0">
                    {stat.total} lần · <span className={stat.open > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700'}>{stat.open} đang mở</span>
                  </div>
                </div>
              ))
            )}
          </div>

          <h3 className="mt-5 text-sm font-semibold text-slate-900">Việc tồn đọng trọng tâm mới nhất</h3>
          <div className="mt-2 divide-y divide-slate-100">
            {unfinishedItems.slice(0, 4).map((w) => (
              <div key={w.id} className="py-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-800 line-clamp-1">{w.content}</div>
                  <div className="text-xs text-slate-500 font-mono">
                    {w.recordedDate} · {w.equipmentCode}
                  </div>
                </div>
                <span className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${STATUS_TEXT_COLOR[w.status]}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_COLOR[w.status]}`} />
                  {w.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Executive Period Summary: Nhân lực, PCCC, Vật tư & Đề xuất */}
      {db.executiveSummary && (
        <section aria-label="Tổng kết kỳ vận hành" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Nhân lực &amp; Đề xuất bổ sung ({db.executiveSummary.periodLabel})
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Hiện tại</div>
                <div className="text-lg font-bold font-mono text-slate-900">{db.executiveSummary.staffCurrent} người</div>
              </div>
              <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Đầu kỳ T02/2026</div>
                <div className="text-lg font-bold font-mono text-slate-700">{db.executiveSummary.staffInitial} người</div>
              </div>
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <div>
                Biến động: giảm <span className="font-mono font-semibold text-rose-700">-{db.executiveSummary.staffReduced}</span> · bổ sung (01/09/2026){' '}
                <span className="font-mono font-semibold text-emerald-700">+{db.executiveSummary.staffAdded}</span>
              </div>
              <div className="font-medium text-slate-800 pt-1">
                Đề xuất bổ sung +{db.executiveSummary.staffProposed} nhân sự:
              </div>
              <ul className="list-disc list-inside text-slate-600 space-y-0.5">
                {db.executiveSummary.staffProposalDetail.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">An toàn PCCC &amp; Khối lượng vật tư kỳ</h2>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Sự cố báo cháy ghi nhận</span>
                <span className="font-mono font-semibold text-slate-900">
                  {db.executiveSummary.fireIncidents.total} vụ ({db.executiveSummary.fireIncidents.falseAlarm} báo giả · {db.executiveSummary.fireIncidents.techError} lỗi KT · {db.executiveSummary.fireIncidents.realFire} cháy thật {db.executiveSummary.fireIncidents.realFireDate})
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Bóng đèn đã thay thế</span>
                <span className="font-mono font-semibold text-slate-900">
                  ~{db.executiveSummary.bulbsReplaced.toLocaleString('vi-VN')} bóng
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Bình ắc quy thay thế</span>
                <span className="font-mono font-semibold text-slate-900">~{db.executiveSummary.batteriesReplaced} bình</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600">Nước thải &amp; lấy mẫu</span>
                <span className="font-mono font-semibold text-slate-900">
                  ~{db.executiveSummary.wastewaterM3} m³ · ~{db.executiveSummary.waterSamples} lần lấy mẫu
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Kiến nghị vật tư &amp; Ưu tiên xử lý</h2>
            <div className="text-xs space-y-2">
              <div>
                <div className="font-semibold text-rose-700 mb-1">Ưu tiên xử lý dứt điểm:</div>
                <ul className="list-disc list-inside text-slate-700 space-y-0.5">
                  {db.executiveSummary.priorityActions.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
              <div className="pt-1">
                <div className="font-semibold text-slate-800 mb-1">Đề xuất vật tư / hợp đồng:</div>
                <ul className="list-disc list-inside text-slate-600 space-y-0.5">
                  {db.executiveSummary.materialRecommendations.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
