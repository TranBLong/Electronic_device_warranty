import { FormEvent, useEffect, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import { useAuthStore } from '../store/authStore';
import type { Part } from '../types';
import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Alert, Button, DetailGrid, DetailItem, Modal } from '../components/ui';
import { Pagination, parsePaged } from '../components/Pagination';
import { SortHeader } from '../components/SortHeader';
import { TableColumnSettings } from '../components/TableColumnSettings';

function mapPart(d: any): Part {
  return {
    id: d.id ?? d.Id,
    code: d.code ?? d.Code,
    name: d.name ?? d.Name,
    description: d.description ?? d.Description,
    unitPrice: d.unitPrice ?? d.UnitPrice,
    stockQuantity: d.stockQuantity ?? d.StockQuantity,
    isActive: d.isActive ?? d.IsActive,
    createdAt: d.createdAt ?? d.CreatedAt,
  };
}

export default function PartsPage() {
  const { hasRole } = useAuthStore();
  const canWrite = hasRole('Admin', 'Manager');
  const [items, setItems] = useState<Part[]>([]);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Part | null>(null);
  const [form, setForm] = useState({ code: '', name: '', description: '', unitPrice: 0, stockQuantity: 0 });
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Part | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);

  const load = async (p = page, size = pageSize) => {
    try {
      const { data } = await api.get('/api/parts', {
        params: {
          pageNumber: p,
          pageSize: size,
          keyword: appliedKeyword || undefined,
          inStockOnly: inStockOnly || undefined,
          sortBy,
          sortDir,
        },
      });
      const parsed = parsePaged(data, mapPart);
      setItems(parsed.items);
      setPage(parsed.page);
      setPageSize(parsed.pageSize);
      setTotalPages(parsed.totalPages);
      setTotalCount(parsed.totalCount);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    load(page, pageSize);
  }, [page, pageSize, sortBy, sortDir, appliedKeyword, inStockOnly]);

  const toggleSort = (column: string) => {
    setSortDir((direction) => sortBy === column ? (direction === 'asc' ? 'desc' : 'asc') : 'asc');
    setSortBy(column);
    setPage(1);
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', description: '', unitPrice: 0, stockQuantity: 0 });
    setShowForm(true);
  };

  const openEdit = (part: Part) => {
    setEditing(part);
    setForm({
      code: part.code,
      name: part.name,
      description: part.description || '',
      unitPrice: part.unitPrice,
      stockQuantity: part.stockQuantity,
    });
    setShowForm(true);
  };

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) await api.put(`/api/parts/${editing.id}`, form);
      else await api.post('/api/parts', form);
      setShowForm(false);
      setForm({ code: '', name: '', description: '', unitPrice: 0, stockQuantity: 0 });
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (part: Part) => {
    if (!confirm(`Ngừng sử dụng linh kiện "${part.name}" (${part.code})?`)) return;
    try {
      await api.delete(`/api/parts/${part.id}`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-800">Linh kiện</h2>
        {canWrite && (
          <button className="btn-primary" onClick={openCreate}>
            <Plus size={16} /> Thêm linh kiện
          </button>
        )}
      </div>

      {error && <div className="rounded-lg bg-red-50 text-red-700 text-sm px-3 py-2">{error}</div>}

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="relative flex-1 min-w-0">
            <label className="label">Tìm kiếm</label>
            <Search size={16} className="absolute left-3 top-9 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Mã hoặc tên linh kiện"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setAppliedKeyword(keyword.trim());
                  setPage(1);
                }
              }}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600 pb-2 shrink-0">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => { setInStockOnly(e.target.checked); setPage(1); }}
            />
            Chỉ còn hàng
          </label>
          <button className="btn-secondary w-full sm:w-auto shrink-0" onClick={() => { setAppliedKeyword(keyword.trim()); setPage(1); }}>
            Tìm
          </button>
        </div>
      </div>

      <Modal
        open={showForm}
        title={editing ? 'Sửa linh kiện' : 'Thêm linh kiện'}
        onClose={() => setShowForm(false)}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Hủy</Button>
            <Button type="submit" form="part-form" loading={saving}>Lưu</Button>
          </>
        }
      >
        {error && <div className="mb-3"><Alert type="error">{error}</Alert></div>}
        <form id="part-form" onSubmit={onSave} className="space-y-3">
          <div>
            <label className="label">Mã</label>
            <input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
          </div>
          <div>
            <label className="label">Tên</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Đơn giá (VNĐ)</label>
            <input className="input" type="number" min={0} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: +e.target.value })} />
          </div>
          <div>
            <label className="label">Tồn kho</label>
            <input className="input" type="number" min={0} value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: +e.target.value })} />
          </div>
          <div>
            <label className="label">Mô tả</label>
            <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
        </form>
      </Modal>

      <div className="card overflow-x-auto">
        <TableColumnSettings
          tableId="parts"
          columns={[
            { key: 'code', label: 'Mã linh kiện', width: 160 },
            { key: 'name', label: 'Tên linh kiện', width: 300 },
            { key: 'stock', label: 'Tồn kho', width: 150 },
            { key: 'actions', label: 'Thao tác', width: 160, hideable: false },
          ]}
        />
        <table className="w-full text-sm" data-column-table="parts">
          <thead className="bg-slate-50 text-slate-600 border-b">
            <tr>
              <SortHeader label="Mã" column="code" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Tên" column="name" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Tồn kho" column="stock" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <th className="px-4 py-3 text-right text-xs uppercase tracking-wider">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-xs">{p.code}</td>
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3">{p.stockQuantity}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setDetail(p)} title="Chi tiết">
                    <Eye size={14} />
                  </button>
                  {canWrite && (
                    <>
                    <button className="btn-ghost btn-sm" onClick={() => openEdit(p)} title="Sửa">
                      <Pencil size={14} />
                    </button>
                    <button className="btn-ghost btn-sm text-red-600" onClick={() => onDelete(p)} title="Xóa">
                      <Trash2 size={14} />
                    </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-400">Không có dữ liệu</td>
              </tr>
            )}
          </tbody>
        </table>
        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />
      </div>
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `Chi tiết linh kiện #${detail.id}` : 'Chi tiết linh kiện'}
        footer={<Button variant="secondary" onClick={() => setDetail(null)}>Đóng</Button>}
      >
        {detail && (
          <DetailGrid>
            <DetailItem label="Mã">{detail.code}</DetailItem>
            <DetailItem label="Tên">{detail.name}</DetailItem>
            <DetailItem label="Tồn kho">{detail.stockQuantity}</DetailItem>
            <DetailItem label="Đơn giá">{Number(detail.unitPrice).toLocaleString('vi-VN')} ₫</DetailItem>
            <DetailItem label="Trạng thái">{detail.isActive ? 'Đang hoạt động' : 'Ngừng sử dụng'}</DetailItem>
            <DetailItem label="Ngày tạo">{new Date(detail.createdAt).toLocaleDateString('vi-VN')}</DetailItem>
            <DetailItem label="Mô tả" full>{detail.description || 'Chưa có mô tả'}</DetailItem>
          </DetailGrid>
        )}
      </Modal>
    </div>
  );
}
