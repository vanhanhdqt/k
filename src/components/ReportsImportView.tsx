import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  FileSpreadsheet,
  Lock,
  Printer,
  Upload,
} from 'lucide-react';
import type {
  AppDatabase,
  ChillerMeasurement,
  OfficialDocument,
  UserRole,
  WorkOrder,
} from '../types/operations';
import { SYSTEM_GROUP_SHORT } from '../utils/api';

interface ReportsImportViewProps {
  db: AppDatabase;
  role: UserRole;
  onGenerateReport: (payload: {
    title: string;
    periodStart: string;
    periodEnd: string;
    recommendations?: string;
    lock?: boolean;
  }) => Promise<void>;
  onExtractImport: (content: string, fileName: string) => Promise<{
    method: string;
    workOrders: WorkOrder[];
    measurements: ChillerMeasurement[];
    documents: OfficialDocument[];
  }>;
  onConfirmImport: (payload: {
    workOrders: WorkOrder[];
    measurements: ChillerMeasurement[];
    documents: OfficialDocument[];
  }) => Promise<void>;
}

export const ReportsImportView: React.FC<ReportsImportViewProps> = ({
  db,
  role,
  onGenerateReport,
  onExtractImport,
  onConfirmImport,
}) => {
  const [subTab, setSubTab] = useState<'export' | 'import'>('export');
  const [rptTitle, setRptTitle] = useState('BÁO CÁO TỔNG HỢP VẬN HÀNH TUẦN');
  const [periodStart, setPeriodStart] = useState('02/11/2026');
  const [periodEnd, setPeriodEnd] = useState('08/11/2026');
  const [recommendations, setRecommendations] = useState('Đề nghị Ban Giám đốc hỗ trợ đôn đốc vật tư tồn đọng (>90 ngày).');
  const [lockReport, setLockReport] = useState(true);

  const [importText, setImportText] = useState('');
  const [importFileName, setImportFileName] = useState('Bao_cao_moi.md');
  const [extracting, setExtracting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<{
    method: string;
    workOrders: WorkOrder[];
    measurements: ChillerMeasurement[];
    documents: OfficialDocument[];
  } | null>(null);
  const [message, setMessage] = useState('');

  const canImport = role === 'admin' || role === 'leader' || role === 'operator';

  const exportExcel = () => {
    const rows = db.workOrders.map((w, idx) => ({
      STT: idx + 1,
      ID: w.id,
      'Ngày ghi nhận': w.recordedDate,
      'Nhóm hệ thống': SYSTEM_GROUP_SHORT[w.systemGroup],
      'Mã thiết bị': w.equipmentCode,
      'Vị trí': w.location,
      'Nội dung': w.content,
      'Loại việc': w.workType,
      'Trạng thái': w.status,
      'Nguyên nhân': w.rootCause,
      'Xử lý': w.resolution,
      'Nguồn báo cáo': w.sourceFile,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CongViecVanHanh');
    XLSX.writeFile(wb, `BaoCao_VanHanh_DienQT_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const exportCsv = () => {
    const headers = ['ID', 'NgayGhiNhan', 'HeThong', 'ThietBi', 'NoiDung', 'TrangThai', 'Nguon'];
    const lines = [
      headers.join(','),
      ...db.workOrders.map((w) =>
        [
          w.id,
          w.recordedDate,
          SYSTEM_GROUP_SHORT[w.systemGroup],
          w.equipmentCode,
          `"${w.content.replace(/"/g, '""')}"`,
          w.status,
          `"${w.sourceFile.replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CongViec_DienQT_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportWordHtml = () => {
    const openBacklog = db.workOrders.filter((w) => w.status !== 'Đã xong');
    const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${rptTitle}</title>
    <style>body{font-family:Arial,sans-serif;line-height:1.5;padding:24px;}table{width:100%;border-collapse:collapse;margin-top:12px;}th,td{border:1px solid #333;padding:6px;font-size:12px;text-align:left;}</style>
    </head><body>
    <h2>CẢNG HKQT TÂN SƠN NHẤT – ĐỘI VẬN HÀNH ĐIỆN QUỐC TẾ</h2>
    <h3>${rptTitle} (${periodStart} – ${periodEnd})</h3>
    <p>Tổng số công việc đang quản lý: ${db.workOrders.length} | Tồn đọng chưa xong: ${openBacklog.length}</p>
    <p><strong>Đề xuất – Kiến nghị:</strong> ${recommendations}</p>
    <table><thead><tr><th>TT</th><th>Nhóm hệ thống</th><th>Thiết bị</th><th>Nội dung</th><th>Ngày</th><th>Trạng thái</th></tr></thead>
    <tbody>${openBacklog
      .slice(0, 80)
      .map(
        (w, i) =>
          `<tr><td>${i + 1}</td><td>${SYSTEM_GROUP_SHORT[w.systemGroup]}</td><td>${w.equipmentCode}</td><td>${w.content}</td><td>${w.recordedDate}</td><td>${w.status}</td></tr>`
      )
      .join('')}</tbody></table></body></html>`;
    const blob = new Blob([html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BaoCao_Tuan_DienQT_${new Date().toISOString().slice(0, 10)}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const csv = XLSX.utils.sheet_to_csv(firstSheet);
      setImportText(csv);
    } else {
      const text = await file.text();
      setImportText(text);
    }
  };

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importText.trim()) return;
    setExtracting(true);
    setMessage('');
    try {
      const res = await onExtractImport(importText, importFileName);
      setPreview(res);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Lỗi trích xuất dữ liệu');
    } finally {
      setExtracting(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setConfirming(true);
    try {
      await onConfirmImport({
        workOrders: preview.workOrders,
        measurements: preview.measurements,
        documents: preview.documents,
      });
      setMessage(`Đã lưu thành công ${preview.workOrders.length} công việc mới vào hệ thống.`);
      setPreview(null);
      setImportText('');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('export')}
            className={`px-3 py-1.5 text-sm font-medium rounded border ${
              subTab === 'export'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Lập &amp; Xuất báo cáo ({db.reports.length} kỳ)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className={`px-3 py-1.5 text-sm font-medium rounded border ${
              subTab === 'import'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Nhập dữ liệu báo cáo (MD / TXT / Excel / AI)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Xuất Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" /> Xuất CSV
          </button>
          <button
            type="button"
            onClick={exportWordHtml}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5 text-blue-700" /> Xuất Word (.doc)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded hover:bg-slate-800"
          >
            <Printer className="w-3.5 h-3.5" /> In / Lưu PDF
          </button>
        </div>
      </div>

      {subTab === 'export' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 no-print">
            <h3 className="text-sm font-semibold text-slate-900">Tạo &amp; Khóa phiên bản báo cáo mới</h3>
            <label className="block text-xs font-medium text-slate-700">
              Tiêu đề báo cáo
              <input
                type="text"
                value={rptTitle}
                onChange={(e) => setRptTitle(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="font-medium text-slate-700">
                Từ ngày
                <input
                  type="text"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm font-mono"
                />
              </label>
              <label className="font-medium text-slate-700">
                Đến ngày
                <input
                  type="text"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm font-mono"
                />
              </label>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Đề xuất – Kiến nghị
              <textarea
                rows={3}
                value={recommendations}
                onChange={(e) => setRecommendations(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={lockReport}
                onChange={(e) => setLockReport(e.target.checked)}
              />
              Khóa phiên bản báo cáo sau khi phát hành
            </label>
            {canImport && (
              <button
                type="button"
                onClick={() =>
                  onGenerateReport({
                    title: rptTitle,
                    periodStart,
                    periodEnd,
                    recommendations,
                    lock: lockReport,
                  })
                }
                className="w-full py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
              >
                Phát hành &amp; Lưu kỳ báo cáo
              </button>
            )}
          </div>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="border-b border-slate-200 pb-4 flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Trung tâm Khai thác Ga TSN · Đội Vận hành Điện Quốc tế
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{rptTitle}</h2>
                <div className="text-xs font-mono text-slate-600 mt-0.5">
                  Kỳ báo cáo: {periodStart} – {periodEnd}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                <Lock className="w-3.5 h-3.5" /> Bản xem in chuẩn A4
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center border border-slate-200 rounded p-3 bg-slate-50 text-xs">
              <div>
                <div className="text-slate-500">Tổng hạng mục</div>
                <div className="text-base font-bold font-mono text-slate-900">{db.workOrders.length}</div>
              </div>
              <div>
                <div className="text-slate-500">Đã xong</div>
                <div className="text-base font-bold font-mono text-emerald-700">
                  {db.workOrders.filter((w) => w.status === 'Đã xong').length}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Tồn đọng / Theo dõi</div>
                <div className="text-base font-bold font-mono text-amber-700">
                  {db.workOrders.filter((w) => w.status !== 'Đã xong').length}
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">
                Danh sách các kỳ báo cáo đã lưu ({db.reports.length})
              </h4>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded">
                {db.reports.map((r) => (
                  <div key={r.id} className="px-3 py-2 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium text-slate-900">{r.title}</div>
                      <div className="font-mono text-slate-500">{r.periodStart} – {r.periodEnd}</div>
                    </div>
                    <span className="font-mono text-slate-500">
                      {r.isLocked ? 'Đã khóa' : 'Nháp'} · v{r.version}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Nhập báo cáo mới &amp; Trích xuất có kiểm duyệt
              </h3>
              <p className="text-xs text-slate-500">
                Hỗ trợ tệp .md, .txt, .csv, .xlsx hoặc dán trực tiếp nội dung báo cáo. Hệ thống trích xuất và cho phép kiểm tra trước khi lưu.
              </p>
            </div>
            {canImport && (
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded cursor-pointer hover:bg-slate-50">
                <Upload className="w-3.5 h-3.5" />
                Chọn tệp từ máy
                <input type="file" accept=".md,.txt,.csv,.xlsx,.xls" onChange={handleFileUpload} className="hidden" />
              </label>
            )}
          </div>

          {message && (
            <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {message}
            </div>
          )}

          <form onSubmit={handleExtract} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="font-medium text-slate-700">
                Tên tệp / Nguồn báo cáo
                <input
                  type="text"
                  value={importFileName}
                  onChange={(e) => setImportFileName(e.target.value)}
                  className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm font-mono"
                />
              </label>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Nội dung báo cáo
              <textarea
                rows={7}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Dán nội dung báo cáo tuần, nhật ký ca trực hoặc bảng Markdown..."
                className="mt-1 w-full border border-slate-300 rounded px-3 py-2 text-xs font-mono"
              />
            </label>
            {canImport && (
              <button
                type="submit"
                disabled={extracting || !importText.trim()}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-50"
              >
                {extracting ? 'Đang phân tích & trích xuất...' : 'Phân tích & Xem trước'}
              </button>
            )}
          </form>

          {preview && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-slate-900">
                  Kết quả trích xuất xem trước ({preview.workOrders.length} công việc · phương thức: {preview.method})
                </div>
                <button
                  type="button"
                  disabled={confirming}
                  onClick={handleConfirm}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded disabled:opacity-50"
                >
                  {confirming ? 'Đang lưu...' : 'Xác nhận & Lưu vào hệ thống'}
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100">
                {preview.workOrders.map((w) => (
                  <div key={w.id} className="p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between font-mono text-slate-500">
                      <span>{w.recordedDate} · {SYSTEM_GROUP_SHORT[w.systemGroup]} · {w.equipmentCode}</span>
                      <span className="text-amber-700 font-semibold">{w.status}</span>
                    </div>
                    <div className="text-sm text-slate-900">{w.content}</div>
                    <div className="text-slate-500 font-mono truncate">Raw: {w.rawText}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
