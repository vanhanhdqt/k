import React, { useState } from 'react';
import { AlertTriangle, Download, RotateCcw, Shield } from 'lucide-react';
import type { AppDatabase, UserRole } from '../types/operations';
import { ROLE_LABELS } from '../utils/api';

interface AdminViewProps {
  db: AppDatabase;
  role: UserRole;
  onChangeRole: (r: UserRole) => void;
  onResetFromAssets: () => Promise<void>;
  onRestoreJson: (data: AppDatabase) => Promise<void>;
}

export const AdminView: React.FC<AdminViewProps> = ({
  db,
  role,
  onChangeRole,
  onResetFromAssets,
  onRestoreJson,
}) => {
  const [statusMsg, setStatusMsg] = useState('');

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AppDatabase;
      await onRestoreJson(parsed);
      setStatusMsg('Đã khôi phục dữ liệu từ tệp sao lưu JSON.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Tệp JSON không hợp lệ.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Role & Permissions */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-blue-700" />
          <h2 className="text-base font-semibold text-slate-900">Phân quyền truy cập (RBAC)</h2>
        </div>
        <p className="text-xs text-slate-600">
          Mỗi thao tác ghi/sửa/cấu hình đều được kiểm tra quyền tại Backend qua header vai trò.
        </p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChangeRole(r)}
              className={`px-3 py-1.5 text-xs font-medium rounded border ${
                role === r
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {ROLE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      {/* Data Quality Anomalies */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Cảnh báo chất lượng dữ liệu nguồn ({(db.anomalies || []).length})
            </h3>
          </div>
          <span className="text-xs text-slate-500">Giữ nguyên bản gốc để kiểm tra, không tự ý sửa</span>
        </div>
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
          {(db.anomalies || []).slice(0, 50).map((a) => (
            <div key={a.id} className="px-4 py-2.5 text-xs space-y-0.5">
              <div className="flex items-center justify-between font-mono">
                <span className="font-semibold text-slate-800">
                  {a.type} · {a.workOrderId}
                </span>
                <span className={a.severity === 'Cao' ? 'text-rose-700 font-semibold' : 'text-amber-700'}>
                  Mức độ: {a.severity}
                </span>
              </div>
              <div className="text-slate-800">{a.message}</div>
              <div className="text-slate-500 font-mono truncate">Nguồn: {a.sourceFile}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Backup & Restore */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Sao lưu &amp; Khôi phục dữ liệu</h3>
        {statusMsg && (
          <div className="p-2.5 text-xs bg-blue-50 border border-blue-200 text-blue-800 rounded">
            {statusMsg}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/api/backup"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" /> Tải bản sao lưu JSON
          </a>
          {role === 'admin' && (
            <>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer">
                Khôi phục từ JSON
                <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
              </label>
              <button
                type="button"
                onClick={async () => {
                  await onResetFromAssets();
                  setStatusMsg('Đã đồng bộ lại dữ liệu gốc từ 42 tệp nguồn.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-300 bg-rose-50 hover:bg-rose-100 rounded"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Nạp lại dữ liệu gốc từ 42 tệp
              </button>
            </>
          )}
        </div>
      </div>

      {/* Audit Logs */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
          Nhật ký kiểm toán hệ thống ({db.auditLogs.length})
        </div>
        <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
          {db.auditLogs.slice(0, 30).map((log) => (
            <div key={log.id} className="px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono font-semibold text-slate-800">{log.action}</span>{' '}
                <span className="text-slate-600">— {log.details}</span>
              </div>
              <div className="font-mono text-slate-400">
                {log.user} ({log.role}) · {new Date(log.timestamp).toLocaleString('vi-VN')}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
