import { FormEvent, useEffect, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import { useAuthStore } from '../store/authStore';
import type { RepairRequest, WarrantyCard, User, RepairRequestStatus, RepairPartLine, Part } from '../types';
import { Plus, Pencil, Trash2, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { Button, Alert, PageHeader, EmptyState, Select, TextArea, Input, Modal } from '../components/ui';
import { SortHeader } from '../components/SortHeader';
import { Pagination, parsePaged } from '../components/Pagination';

function mapReq(d: any): RepairRequest {
  return {
    id: d.id ?? d.Id,
    warrantyCardId: d.warrantyCardId ?? d.WarrantyCardId,
    customerId: d.customerId ?? d.CustomerId,
    customerName: d.customerName ?? d.CustomerName ?? '',
    receptionistId: d.receptionistId ?? d.ReceptionistId,
    technicianId: d.technicianId ?? d.TechnicianId,
    technicianName: d.technicianName ?? d.TechnicianName,
    description: d.description ?? d.Description,
    status: d.status ?? d.Status,
    createdAt: d.createdAt ?? d.CreatedAt,
    updatedAt: d.updatedAt ?? d.UpdatedAt,
    statusHistory: (d.statusHistory ?? d.StatusHistory ?? []).map((h: any) => ({
      id: h.id ?? h.Id,
      oldStatus: h.oldStatus ?? h.OldStatus,
      newStatus: h.newStatus ?? h.NewStatus,
      changedBy: h.changedBy ?? h.ChangedBy,
      changedAt: h.changedAt ?? h.ChangedAt,
    })),
  };
}

const statusColor: Record<string, string> = {
  Received: 'badge-warning',
  InProgress: 'badge-info',
  Completed: 'badge-success',
  Returned: 'badge-neutral',
  Cancelled: 'badge-danger',
};

const statuses: RepairRequestStatus[] = ['Received', 'InProgress', 'Completed', 'Returned', 'Cancelled'];

export default function RepairRequestsPage() {
  const { hasRole, user } = useAuthStore();
  const canCreate = hasRole('Admin', 'Manager', 'Receptionist', 'Customer');
  const canAssign = hasRole('Admin', 'Manager', 'Receptionist');
  const canEdit = hasRole('Admin', 'Manager', 'Receptionist');
  const canStatus = hasRole('Technician', 'Admin', 'Manager');
  const [items, setItems] = useState<RepairRequest[]>([]);
  const [cards, setCards] = useState<WarrantyCard[]>([]);
  const [technicians, setTechnicians] = useState<User[]>([]);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ warrantyCardId: 0, description: '' });
  const [assignId, setAssignId] = useState<number | null>(null);
  const [techId, setTechId] = useState(0);
  const [editId, setEditId] = useState<number | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editTechId, setEditTechId] = useState(0);
  const [partsFor, setPartsFor] = useState<number | null>(null);
  const [partLines, setPartLines] = useState<RepairPartLine[]>([]);
  const [allParts, setAllParts] = useState<Part[]>([]);
  const [partForm, setPartForm] = useState({ partId: 0, quantity: 1 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [viewDesc, setViewDesc] = useState<RepairRequest | null>(null);

  const loadAllCards = async () => {
    const allCards: WarrantyCard[] = [];
    let cardPage = 1;
    let cardTotalPages = 1;
    do {
      const { data } = await api.get('/api/warranty-cards', {
        params: { pageNumber: cardPage, pageSize: 100 },
      });
      const parsed = parsePaged(data, (d: any) => ({
        id: d.id ?? d.Id,
        productId: d.productId ?? d.ProductId,
        customerId: d.customerId ?? d.CustomerId,
        status: d.status ?? d.Status,
        startDate: d.startDate ?? d.StartDate,
        endDate: d.endDate ?? d.EndDate,
        productName: d.productName ?? d.ProductName,
        productSerial: d.serialNumber ?? d.SerialNumber,
      }));
      allCards.push(...parsed.items);
      cardTotalPages = parsed.totalPages;
      cardPage += 1;
    } while (cardPage <= cardTotalPages);
    setCards(allCards);
  };

  const loadAllParts = async () => {
    const allParts: Part[] = [];
    let partPage = 1;
    let partTotalPages = 1;
    do {
      const { data } = await api.get('/api/parts', {
        params: { pageNumber: partPage, pageSize: 100 },
      });
      const parsed = parsePaged(data, (d: any) => ({
        id: d.id ?? d.Id,
        code: d.code ?? d.Code,
        name: d.name ?? d.Name,
        description: d.description ?? d.Description,
        unitPrice: d.unitPrice ?? d.UnitPrice,
        stockQuantity: d.stockQuantity ?? d.StockQuantity,
        isActive: d.isActive ?? d.IsActive,
        createdAt: d.createdAt ?? d.CreatedAt,
      }));
      allParts.push(...parsed.items);
      partTotalPages = parsed.totalPages;
      partPage += 1;
    } while (partPage <= partTotalPages);
    setAllParts(allParts);
  };

  const load = async (p = page, size = pageSize) => {
    try {
      const [reqRes] = await Promise.all([
        api.get('/api/repair-requests', {
          params: {
            pageNumber: p,
            pageSize: size,
            keyword: appliedKeyword || undefined,
            status: statusFilter || undefined,
            sortBy,
            sortDir,
          },
        }),
      ]);
      const parsed = parsePaged(reqRes.data, mapReq);
      setItems(parsed.items);
      setPage(parsed.page);
      setPageSize(parsed.pageSize);
      setTotalPages(parsed.totalPages);
      setTotalCount(parsed.totalCount);
      await loadAllCards();
      if (canAssign) {
        try {
          const techRes = await api.get('/api/users/technicians');
          setTechnicians(parsePaged(techRes.data, (d: any) => ({
              id: d.id ?? d.Id,
              fullName: d.fullName ?? d.FullName,
              email: d.email ?? d.Email,
              role: d.role ?? d.Role,
              isActive: d.isActive ?? d.IsActive,
              createdAt: d.createdAt ?? d.CreatedAt,
            })).items);
        } catch { /* ignore */ }
      }
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    load(page, pageSize);
  }, [page, pageSize, sortBy, sortDir, appliedKeyword, statusFilter]);

  const toggleSort = (column: string) => {
    setSortDir((direction) => sortBy === column ? (direction === 'asc' ? 'desc' : 'asc') : 'asc');
    setSortBy(column);
    setPage(1);
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/api/repair-requests', form);
      setShowForm(false);
      setForm({ warrantyCardId: 0, description: '' });
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const onAssign = async () => {
    if (!assignId || !techId) return;
    setError('');
    try {
      await api.put(`/api/repair-requests/${assignId}/technician`, { technicianId: techId });
      setAssignId(null);
      setTechId(0);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const onStatus = async (id: number, status: RepairRequestStatus) => {
    setError('');
    try {
      await api.put(`/api/repair-requests/${id}/status`, { status });
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const onSaveEdit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!editId) return;
    setError('');
    try {
      await api.put(`/api/repair-requests/${editId}`, { description: editDesc });
      if (canAssign && editTechId) {
        await api.put(`/api/repair-requests/${editId}/technician`, {
          technicianId: editTechId,
        });
      }
      setEditId(null);
      setEditTechId(0);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const onCancel = async (id: number) => {
    if (!confirm('Hủy yêu cầu sửa chữa này?')) return;
    setError('');
    try {
      await api.delete(`/api/repair-requests/${id}`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };


  const openParts = async (id: number) => {
    setPartsFor(id);
    setError('');
    try {
      const [lines] = await Promise.all([
        api.get(`/api/repair-requests/${id}/parts`),
      ]);
      await loadAllParts();
      setPartLines((Array.isArray(lines.data) ? lines.data : []).map((d: any) => ({
        id: d.id ?? d.Id,
        partId: d.partId ?? d.PartId,
        partCode: d.partCode ?? d.PartCode,
        partName: d.partName ?? d.PartName,
        quantity: d.quantity ?? d.Quantity,
        unitPrice: d.unitPrice ?? d.UnitPrice,
        lineTotal: d.lineTotal ?? d.LineTotal,
        addedAt: d.addedAt ?? d.AddedAt,
      })));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const addPartLine = async () => {
    if (!partsFor || !partForm.partId) return;
    try {
      await api.post(`/api/repair-requests/${partsFor}/parts`, partForm);
      await openParts(partsFor);
      setPartForm({ partId: 0, quantity: 1 });
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const removePartLine = async (lineId: number) => {
    if (!partsFor) return;
    try {
      await api.delete(`/api/repair-requests/${partsFor}/parts/${lineId}`);
      await openParts(partsFor);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const canChangeStatus = (r: RepairRequest) => {
    if (hasRole('Admin', 'Manager')) return true;
    if (hasRole('Technician') && Number(r.technicianId) === Number(user?.id)) return true;
    return false;
  };

  const openCreate = () => {
    setForm({ warrantyCardId: 0, description: '' });
    setShowForm(true);
    void loadAllCards();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Yêu cầu sửa chữa"
        subtitle="Theo dõi và cập nhật tiến độ sửa chữa"
        actions={canCreate ? <Button icon={<Plus size={16} />} onClick={openCreate}>Tạo yêu cầu</Button> : undefined}
      />

      {error && <Alert type="error">{error}</Alert>}

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title="Tạo yêu cầu sửa chữa"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Hủy</Button>
            <Button type="submit" form="repair-request-form">Lưu</Button>
          </>
        }
      >
        {error && <div className="mb-3"><Alert type="error">{error}</Alert></div>}
        <form id="repair-request-form" onSubmit={onCreate} className="space-y-3">
          <Select
            label="Phiếu bảo hành"
            value={form.warrantyCardId}
            onValueChange={(value) => setForm({ ...form, warrantyCardId: +value })}
            placeholder="-- Chọn --"
            options={cards.filter((c) => c.status === 'Active').map((c) => ({
              value: c.id,
              label: `#${c.id} — ${c.productName || `SP #${c.productId}`}`,
            }))}
            required
          />
          <TextArea label="Mô tả sự cố" value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })} required />
        </form>
      </Modal>

      <Modal
        open={Boolean(assignId)}
        onClose={() => {
          setAssignId(null);
          setTechId(0);
        }}
        title={`Gán kỹ thuật viên${assignId ? ` cho yêu cầu #${assignId}` : ''}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => {
              setAssignId(null);
              setTechId(0);
            }}>Hủy</Button>
            <Button onClick={onAssign}>Lưu</Button>
          </>
        }
      >
        {error && <div className="mb-3"><Alert type="error">{error}</Alert></div>}
        <Select
          label="Kỹ thuật viên"
          value={techId}
          onValueChange={(value) => setTechId(+value)}
          placeholder="-- Chọn --"
          options={technicians.map((t) => ({ value: t.id, label: t.fullName }))}
        />
      </Modal>

      <Modal
        open={Boolean(editId)}
        onClose={() => {
          setEditId(null);
          setEditTechId(0);
        }}
        title={`Sửa yêu cầu${editId ? ` #${editId}` : ''}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => {
              setEditId(null);
              setEditTechId(0);
            }}>Hủy</Button>
            <Button type="submit" form="repair-request-edit-form">Lưu</Button>
          </>
        }
      >
        {error && <div className="mb-3"><Alert type="error">{error}</Alert></div>}
        <form id="repair-request-edit-form" onSubmit={onSaveEdit} className="space-y-3">
          <TextArea label={`Sửa mô tả #${editId}`} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
          {canAssign && (
            <div>
              <Select
                label="Kỹ thuật viên"
                value={editTechId}
                onValueChange={(value) => setEditTechId(+value)}
                placeholder="-- Chọn / giữ nguyên --"
                options={technicians.map((t) => ({
                  value: t.id,
                  label: t.fullName,
                }))}
              />
            </div>
          )}
        </form>
      </Modal>

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 min-w-0">
            <Input
              label="Tìm kiếm"
              placeholder="Mô tả, khách hàng hoặc kỹ thuật viên"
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
          <div className="w-full sm:w-44 shrink-0">
            <Select
              label="Trạng thái"
              value={statusFilter}
              onValueChange={(value) => { setStatusFilter(value); setPage(1); }}
              options={[
                { value: '', label: 'Tất cả' },
                ...statuses.map((status) => ({ value: status, label: status })),
              ]}
            />
          </div>
          <div className="shrink-0">
            <Button className="w-full sm:w-auto" onClick={() => { setAppliedKeyword(keyword.trim()); setPage(1); }}>Tìm</Button>
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <SortHeader label="ID" column="id" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Khách hàng" column="customer" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Mô tả" column="description" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Trạng thái" column="status" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Kỹ thuật viên" column="technician" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Ngày tạo" column="createdAt" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">#{r.id}</td>
                <td>{r.customerName || `#${r.customerId}`}</td>
                <td className="w-[260px] max-w-[260px] align-top">
                  <p className="line-clamp-2 break-words text-sm leading-5" title={r.description}>
                    {r.description}
                  </p>
                  {r.description && r.description.length > 55 && (
                    <button
                      type="button"
                      className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                      onClick={() => setViewDesc(r)}
                    >
                      <Eye size={12} />
                      Xem
                    </button>
                  )}
                </td>
                <td><span className={statusColor[r.status] || 'badge-neutral'}>{r.status}</span></td>
                <td>{r.technicianName || <span className="text-slate-400">Chưa gán</span>}</td>
                <td className="text-xs text-slate-500">{r.createdAt ? format(new Date(r.createdAt), 'dd/MM/yyyy HH:mm') : ''}</td>
                <td className="w-[330px] whitespace-nowrap text-right align-middle">
                  <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                    {canAssign && !r.technicianId && r.status === 'Received' && (
                      <Button size="sm" variant="secondary" onClick={() => {
                        setAssignId(r.id);
                        setTechId(0);
                      }}>Gán KT</Button>
                    )}
                    {canChangeStatus(r) && (
                      <div className="w-[112px] shrink-0">
                        <Select
                          className="h-[34px] text-xs py-1"
                          value={r.status}
                          onValueChange={(value) => onStatus(r.id, value as RepairRequestStatus)}
                          options={statuses.map((status) => ({ value: status, label: status }))}
                        />
                      </div>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => openParts(r.id)}>Linh kiện</Button>
                    {canEdit && (
                      <>
                        <button className="btn-ghost btn-sm" onClick={() => {
                          setEditId(r.id);
                          setEditDesc(r.description);
                          setEditTechId(r.technicianId ? Number(r.technicianId) : 0);
                        }} title="Sửa">
                          <Pencil size={14} />
                        </button>
                        <button className="btn-ghost btn-sm text-red-600" onClick={() => onCancel(r.id)} title="Hủy">
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <EmptyState title="Không có yêu cầu" description="Chưa có yêu cầu sửa chữa nào." />}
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
        open={Boolean(viewDesc)}
        onClose={() => setViewDesc(null)}
        title={viewDesc ? `Mô tả yêu cầu #${viewDesc.id}` : 'Mô tả yêu cầu'}
        footer={
          <Button variant="secondary" onClick={() => setViewDesc(null)}>
            Đóng
          </Button>
        }
      >
        <p className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
          {viewDesc?.description || 'Không có mô tả'}
        </p>
      </Modal>

      <Modal
        open={Boolean(partsFor)}
        onClose={() => setPartsFor(null)}
        title={`Linh kiện — yêu cầu${partsFor ? ` #${partsFor}` : ''}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setPartsFor(null)}>Hủy</Button>
            {canStatus && <Button onClick={addPartLine}>Lưu</Button>}
          </>
        }
      >
          {error && <div className="mb-3"><Alert type="error">{error}</Alert></div>}
          <ul className="text-sm space-y-1">
            {partLines.map((l) => (
              <li key={l.id} className="flex justify-between gap-2 border-b border-slate-100 py-1">
                <span>{l.partCode} — {l.partName} × {l.quantity}</span>
                <span className="flex items-center gap-2">
                  {Number(l.lineTotal).toLocaleString('vi-VN')} ₫
                  {canStatus && (
                    <button className="text-red-600 text-xs" onClick={() => removePartLine(l.id)}>Xóa</button>
                  )}
                </span>
              </li>
            ))}
            {partLines.length === 0 && <li className="text-slate-400">Chưa dùng linh kiện</li>}
          </ul>
          {canStatus && (
            <div className="mt-4 space-y-3">
              <div>
                <label className="label">Linh kiện</label>
                <Select
                  value={partForm.partId}
                  placeholder="-- Chọn --"
                  onValueChange={(value) => setPartForm({ ...partForm, partId: +value })}
                  options={allParts.map((part) => ({
                    value: part.id,
                    label: `${part.code} — ${part.name} (tồn ${part.stockQuantity})`,
                  }))}
                />
              </div>
              <div>
                <label className="label">Số lượng</label>
                <input className="input" type="number" min={1} value={partForm.quantity}
                  onChange={(e) => setPartForm({ ...partForm, quantity: +e.target.value })} />
              </div>
            </div>
          )}
      </Modal>
    </div>
  );
}
