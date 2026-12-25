import React, { useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import type { OfficialDocument, UserRole } from '../types/operations';

interface DocumentsViewProps {
  documents: OfficialDocument[];
  role: UserRole;
  onCreateDoc: (d: Partial<OfficialDocument>) => Promise<void>;
  onUpdateDoc: (id: string, patch: Partial<OfficialDocument>) => Promise<void>;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  documents,
  role,
  onCreateDoc,
  onUpdateDoc,
}) => {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [docNumber, setDocNumber] = useState('');
  const [issuedDate, setIssuedDate] = useState(new Date().toLocaleDateString('vi-VN'));
  const [title, setTitle] = useState('');

  const canCreate = role === 'admin' || role === 'leader' || role === 'operator';
  const filtered = documents.filter((d) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${d.docNumber} ${d.title} ${d.deploymentProgress}`.toLowerCase().includes(q);
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docNumber.trim() || !title.trim()) return;
    await onCreateDoc({
      docNumber: docNumber.trim(),
      issuedDate,
      title: title.trim(),
      status: 'Đã phổ biến',
    });
    setShowAdd(false);
    setDocNumber('');
    setTitle('');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo số công văn hoặc trích yếu..."
          className="flex-1 min-w-[240px] border border-slate-300 rounded-md px-3 py-2 text-sm"
        />
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
          >
            <Plus className="w-4 h-4" />
            Thêm công văn chỉ đạo
          </button>
        )}
      </div>

      {showAdd && canCreate && (
        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="font-medium text-slate-700">
              Số công văn / Văn bản *
              <input
                required
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="VD: 145/TB-TTKTG"
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm font-mono"
              />
            </label>
            <label className="font-medium text-slate-700">
              Ngày ban hành
              <input
                type="text"
                value={issuedDate}
                onChange={(e) => setIssuedDate(e.target.value)}
                className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm font-mono"
              />
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-700">
            Trích yếu nội dung *
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1.5 text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
              Hủy
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded">
              Lưu công văn
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-3">Số công văn</th>
                <th className="py-2.5 px-3">Ngày</th>
                <th className="py-2.5 px-3">Trích yếu nội dung</th>
                <th className="py-2.5 px-3">Tiến độ triển khai</th>
                <th className="py-2.5 px-3">Trạng thái</th>
                <th className="py-2.5 px-3">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {doc.docNumber}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {doc.issuedDate}
                  </td>
                  <td className="py-2.5 px-3 text-slate-800 max-w-md">{doc.title}</td>
                  <td className="py-2.5 px-3 text-xs text-slate-600">{doc.deploymentProgress}</td>
                  <td className="py-2.5 px-3 text-xs font-medium whitespace-nowrap">
                    <span className={doc.status === 'Hoàn thành' ? 'text-emerald-700' : 'text-blue-700'}>
                      {doc.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {canCreate && doc.status !== 'Hoàn thành' && (
                      <button
                        type="button"
                        onClick={() => onUpdateDoc(doc.id, { status: 'Hoàn thành', deploymentProgress: 'Đã hoàn thành triển khai' })}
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
    </div>
  );
};
