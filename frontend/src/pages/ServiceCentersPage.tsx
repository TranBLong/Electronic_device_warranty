import { FormEvent, useEffect, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import { useAuthStore } from '../store/authStore';
import type { ServiceCenter } from '../types';
import { Eye, Plus, Pencil, Trash2 } from 'lucide-react';
import { Button, Input, Alert, Modal, PageHeader, EmptyState, DetailGrid, DetailItem } from '../components/ui';
import { SortHeader } from '../components/SortHeader';
import { Pagination, parsePaged } from '../components/Pagination';
import { TableColumnSettings } from '../components/TableColumnSettings';

function map(d: any): ServiceCenter {
  return {
    id: d.id ?? d.Id,
    name: d.name ?? d.Name,
    address: d.address ?? d.Address,
    phone: d.phone ?? d.Phone,
    isActive: d.isActive ?? d.IsActive,
    createdAt: d.createdAt ?? d.CreatedAt,
  };
}

export default function ServiceCentersPage() {
  const { hasRole } = useAuthStore();
  const canWrite = hasRole('Admin', 'Manager');
  const [items, setItems] = useState<ServiceCenter[]>([]);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<ServiceCenter | null>(null);
  const [form, setForm] = useState({ name: '', address: '', phone: '' });
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ServiceCenter | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');

  const load = async (p = page, size = pageSize) => {
    try {
      const { data } = await api.get('/api/service-centers', {
        params: {
          pageNumber: p,
          pageSize: size,
          keyword: appliedKeyword || undefined,
          sortBy,
          sortDir,
        },
      });
      const parsed = parsePaged(data, map);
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
  }, [page, pageSize, sortBy, sortDir, appliedKeyword]);

  const toggleSort = (column: string) => {
    setSortDir((direction) => sortBy === column ? (direction === 'asc' ? 'desc' : 'asc') : 'asc');
    setSortBy(column);
    setPage(1);
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', address: '', phone: '' });
    setModal(true);
  };
  const openEdit = (c: ServiceCenter) => {
    setEditing(c);
    setForm({ name: c.name, address: c.address, phone: c.phone || '' });
    setModal(true);
  };

  const onSave = async (e?: FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) await api.put(`/api/service-centers/${editing.id}`, form);
      else await api.post('/api/service-centers', form);
      setModal(false);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (c: ServiceCenter) => {
    if (!confirm(`Vô hiệu hóa trung tâm "${c.name}"?`)) return;
    setDeletingId(c.id);
    setError('');
    try {
      await api.delete(`/api/service-centers/${c.id}`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <PageHeader title="Trung tâm bảo hành" subtitle="Danh sách chi nhánh / service center"
        actions={canWrite ? <Button icon={<Plus size={16} />} onClick={openCreate}>Thêm</Button> : undefined} />
      {error && <div className="mb-4"><Alert type="error">{error}</Alert></div>}
      <div className="card p-4 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 min-w-0">
            <Input
              label="Tìm kiếm"
              placeholder="Tên, địa chỉ hoặc số điện thoại"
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
          <div className="shrink-0">
            <Button className="w-full sm:w-auto" onClick={() => { setAppliedKeyword(keyword.trim()); setPage(1); }}>Tìm</Button>
          </div>
        </div>
      </div>
      <div className="card overflow-x-auto">
        <TableColumnSettings
          tableId="service-centers"
          columns={[
            { key: 'name', label: 'Tên trung tâm', width: 200 },
            { key: 'address', label: 'Địa chỉ', width: 280 },
            { key: 'phone', label: 'Số điện thoại', width: 150 },
            { key: 'status', label: 'Trạng thái', width: 140 },
            { key: 'id', label: 'ID', width: 100 },
            { key: 'actions', label: 'Thao tác', width: 160, hideable: false },
          ]}
        />
        <table className="data-table" data-column-table="service-centers">
          <thead>
            <tr>
              <SortHeader label="Tên" column="name" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Địa chỉ" column="address" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="SĐT" column="phone" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Trạng thái" column="status" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="ID" column="id" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td className="font-medium">{c.name}</td>
                <td>{c.address}</td>
                <td>{c.phone || '—'}</td>
                <td><span className={c.isActive ? 'badge-success' : 'badge-neutral'}>{c.isActive ? 'Active' : 'Inactive'}</span></td>
                <td className="font-mono text-xs">{c.id}</td>
                <td className="text-right whitespace-nowrap space-x-1">
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setDetail(c)} title="Chi tiết">
                    <Eye size={14} />
                  </button>
                  {canWrite && (
                    <>
                    <button className="btn-ghost btn-sm" onClick={() => openEdit(c)}><Pencil size={14} /></button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm text-red-600 disabled:opacity-50"
                      onClick={() => onDelete(c)}
                      disabled={deletingId === c.id}
                      title="Vô hiệu hóa trung tâm"
                      aria-label={`Vô hiệu hóa trung tâm ${c.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <EmptyState title="Chưa có trung tâm" />}
        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />
      </div>
      <Modal open={modal} onClose={() => setModal(false)} title={editing ? 'Sửa trung tâm' : 'Thêm trung tâm'}
        footer={<><Button type="button" variant="secondary" onClick={() => setModal(false)}>Hủy</Button><Button type="submit" form="service-center-form" loading={saving}>Lưu</Button></>}>
        <form id="service-center-form" className="space-y-3" onSubmit={onSave}>
          <Input label="Tên" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Input label="Địa chỉ" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
          <Input label="SĐT" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </form>
      </Modal>
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `Chi tiết trung tâm #${detail.id}` : 'Chi tiết trung tâm'}
        footer={<Button variant="secondary" onClick={() => setDetail(null)}>Đóng</Button>}
      >
        {detail && (
          <DetailGrid>
            <DetailItem label="Tên">{detail.name}</DetailItem>
            <DetailItem label="Số điện thoại">{detail.phone || '—'}</DetailItem>
            <DetailItem label="Trạng thái">{detail.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'}</DetailItem>
            <DetailItem label="Ngày tạo">{new Date(detail.createdAt).toLocaleDateString('vi-VN')}</DetailItem>
            <DetailItem label="Địa chỉ" full>{detail.address}</DetailItem>
          </DetailGrid>
        )}
      </Modal>
    </div>
  );
}
