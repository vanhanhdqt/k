import React, { useState } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import type { UserRole, WorkOrder, WorkStatus } from '../types/operations';
import {
  calculateBacklogAgeDays,
  getBacklogAgeBucket,
  type BacklogAgeBucket,
} from '../utils/operationsLogic';
import {
  STATUS_DOT_COLOR,
  STATUS_TEXT_COLOR,
  SYSTEM_GROUP_SHORT,
} from '../utils/api';

interface BacklogViewProps {
  workOrders: WorkOrder[];
  role: UserRole;
  onQuickUpdate: (id: string, newStatus: WorkStatus, note: string) => Promise<void>;
}

const BUCKET_META: { key: BacklogAgeBucket; title: string; subtitle: string; accent: string }[] = [
  { key: '>90', title: 'Tồn đọng quá 90 ngày', subtitle: 'Cần ưu tiên xử lý dứt điểm hoặc báo cáo cấp trên', accent: 'text-rose-700' },
  { key: '31-90', title: 'Tồn đọng 31 – 90 ngày', subtitle: 'Đang theo dõi kéo dài qua nhiều kỳ báo cáo', accent: 'text-amber-700' },
  { key: '8-30', title: 'Tồn đọng 8 – 30 ngày', subtitle: 'Phát sinh trong tháng gần nhất', accent: 'text-blue-700' },
  { key: '0-7', title: 'Mới phát sinh (0 – 7 ngày)', subtitle: 'Trong tuần vận hành hiện tại', accent: 'text-emerald-700' },
  { key: 'unknown', title: 'Chưa xác định ngày ghi nhận hợp lệ', subtitle: 'Cần chuẩn hóa ngày ghi nhận từ nguồn', accent: 'text-slate-600' },
];

export const BacklogView: React.FC<BacklogViewProps> = ({ workOrders, role, onQuickUpdate }) => {
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [bucketFilter, setBucketFilter] = useState<BacklogAgeBucket | 'all'>('all');

  const openOrders = workOrders.filter((w) => w.status !== 'Đã xong');
  const canEdit = role !== 'viewer';

  const grouped = BUCKET_META.map((meta) => {
    const items = openOrders
      .filter((w) => getBacklogAgeBucket(calculateBacklogAgeDays(w.recordedDate)) === meta.key)
      .sort((a, b) => (b.sourceReports.length - a.sourceReports.length));
    return { ...meta, items };
  });

  const handleMarkDone = async (wo: WorkOrder) => {
    setUpdatingId(wo.id);
    try {
      await onQuickUpdate(wo.id, 'Đã xong', 'Xác nhận hoàn thành từ bảng Tồn đọng xuyên kỳ');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Theo dõi tồn đọng xuyên kỳ ({openOrders.length} hạng mục chưa hoàn thành)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Mỗi hạng mục giữ nguyên một ID duy nhất qua các tuần; trạng thái &ldquo;Tiếp tục theo dõi&rdquo; không tự động đóng.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => setBucketFilter('all')}
            className={`px-3 py-1.5 rounded border ${
              bucketFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Tất cả ({openOrders.length})
          </button>
          {grouped.map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() => setBucketFilter(g.key)}
              className={`px-3 py-1.5 rounded border ${
                bucketFilter === g.key
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {g.key === 'unknown' ? 'Chưa rõ ngày' : `${g.key} ngày`} ({g.items.length})
            </button>
          ))}
        </div>
      </div>

      {grouped
        .filter((g) => bucketFilter === 'all' || g.key === bucketFilter)
        .map((group) => (
          <section key={group.key} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className={`text-sm font-semibold ${group.accent}`}>{group.title}</h3>
                <p className="text-xs text-slate-500">{group.subtitle}</p>
              </div>
              <span className="font-mono text-sm font-bold text-slate-800">{group.items.length}</span>
            </div>

            {group.items.length === 0 ? (
              <div className="py-6 px-4 text-xs text-slate-500">Không có hạng mục trong nhóm tuổi này.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {group.items.map((wo) => {
                  const age = calculateBacklogAgeDays(wo.recordedDate);
                  return (
                    <div key={wo.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                          <span className="font-semibold text-slate-700">{wo.id}</span>
                          <span>·</span>
                          <span>{SYSTEM_GROUP_SHORT[wo.systemGroup]}</span>
                          <span>·</span>
                          <span>{wo.equipmentCode}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            Ghi nhận: {wo.recordedDate || 'Chưa rõ'}
                            {age !== null ? ` (${age} ngày)` : ''}
                          </span>
                          {wo.sourceReports.length > 1 && (
                            <>
                              <span>·</span>
                              <span className="text-amber-700 font-semibold">
                                Lặp qua {wo.sourceReports.length} kỳ báo cáo
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-sm text-slate-900">{wo.content}</p>
                        {wo.rootCause && wo.rootCause !== 'Chưa xác định' && (
                          <p className="text-xs text-slate-600">Nguyên nhân: {wo.rootCause}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${STATUS_TEXT_COLOR[wo.status]}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_COLOR[wo.status]}`} />
                          {wo.status}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            disabled={updatingId === wo.id}
                            onClick={() => handleMarkDone(wo)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 rounded disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {updatingId === wo.id ? 'Đang lưu...' : 'Đánh dấu Đã xong'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ))}
    </div>
  );
};
