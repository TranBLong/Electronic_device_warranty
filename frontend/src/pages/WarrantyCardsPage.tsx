import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, getErrorMessage } from '../api/client';
import { useAuthStore } from '../store/authStore';
import type { WarrantyCard, Product, User } from '../types';
import { Eye, Plus, Pencil, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { Button, Alert, PageHeader, EmptyState, Select, Input, Modal, DetailGrid, DetailItem } from '../components/ui';
import { SortHeader } from '../components/SortHeader';
import { Pagination, parsePaged } from '../components/Pagination';
import { TableColumnSettings } from '../components/TableColumnSettings';

function mapCard(d: any): WarrantyCard {
  return {
    id: d.id ?? d.Id,
    productId: d.productId ?? d.ProductId,
    customerId: d.customerId ?? d.CustomerId,
    customerName: d.customerName ?? d.CustomerName,
    productName: d.productName ?? d.ProductName,
    productSerial: d.serialNumber ?? d.SerialNumber ?? d.productSerial,
    startDate: d.startDate ?? d.StartDate,
    endDate: d.endDate ?? d.EndDate,
    status: d.status ?? d.Status,
  };
}

const statusColor: Record<string, string> = {
  Active: 'badge-success',
  Expired: 'badge-neutral',
  Voided: 'badge-danger',
};

export default function WarrantyCardsPage() {
  const { hasRole } = useAuthStore();
  const navigate = useNavigate();
  const isCustomer = hasRole('Customer');
  const canWrite = hasRole('Admin', 'Manager', 'Receptionist');
  const [items, setItems] = useState<WarrantyCard[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<User[]>([]);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ productId: 0, customerId: 0, startDate: '' });
  const [editId, setEditId] = useState<number | null>(null);
  const [editStatus, setEditStatus] = useState('Active');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [detail, setDetail] = useState<WarrantyCard | null>(null);

  const load = async (p = page, size = pageSize) => {
    try {
      const { data } = await api.get('/api/warranty-cards', {
        params: {
          pageNumber: p,
          pageSize: size,
          keyword: appliedKeyword || undefined,
          status: statusFilter || undefined,
          sortBy,
          sortDir,
        },
      });
      const parsed = parsePaged(data, mapCard);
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
  }, [page, pageSize, sortBy, sortDir, appliedKeyword, statusFilter]);

  const loadOptions = async () => {
    try {
      const allProducts: Product[] = [];
      let productPage = 1;
      let productTotalPages = 1;

      do {
        const { data } = await api.get('/api/products', {
          params: { pageNumber: productPage, pageSize: 100 },
        });
        const parsed = parsePaged(data, (d: any) => ({
          id: d.id ?? d.Id,
          name: d.name ?? d.Name,
          brand: d.brand ?? d.Brand,
          model: d.model ?? d.Model,
          serialNumber: d.serialNumber ?? d.SerialNumber,
          warrantyMonths: d.warrantyMonths ?? d.WarrantyMonths,
          createdAt: d.createdAt ?? d.CreatedAt,
        }));
        allProducts.push(...parsed.items);
        productTotalPages = parsed.totalPages;
        productPage += 1;
      } while (productPage <= productTotalPages);
      setProducts(allProducts);

      if (canWrite) {
        try {
          const custRes = await api.get('/api/users/customers');
          setCustomers(parsePaged(custRes.data, (d: any) => ({
            id: d.id ?? d.Id,
            fullName: d.fullName ?? d.FullName,
            email: d.email ?? d.Email,
            role: d.role ?? d.Role,
            isActive: d.isActive ?? d.IsActive,
            createdAt: d.createdAt ?? d.CreatedAt,
          })).items);
        } catch { /* */ }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    if (canWrite) void loadOptions();
  }, [canWrite]);

  const toggleSort = (column: string) => {
    setSortDir((direction) => sortBy === column ? (direction === 'asc' ? 'desc' : 'asc') : 'asc');
    setSortBy(column);
    setPage(1);
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/api/warranty-cards', {
        productId: form.productId,
        customerId: form.customerId,
        startDate: form.startDate || new Date().toISOString().slice(0, 10),
      });
      setShowForm(false);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const onUpdateStatus = async () => {
    if (!editId) return;
    setError('');
    try {
      await api.put(`/api/warranty-cards/${editId}`, { status: editStatus });
      setEditId(null);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const onDelete = async (id: number) => {
    if (!confirm('Xóa / vô hiệu phiếu bảo hành này?')) return;
    setError('');
    try {
      await api.delete(`/api/warranty-cards/${id}`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const openCreate = () => {
    setForm({ productId: 0, customerId: 0, startDate: '' });
    setShowForm(true);
    void loadOptions();
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Phiếu bảo hành" subtitle="Quản lý thời hạn bảo hành thiết bị"
        actions={canWrite ? <Button icon={<Plus size={16} />} onClick={openCreate}>Tạo phiếu BH</Button> : isCustomer ? <Button icon={<Plus size={16} />} onClick={() => navigate('/repair-requests?create=1')}>Gửi yêu cầu sửa chữa</Button> : undefined} />

      {error && <Alert type="error">{error}</Alert>}
      {isCustomer && <div className="card p-4 text-sm text-slate-600">Chọn phiếu còn hiệu lực để yêu cầu bảo hành, hoặc gửi yêu cầu sửa chữa thiết bị khác bằng cách chọn sản phẩm mẫu / tự nhập tên. Yêu cầu ngoài bảo hành có thể phát sinh chi phí.</div>}

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title="Tạo phiếu bảo hành"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Hủy</Button>
            <Button type="submit" form="warranty-card-form">Lưu</Button>
          </>
        }
      >
        <form id="warranty-card-form" onSubmit={onCreate} className="space-y-3">
          <Select label="Sản phẩm" value={form.productId} required placeholder="-- Chọn --"
            onValueChange={(value) => setForm({ ...form, productId: +value })}
            options={products.map((p) => ({ value: p.id, label: `${p.name} (${p.serialNumber})` }))} />
          <Select label="Khách hàng" value={form.customerId} required placeholder="-- Chọn --"
            onValueChange={(value) => setForm({ ...form, customerId: +value })}
            options={customers.map((c) => ({ value: c.id, label: `${c.fullName} (${c.email})` }))} />
          <Input label="Ngày bắt đầu" type="date" value={form.startDate}
            onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        </form>
      </Modal>

      <Modal
        open={Boolean(editId && canWrite)}
        onClose={() => setEditId(null)}
        title={`Sửa trạng thái phiếu bảo hành${editId ? ` #${editId}` : ''}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setEditId(null)}>Hủy</Button>
            <Button onClick={onUpdateStatus}>Lưu</Button>
          </>
        }
      >
          <Select label="Trạng thái" value={editStatus}
            onValueChange={setEditStatus}
            options={[
              { value: 'Active', label: 'Active' },
              { value: 'Expired', label: 'Expired' },
              { value: 'Voided', label: 'Voided' },
            ]} />
      </Modal>

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 min-w-0">
            <Input
              label="Tìm kiếm"
              placeholder="Sản phẩm, số serial hoặc khách hàng"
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
          <Modal
            open={Boolean(detail)}
            onClose={() => setDetail(null)}
            title={detail ? `Chi tiết phiếu bảo hành #${detail.id}` : 'Chi tiết phiếu bảo hành'}
            footer={<Button variant="secondary" onClick={() => setDetail(null)}>Đóng</Button>}
          >
            {detail && (
              <DetailGrid>
                <DetailItem label="Sản phẩm">{detail.productName || `Sản phẩm #${detail.productId}`}</DetailItem>
                <DetailItem label="Serial"><span className="font-mono text-xs">{detail.productSerial || '—'}</span></DetailItem>
                <DetailItem label="Khách hàng">{detail.customerName || `Khách hàng #${detail.customerId}`}</DetailItem>
                <DetailItem label="Ngày bắt đầu">{detail.startDate ? format(new Date(detail.startDate), 'dd/MM/yyyy') : '—'}</DetailItem>
                <DetailItem label="Ngày kết thúc">{detail.endDate ? format(new Date(detail.endDate), 'dd/MM/yyyy') : '—'}</DetailItem>
                <DetailItem label="Trạng thái">{detail.status}</DetailItem>
              </DetailGrid>
            )}
          </Modal>
          <div className="w-full sm:w-44 shrink-0">
            <Select
              label="Trạng thái"
              value={statusFilter}
              onValueChange={(value) => { setStatusFilter(value); setPage(1); }}
              options={[
                { value: '', label: 'Tất cả' },
                { value: 'Active', label: 'Active' },
                { value: 'Expired', label: 'Expired' },
                { value: 'Voided', label: 'Voided' },
              ]}
            />
          </div>
          <div className="shrink-0">
            <Button className="w-full sm:w-auto" onClick={() => { setAppliedKeyword(keyword.trim()); setPage(1); }}>Tìm</Button>
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <TableColumnSettings
          tableId="warranty-cards"
          columns={isCustomer ? [
            { key: 'id', label: 'ID', width: 70 },
            { key: 'product', label: 'Sản phẩm', width: 300 },
            { key: 'endDate', label: 'Kết thúc', width: 180 },
            { key: 'status', label: 'Trạng thái', width: 180 },
            { key: 'actions', label: 'Thao tác', width: 150, hideable: false },
          ] : [
            { key: 'id', label: 'ID', width: 70 },
            { key: 'product', label: 'Sản phẩm', width: 250 },
            { key: 'customer', label: 'Khách hàng', width: 200 },
            { key: 'endDate', label: 'Kết thúc', width: 160 },
            { key: 'status', label: 'Trạng thái', width: 160 },
            { key: 'actions', label: 'Thao tác', width: 150, hideable: false },
          ]}
        />
        <table className="data-table warranty-table" data-column-table="warranty-cards">
          <thead>
            <tr>
              <SortHeader label="Sản phẩm" column="productName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Khách hàng" column="customerName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Kết thúc" column="endDate" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Trạng thái" column="status" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td>{c.productName || `SP #${c.productId}`}</td>
                <td>{c.customerName || `KH #${c.customerId}`}</td>
                <td>{c.endDate ? format(new Date(c.endDate), 'dd/MM/yyyy') : '-'}</td>
                <td><span className={statusColor[c.status] || 'badge-neutral'}>{c.status}</span></td>
                <td className="text-right whitespace-nowrap space-x-1">
                  <button type="button" className="btn-ghost btn-sm" title="Chi tiết" onClick={() => setDetail(c)}>
                    <Eye size={14} />
                  </button>
                  {isCustomer && c.status === 'Active' && <Button size="sm" onClick={() => navigate(`/repair-requests?create=1&card=${c.id}`)}>Yêu cầu bảo hành</Button>}
                  {canWrite && (
                    <>
                    <button className="btn-ghost btn-sm" onClick={() => { setEditId(c.id); setEditStatus(c.status); }}><Pencil size={14} /></button>
                    <button className="btn-ghost btn-sm text-red-600" onClick={() => onDelete(c.id)}><Trash2 size={14} /></button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <EmptyState title="Không có phiếu bảo hành" />}
        <Pagination
          page={page}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />
      </div>
    </div>
  );
}
