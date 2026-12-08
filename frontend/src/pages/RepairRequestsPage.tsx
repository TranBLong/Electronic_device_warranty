import { ChangeEvent, DragEvent, FormEvent, useEffect, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import { useAuthStore } from '../store/authStore';
import type { RepairRequest, WarrantyCard, User, Product, ServiceCenter, TechnicianPerformance, RepairRequestStatus, RepairPartLine, Part, RepairRequestAttachment } from '../types';
import { Download, ImagePlus, Plus, Pencil, Trash2, Eye, Receipt } from 'lucide-react';
import { format } from 'date-fns';
import { Button, Alert, PageHeader, EmptyState, Select, TextArea, Input, Modal, DetailGrid, DetailItem } from '../components/ui';
import { SortHeader } from '../components/SortHeader';
import { Pagination, parsePaged } from '../components/Pagination';
import { TableColumnSettings } from '../components/TableColumnSettings';
import { getCenters, getProducts, getCustomers } from '../api/lists';
import { useSearchParams, useNavigate } from 'react-router-dom';

function mapReq(d: any): RepairRequest {
  return {
    id: d.id ?? d.Id,
    warrantyCardId: d.warrantyCardId ?? d.WarrantyCardId,
    serviceCenterId: d.serviceCenterId ?? d.ServiceCenterId ?? null,
    serviceCenterName: d.serviceCenterName ?? d.ServiceCenterName ?? null,
    customerId: d.customerId ?? d.CustomerId,
    customerName: d.customerName ?? d.CustomerName ?? '',
    receptionistId: d.receptionistId ?? d.ReceptionistId,
    technicianId: d.technicianId ?? d.TechnicianId,
    technicianName: d.technicianName ?? d.TechnicianName,
    description: d.description ?? d.Description,
    productName: d.productName ?? d.ProductName,
    isRepairOnly: d.isRepairOnly ?? d.IsRepairOnly ?? false,
    isChargeable: d.isChargeable ?? d.IsChargeable ?? false,
    laborCost: d.laborCost ?? d.LaborCost ?? 0,
    hasFeedback: d.hasFeedback ?? d.HasFeedback ?? false,
    hasInvoice: d.hasInvoice ?? d.HasInvoice ?? false,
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

const statusLabel: Record<RepairRequestStatus, string> = { Received: 'Tiếp nhận', InProgress: 'Đang sửa', Completed: 'Hoàn tất', Returned: 'Đã trả máy', Cancelled: 'Đã hủy' };
const statuses: RepairRequestStatus[] = ['Received', 'InProgress', 'Completed', 'Returned', 'Cancelled'];

export default function RepairRequestsPage() {
  const { hasRole, user } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const isCustomer = hasRole('Customer');
  const canCreate = hasRole('Admin', 'Manager', 'Receptionist', 'Customer');
  const canAssign = hasRole('Admin', 'Manager', 'Receptionist');
  const canEdit = hasRole('Admin', 'Manager', 'Receptionist');
  const canStatus = hasRole('Technician', 'Admin', 'Manager');
  const [items, setItems] = useState<RepairRequest[]>([]);
  const [cards, setCards] = useState<WarrantyCard[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianPerformance[]>([]);
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<User[]>([]);
  const [centerFilter, setCenterFilter] = useState('');
  const [mode, setMode] = useState<'warranty' | 'catalog' | 'manual'>('warranty');
  const [saving, setSaving] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [billing, setBilling] = useState<{id: number; isChargeable: boolean; laborCost: number} | null>(null);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ warrantyCardId: 0, catalogProductId: 0, productName: '', description: '', customerId: 0, serviceCenterId: 0 });
  const [assignId, setAssignId] = useState<number | null>(null);
  const [techId, setTechId] = useState(0);
  const [technicianKeyword, setTechnicianKeyword] = useState('');
  const [showAllTechnicians, setShowAllTechnicians] = useState(false);
  const [technicianSort, setTechnicianSort] = useState<
    'recommended' | 'rating-asc' | 'rating-desc' | 'workload'
  >('recommended');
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
  const [viewDetail, setViewDetail] = useState<RepairRequest | null>(null);
  const [attachmentRequestId, setAttachmentRequestId] = useState<number | null>(null);
  const [attachments, setAttachments] = useState<RepairRequestAttachment[]>([]);
  const [attachmentLoading, setAttachmentLoading] = useState(false);
  const [attachmentUploading, setAttachmentUploading] = useState(false);
  const [attachmentReload, setAttachmentReload] = useState(0);
  const [attachmentError, setAttachmentError] = useState('');
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<number | null>(null);
  const [previewUrls, setPreviewUrls] = useState<Record<number, string>>({});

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
        customerName: d.customerName ?? d.CustomerName,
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
    setAllParts(allParts.filter(p => p.isActive && p.stockQuantity > 0));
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
            serviceCenterId: centerFilter ? Number(centerFilter) : undefined,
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
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    load(page, pageSize);
  }, [page, pageSize, sortBy, sortDir, appliedKeyword, statusFilter, centerFilter]);

  useEffect(() => { getCenters().then(setCenters).catch(e => setError(getErrorMessage(e))); }, []);
  useEffect(() => {
    if (!showForm) return;
    let active = true;
    setOptionsLoading(true);
    Promise.all([loadAllCards(), getProducts(), getCenters(), isCustomer ? Promise.resolve([] as User[]) : getCustomers()])
      .then(([, p, c, users]) => {
        if (!active) return;
        setProducts(p); setCenters(c); setCustomers(users);
        setForm(f => ({...f, serviceCenterId: f.serviceCenterId || user?.serviceCenterId || 0}));
      }).catch(e => { if (active) setError(getErrorMessage(e)); })
      .finally(() => { if (active) setOptionsLoading(false); });
    return () => { active = false; };
  }, [showForm, isCustomer, user?.serviceCenterId]);
  useEffect(() => {
    if (!canCreate || searchParams.get('create') !== '1') return;
    const card = Number(searchParams.get('card') || 0);
    setMode(card ? 'warranty' : isCustomer ? 'manual' : 'warranty');
    setForm({ warrantyCardId: card, catalogProductId: 0, productName: '', description: '', customerId: 0, serviceCenterId: user?.serviceCenterId || 0 });
    setShowForm(true);
    setSearchParams({}, {replace: true});
  }, [searchParams, canCreate, isCustomer, setSearchParams, user?.serviceCenterId]);
  useEffect(() => {
    setTechnicians([]); setTechId(0);
    if (assignId == null) return;
    let active = true;
    setCandidatesLoading(true);
    api.get<TechnicianPerformance[]>(`/api/repair-requests/${assignId}/technician-candidates`)
      .then(({data}) => {
        if (active) {
          setTechnicians(data);
          setTechId(0);
          setShowAllTechnicians(false);
          setTechnicianSort('recommended');
        }
      })
      .catch(e => { if (active) setError(getErrorMessage(e)); })
      .finally(() => { if (active) setCandidatesLoading(false); });
    return () => { active = false; };
  }, [assignId]);

  useEffect(() => {
    let active = true;
    const objectUrls: string[] = [];

    setAttachments([]);
    setPreviewUrls({});
    setAttachmentError('');
    if (attachmentRequestId === null) {
      setAttachmentLoading(false);
      return;
    }

    setAttachmentLoading(true);
    const loadAttachments = async () => {
      try {
        const { data } = await api.get(`/api/repair-requests/${attachmentRequestId}/attachments`);
        const list: RepairRequestAttachment[] = (Array.isArray(data) ? data : []).map((item: any) => ({
          id: item.id ?? item.Id,
          fileName: item.fileName ?? item.FileName,
          contentType: item.contentType ?? item.ContentType,
          fileSize: item.fileSize ?? item.FileSize,
          uploadedAt: item.uploadedAt ?? item.UploadedAt,
          uploadedById: item.uploadedById ?? item.UploadedById,
          isAvailable: item.isAvailable ?? item.IsAvailable ?? true,
        }));
        if (!active) return;
        setAttachments(list);

        const imageUrls = await Promise.all(
          list.filter((attachment) => attachment.isAvailable && attachment.contentType.startsWith('image/')).map(async (attachment) => {
            try {
            const response = await api.get(
              `/api/repair-requests/${attachmentRequestId}/attachments/${attachment.id}/download`,
              { responseType: 'blob' }
            );
            const url = URL.createObjectURL(response.data);
            if (!active) {
              URL.revokeObjectURL(url);
              return [attachment.id, ''] as const;
            }
            objectUrls.push(url);
            return [attachment.id, url] as const;
            } catch { return [attachment.id, ''] as const; }
          })
        );
        if (!active) return;
        const urlsById: Record<number, string> = {};
        imageUrls.forEach(([id, url]) => { urlsById[id] = url; });
        setPreviewUrls(urlsById);
      } catch (err) {
        if (active) {
          objectUrls.forEach((url) => URL.revokeObjectURL(url));
          objectUrls.length = 0;
          setPreviewUrls({});
          setAttachmentError(getErrorMessage(err));
        }
      } finally {
        if (active) setAttachmentLoading(false);
      }
    };

    void loadAttachments();
    return () => {
      active = false;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [attachmentRequestId, attachmentReload]);

  const toggleSort = (column: string) => {
    setSortDir((direction) => sortBy === column ? (direction === 'asc' ? 'desc' : 'asc') : 'asc');
    setSortBy(column);
    setPage(1);
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setSuccess('');
    if (centers.length && !form.serviceCenterId) { setError('Vui lòng chọn cơ sở tiếp nhận.'); return; }
    if ((mode === 'warranty' && !form.warrantyCardId) || (mode === 'catalog' && !form.catalogProductId) || (mode === 'manual' && !form.productName.trim()) || !form.description.trim()) {
      setError('Chọn hoặc nhập thiết bị và nội dung sửa chữa.'); return;
    }
    if (!isCustomer && mode !== 'warranty' && !form.customerId) { setError('Vui lòng chọn khách hàng.'); return; }
    setSaving(true);
    try {
      const {data} = await api.post<RepairRequest>('/api/repair-requests', {
        warrantyCardId: mode === 'warranty' ? form.warrantyCardId : 0,
        catalogProductId: mode === 'catalog' ? form.catalogProductId : null,
        productName: mode === 'manual' ? form.productName.trim() : null,
        customerId: !isCustomer && mode !== 'warranty' ? form.customerId : null,
        serviceCenterId: form.serviceCenterId || null,
        description: form.description.trim(),
      });
      setShowForm(false);
      setSuccess(`Đã tạo yêu cầu #${data.id}. Bạn có thể bổ sung ảnh hoặc tệp đính kèm ngay.`);
      setPage(1); await load(1);
      setAttachmentRequestId(data.id);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setSaving(false); }
  };

  const onAssign = async () => {
    if (!assignId || !techId) return;
    setError(''); setSaving(true);
    try {
      await api.put(`/api/repair-requests/${assignId}/technician`, { technicianId: techId });
      setAssignId(null);
      setTechId(0);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally { setSaving(false); }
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

  const onCreateInvoice = async (id: number) => {
    setError('');
    setSuccess('');
    setSaving(true);

    try {
      await api.post('/api/invoices', {
        repairRequestId: id,
      });

      setSuccess(`Đã tạo hóa đơn cho yêu cầu sửa chữa #${id}.`);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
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

  const onUploadAttachment = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const files = input.files ? Array.from(input.files) : [];
    if (files.length === 0 || attachmentRequestId === null) return;
    await uploadAttachments(files);
    input.value = '';
  };

  const uploadAttachments = async (files: File[]) => {
    if (attachmentRequestId === null || files.length === 0) return;
    if (files.length > 10 || files.some(f => f.size > 10 * 1024 * 1024)) { setAttachmentError('Tối đa 10 tệp/lần, mỗi tệp 10 MB.'); return; }
    setAttachmentError('');
    setAttachmentUploading(true);
    try {
      const body = new FormData();
      files.forEach((file) => body.append('files', file));
      await api.post(`/api/repair-requests/${attachmentRequestId}/attachments`, body, {
        headers: { 'Content-Type': undefined },
      });
      setAttachmentReload((version) => version + 1);
    } catch (err) {
      setAttachmentError(getErrorMessage(err));
    } finally {
      setAttachmentUploading(false);
    }
  };

  const onDropAttachments = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    await uploadAttachments(Array.from(event.dataTransfer.files));
  };

  const downloadAttachment = async (attachment: RepairRequestAttachment) => {
    if (attachmentRequestId === null) return;
    setAttachmentError('');
    try {
      const response = await api.get(
        `/api/repair-requests/${attachmentRequestId}/attachments/${attachment.id}/download`,
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setAttachmentError(getErrorMessage(err));
    }
  };

  const deleteAttachment = async (attachment: RepairRequestAttachment) => {
    if (attachmentRequestId === null) return;
    if (!confirm(`Xóa tệp "${attachment.fileName}"?`)) return;
    setAttachmentError('');
    setDeletingAttachmentId(attachment.id);
    try {
      await api.delete(`/api/repair-requests/${attachmentRequestId}/attachments/${attachment.id}`);
      setAttachmentReload((version) => version + 1);
    } catch (err) {
      setAttachmentError(getErrorMessage(err));
    } finally {
      setDeletingAttachmentId(null);
    }
  };


  const openParts = async (id: number) => {
    setPartsFor(id);
    setPartLines([]);
    setError('');
    try {
      const [lines] = await Promise.all([
        api.get(`/api/repair-requests/${id}/parts`),
      ]);
      if (canStatus) await loadAllParts();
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

  const isOpen = (r: RepairRequest) => r.status === 'Received' || r.status === 'InProgress';
  const partsRequest = items.find(r => r.id === partsFor);
  const filteredTechnicians = technicians.filter((t) => {
    const keyword = technicianKeyword.trim().toLocaleLowerCase();

    if (!keyword) return true;

    return (
      (t.fullName || '').toLocaleLowerCase().includes(keyword) ||
      (t.serviceCenterName || '').toLocaleLowerCase().includes(keyword)
    );
  });
  const sortedTechnicians = [...filteredTechnicians].sort((a, b) => {
    switch (technicianSort) {
      case 'rating-asc':
        if (a.averageRating == null) return 1;
        if (b.averageRating == null) return -1;
        return a.averageRating - b.averageRating;

      case 'rating-desc':
        if (a.averageRating == null) return 1;
        if (b.averageRating == null) return -1;
        return b.averageRating - a.averageRating;

      case 'workload':
        return (
          a.openJobs - b.openJobs ||
          a.completedJobs - b.completedJobs
        );

      default:
        return b.score - a.score;
    }
  });
  const canEditParts = canStatus && !!partsRequest && isOpen(partsRequest);
  const nextStatus = (r: RepairRequest): RepairRequestStatus | null => {
    const manager = hasRole('Admin', 'Manager');
    const assignedTech = hasRole('Technician') && r.technicianId === user?.id;
    if ((manager || assignedTech) && r.status === 'Received' && r.technicianId) return 'InProgress';
    if ((manager || assignedTech) && r.status === 'InProgress') return 'Completed';
    if ((manager || hasRole('Receptionist')) && r.status === 'Completed') return 'Returned';
    return null;
  };
  const openCreate = () => {
    setError('');
    setForm({ warrantyCardId: 0, catalogProductId: 0, productName: '', description: '', customerId: 0, serviceCenterId: user?.serviceCenterId || 0 });
    setMode(isCustomer ? 'manual' : 'warranty'); setShowForm(true);
  };
  const saveBilling = async (event: FormEvent) => {
    event.preventDefault(); if (!billing) return;
    setError(''); setSaving(true);
    try { await api.put(`/api/repair-requests/${billing.id}/billing`, { isChargeable: billing.isChargeable, laborCost: billing.isChargeable ? billing.laborCost : 0 }); setBilling(null); await load(); }
    catch(e) { setError(getErrorMessage(e)); } finally { setSaving(false); }
  };
  const reopen = async (r: RepairRequest) => {
    const reason = prompt('Lý do mở lại yêu cầu (ít nhất 5 ký tự):');
    if (reason === null) return;
    if (reason.trim().length < 5 || reason.length > 1000) { setError('Lý do cần từ 5 đến 1000 ký tự.'); return; }
    try { await api.post(`/api/repair-requests/${r.id}/reopen`, {reason: reason.trim()}); await load(); }
    catch(e) { setError(getErrorMessage(e)); }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Yêu cầu sửa chữa"
        subtitle="Theo dõi và cập nhật tiến độ sửa chữa"
        actions={canCreate ? <Button icon={<Plus size={16} />} onClick={openCreate}>Tạo yêu cầu</Button> : undefined}
      />

      {error && <Alert type="error">{error}</Alert>}
      {success && <Alert type="success">{success}</Alert>}

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title="Tạo yêu cầu sửa chữa"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Hủy</Button>
            <Button type="submit" form="repair-request-form" loading={saving} disabled={optionsLoading}>Gửi yêu cầu</Button>
          </>
        }
      >
        {error && <div className="mb-3"><Alert type="error">{error}</Alert></div>}
        <form id="repair-request-form" onSubmit={onCreate} className="space-y-3">
          {optionsLoading && <p className="text-sm text-slate-500">Đang tải danh mục…</p>}
          <Select label="Loại yêu cầu" value={mode} onValueChange={v => setMode(v as typeof mode)} options={[
            {value:'warranty', label:'Bảo hành - chọn sản phẩm từ phiếu của khách'},
            {value:'catalog', label:'Sửa ngoài bảo hành - chọn sản phẩm mẫu'},
            {value:'manual', label:'Sửa ngoài bảo hành - tự nhập tên thiết bị'},
          ]} />
          {mode === 'warranty' && <Select label="Sản phẩm có phiếu bảo hành" value={form.warrantyCardId}
            onValueChange={value => setForm({...form, warrantyCardId: +value})} placeholder="-- Chọn phiếu còn hiệu lực --"
            options={cards.filter(c => c.status === 'Active' && new Date(c.endDate) >= new Date(new Date().toISOString().slice(0,10))).map(c => ({value: c.id, label: `#${c.id} — ${c.productName || `SP #${c.productId}`} · ${c.productSerial || ''}${!isCustomer && c.customerName ? ` · ${c.customerName}` : ''}`}))} required />}
          {mode === 'catalog' && <Select label="Sản phẩm mẫu" value={form.catalogProductId}
            placeholder="Tìm sản phẩm" onValueChange={v => setForm({...form, catalogProductId: +v})}
            options={products.map(p => ({value: p.id, label: `${p.name} — ${p.brand} ${p.model}`}))} required />}
          {mode === 'manual' && <Input label="Tên sản phẩm / thiết bị sửa chữa" value={form.productName} maxLength={200}
            placeholder="VD: Laptop Asus VivoBook, điện thoại bị vỡ màn hình…" onChange={e => setForm({...form, productName: e.target.value})} required />}
          {mode !== 'warranty' && <p className="text-xs text-amber-700">Đây là yêu cầu sửa ngoài bảo hành; hệ thống không cấp phiếu bảo hành mới. Cơ sở sẽ xác định chi phí sau khi tiếp nhận.</p>}
          {!isCustomer && mode !== 'warranty' && <Select label="Khách hàng" value={form.customerId} onValueChange={v => setForm({...form, customerId: +v})}
            options={customers.map(c => ({value: c.id, label: `${c.fullName} (${c.email})`}))} placeholder="-- Chọn khách hàng --" required />}
          <Select label="Cơ sở tiếp nhận" value={form.serviceCenterId} onValueChange={v => setForm({...form, serviceCenterId: +v})}
            options={centers.map(c => ({value:c.id, label:`${c.name} — ${c.address}`}))} placeholder="-- Chọn cơ sở --" required={centers.length > 0} />
          <TextArea label="Nội dung sửa chữa / mô tả sự cố" value={form.description} maxLength={4000}
            placeholder="Mô tả lỗi, thời điểm xuất hiện, yêu cầu kiểm tra hoặc thay linh kiện…"
            onChange={e => setForm({...form, description: e.target.value})} required />
          <p className="text-xs text-slate-500">Sau khi tạo yêu cầu, có thể tải ảnh lỗi và PDF lên ngay.</p>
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
            <Button onClick={onAssign} loading={saving} disabled={!techId || candidatesLoading}>Xác nhận phân công</Button>
          </>
        }
      >
        {error && <div className="mb-3"><Alert type="error">{error}</Alert></div>}
        {candidatesLoading ? <p>Đang tính đề xuất…</p> : technicians.length === 0 ? <Alert type="warning">Chưa có kỹ thuật viên đang hoạt động tại cơ sở này. Admin cần bổ sung nhân viên.</Alert> : <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Chỉ đề xuất kỹ thuật viên cùng cơ sở. Điểm ưu tiên cân bằng
            đánh giá thực tế và khối lượng việc đang mở.
          </p>

          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-0">
              <Select
                label="Sắp xếp kỹ thuật viên"
                value={technicianSort}
                onValueChange={(value) =>
                  setTechnicianSort(value as typeof technicianSort)
                }
                options={[
                  { value: 'recommended', label: 'Đề xuất cân bằng' },
                  { value: 'rating-asc', label: 'Đánh giá thấp → cao' },
                  { value: 'rating-desc', label: 'Đánh giá cao → thấp' },
                  { value: 'workload', label: 'Ít việc trước' },
                ]}
              />
            </div>

            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowAllTechnicians(v => !v)}
            >
              {showAllTechnicians ? 'Thu gọn' : 'Hiển thị toàn bộ'}
            </Button>
          </div>

          <p className="text-xs text-slate-500">
            Đang hiển thị {sortedTechnicians.length} / {technicians.length} kỹ thuật viên.
          </p>

          <Input
            label="Tìm kỹ thuật viên"
            placeholder="Nhập tên hoặc cơ sở..."
            value={technicianKeyword}
            onChange={(e) => setTechnicianKeyword(e.target.value)}
          />

          <div
            className={`space-y-2 overflow-y-auto ${
              showAllTechnicians ? 'max-h-[65vh]' : 'max-h-80'
            }`}
          >
            {sortedTechnicians.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">
                Không tìm thấy kỹ thuật viên phù hợp.
              </p>
            ) : (
              sortedTechnicians.map((t) => {
                const originalIndex = technicians.findIndex(
                  (item) => item.id === t.id
                );

                return (
                  <label
                    key={t.id}
                    className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer ${
                      techId === t.id
                        ? 'border-indigo-500 bg-indigo-50'
                        : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="technician"
                      checked={techId === t.id}
                      onChange={() => setTechId(t.id)}
                      className="mt-1"
                    />

                    <div className="flex-1 min-w-0">
                      <div className="font-semibold">
                        {t.fullName}

                        {originalIndex === 0 && (
                          <span className="badge-success ml-1">
                            Đề xuất tốt nhất
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600">
                        {t.serviceCenterName || 'Chưa phân cơ sở'}
                        {' · '}
                        {t.averageRating == null
                          ? 'Chưa được đánh giá'
                          : `${t.averageRating.toFixed(1)}/5 ★ (${t.ratingCount} lượt)`}
                      </p>

                      <p className="text-xs text-slate-600">
                        {t.openJobs} việc mở · {t.completedJobs} hoàn tất
                        {' · '}
                        Điểm ưu tiên {t.score.toFixed(1)}/100
                      </p>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>}
      </Modal>

      <Modal
        open={Boolean(editId)}
        onClose={() => {
          setEditId(null);
        }}
        title={`Sửa yêu cầu${editId ? ` #${editId}` : ''}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => {
              setEditId(null);
                }}>Hủy</Button>
            <Button type="submit" form="repair-request-edit-form">Lưu</Button>
          </>
        }
      >
        {error && <div className="mb-3"><Alert type="error">{error}</Alert></div>}
        <form id="repair-request-edit-form" onSubmit={onSaveEdit} className="space-y-3">
          <TextArea label={`Sửa mô tả #${editId}`} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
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
                ...statuses.map((status) => ({ value: status, label: statusLabel[status] })),
              ]}
            />
          </div>
          <div className="w-full sm:w-52 shrink-0"><Select label="Cơ sở" value={centerFilter}
            onValueChange={v => {setCenterFilter(v); setPage(1);}} options={[{value:'',label:'Tất cả cơ sở'},...centers.map(c=>({value:c.id,label:c.name}))]} /></div>
          <div className="shrink-0">
            <Button className="w-full sm:w-auto" onClick={() => { setAppliedKeyword(keyword.trim()); setPage(1); }}>Tìm</Button>
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <TableColumnSettings
          tableId="repair-requests"
          columns={[
            { key: 'id', label: 'ID', width: 80 },
            { key: 'customer', label: 'Khách hàng', width: 190 },
            { key: 'product', label: 'Thiết bị', width: 280 },
            { key: 'serviceCenter', label: 'Cơ sở', width: 220 },
            { key: 'status', label: 'Trạng thái', width: 160 },
            { key: 'technician', label: 'Kỹ thuật viên', width: 190 },
            { key: 'actions', label: 'Thao tác', width: 420, hideable: false },
          ]}
        />
        <table className="data-table" data-column-table="repair-requests">
          <thead>
            <tr>
              <SortHeader label="ID" column="id" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Khách hàng" column="customer" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Thiết bị" column="productName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Cơ sở" column="serviceCenterName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Trạng thái" column="status" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Kỹ thuật viên" column="technician" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <th className="px-4 py-3 text-right text-xs font-semibold uppercase">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">#{r.id}</td>
                <td>{r.customerName || `#${r.customerId}`}</td>
                <td>{r.productName || '—'}{r.isRepairOnly && <div className="text-xs text-slate-500">Ngoài bảo hành</div>}</td>
                <td>{r.serviceCenterName || 'Chưa phân cơ sở'}</td>
                <td><span className={statusColor[r.status] || 'badge-neutral'}>{statusLabel[r.status]}</span></td>
                <td>{r.technicianName || <span className="text-slate-400">Chưa gán</span>}</td>
                <td className="whitespace-nowrap text-right align-middle">
                  <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      title="Chi tiết yêu cầu"
                      aria-label={`Chi tiết yêu cầu ${r.id}`}
                      onClick={() => setViewDetail(r)}
                    >
                      <Eye size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm text-blue-600"
                      title="Tải lên / tải xuống ảnh và tệp sửa chữa"
                      aria-label={`Ảnh và tệp đính kèm yêu cầu ${r.id}`}
                      onClick={() => setAttachmentRequestId(r.id)}
                    >
                      <span className="inline-flex items-center gap-1"><ImagePlus size={14} />Tệp</span>
                    </button>
                    {canAssign && isOpen(r) && (
                      <Button size="sm" variant="secondary" onClick={() => {
                        setAssignId(r.id);
                        setTechId(0);
                        setTechnicianKeyword('');
                      }}>{r.technicianId ? 'Đổi KT' : 'Gán KT'}</Button>
                    )}
                    {nextStatus(r) && <Button size="sm" variant="secondary" onClick={() => onStatus(r.id, nextStatus(r)!)}>{statusLabel[nextStatus(r)!]}</Button>}
                    <Button size="sm" variant="ghost" onClick={() => openParts(r.id)}>Linh kiện</Button>
                    {isCustomer && (r.status === 'Completed' || r.status === 'Returned') && !r.hasFeedback && <Button size="sm" variant="secondary" onClick={() => navigate(`/feedbacks?repair=${r.id}`)}>Đánh giá</Button>}

                    {hasRole('Admin', 'Manager', 'Receptionist') &&
                      (r.status === 'Completed' || r.status === 'Returned') &&
                      !r.hasInvoice && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={saving}
                          onClick={() => onCreateInvoice(r.id)}
                        >
                          <span className="inline-flex items-center gap-1">
                            <Receipt size={14} />
                            Tạo HĐ
                          </span>
                        </Button>
                      )}
                    {hasRole('Admin','Manager') && r.status === 'Completed' && !r.hasFeedback && !r.hasInvoice && <Button size="sm" variant="ghost" onClick={() => reopen(r)}>Mở lại</Button>}
                    {canEdit && r.status !== 'Cancelled' && !r.hasInvoice && <Button size="sm" variant="ghost" onClick={() => setBilling({id:r.id, isChargeable:!!r.isChargeable, laborCost:r.laborCost || 0})}>Chi phí</Button>}
                    {canEdit && isOpen(r) && (
                      <>
                        <button className="btn-ghost btn-sm" onClick={() => {
                          setEditId(r.id);
                          setEditDesc(r.description);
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
        open={Boolean(viewDetail)}
        onClose={() => setViewDetail(null)}
        title={viewDetail ? `Chi tiết yêu cầu #${viewDetail.id}` : 'Chi tiết yêu cầu'}
        footer={<Button variant="secondary" onClick={() => setViewDetail(null)}>Đóng</Button>}
      >
        {viewDetail && (
          <DetailGrid>
            <DetailItem label="Khách hàng">{viewDetail.customerName || `#${viewDetail.customerId}`}</DetailItem>
            <DetailItem label="Thiết bị">{viewDetail.productName || '—'}</DetailItem>
            <DetailItem label="Phiếu bảo hành">{viewDetail.isRepairOnly ? 'Sửa ngoài bảo hành' : `#${viewDetail.warrantyCardId}`}</DetailItem>
            <DetailItem label="Cơ sở tiếp nhận">{viewDetail.serviceCenterName || 'Chưa phân cơ sở'}</DetailItem>
            <DetailItem label="Chi phí công">{Number(viewDetail.laborCost || 0).toLocaleString('vi-VN')} ₫</DetailItem>
            <DetailItem label="Trạng thái">{statusLabel[viewDetail.status]}</DetailItem>
            <DetailItem label="Kỹ thuật viên">{viewDetail.technicianName || 'Chưa gán'}</DetailItem>
            <DetailItem label="Ngày tạo">{viewDetail.createdAt ? format(new Date(viewDetail.createdAt), 'dd/MM/yyyy HH:mm') : '—'}</DetailItem>
            <DetailItem label="Cập nhật">{viewDetail.updatedAt ? format(new Date(viewDetail.updatedAt), 'dd/MM/yyyy HH:mm') : '—'}</DetailItem>
            <DetailItem label="Mô tả sự cố" full>
              <p className="whitespace-pre-wrap">{viewDetail.description || 'Không có mô tả'}</p>
            </DetailItem>
            <DetailItem label="Lịch sử trạng thái" full>
              {viewDetail.statusHistory.length > 0 ? (
                <ul className="mt-1 space-y-1">
                  {viewDetail.statusHistory.map((history) => (
                    <li key={history.id}>
                      {history.oldStatus ? `${history.oldStatus} → ` : ''}{history.newStatus}
                      {' · '}{format(new Date(history.changedAt), 'dd/MM/yyyy HH:mm')}
                    </li>
                  ))}
                </ul>
              ) : 'Chưa có lịch sử'}
            </DetailItem>
          </DetailGrid>
        )}
      </Modal>

      <Modal
        open={attachmentRequestId !== null}
        onClose={() => setAttachmentRequestId(null)}
        title={`Ảnh / tệp lỗi${attachmentRequestId !== null ? ` — yêu cầu #${attachmentRequestId}` : ''}`}
        panelClassName="max-w-2xl max-h-[calc(100vh-2rem)] overflow-y-auto"
        footer={<Button type="button" variant="secondary" onClick={() => setAttachmentRequestId(null)}>Đóng</Button>}
      >
        {attachmentError && <div className="mb-3"><Alert type="error">{attachmentError}</Alert></div>}
        <div
          className="mb-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center"
          onDragOver={(event) => event.preventDefault()}
          onDrop={onDropAttachments}
        >
          <label className="label" htmlFor="repair-attachment">
            Chọn nhiều ảnh hoặc tệp PDF, hoặc kéo thả vào đây
          </label>
          <p className="mb-2 text-xs text-slate-500">JPG, PNG, WebP, GIF, PDF; tối đa 10 tệp/lần, 10 MB/tệp. Chỉ người có quyền xem yêu cầu mới tải xuống được.</p>
          <input
            id="repair-attachment"
            className="input"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
            disabled={attachmentLoading || attachmentUploading}
            onChange={onUploadAttachment}
          />
        </div>
        {(attachmentLoading || attachmentUploading) && (
          <p className="mb-3 text-sm text-slate-500">
            {attachmentUploading ? 'Đang tải tệp lên…' : 'Đang tải tệp…'}
          </p>
        )}
        {!attachmentLoading && attachments.length === 0 && (
          <p className="text-sm text-slate-400">Chưa có ảnh hoặc tệp đính kèm.</p>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {attachments.map((attachment) => {
            const preview = previewUrls[attachment.id];
            const isImage = attachment.contentType.startsWith('image/');
            return (
              <div key={attachment.id} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {isImage && preview ? (
                  <a href={preview} target="_blank" rel="noreferrer" className="block">
                    <img src={preview} alt={attachment.fileName} className="h-36 w-full object-cover" />
                  </a>
                ) : (
                  <div className="flex h-36 items-center justify-center bg-slate-100 px-2 text-center text-xs text-slate-500">
                    {attachment.isAvailable === false ? `Tệp không còn trên máy chủ: ${attachment.fileName}` : attachment.fileName}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 p-2 text-xs">
                  <span className="truncate" title={attachment.fileName}>{attachment.fileName}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      className="text-indigo-600 hover:text-indigo-800"
                      title="Tải xuống"
                      aria-label={`Tải xuống ${attachment.fileName}`}
                      disabled={attachment.isAvailable === false}
                      onClick={() => downloadAttachment(attachment)}
                    >
                      <Download size={14} />
                    </button>
                    {(hasRole('Admin', 'Manager', 'Receptionist') || attachment.uploadedById === user?.id) && (
                      <button
                        type="button"
                        className="text-red-600 hover:text-red-800 disabled:opacity-50"
                        title="Xóa tệp"
                        aria-label={`Xóa ${attachment.fileName}`}
                        disabled={deletingAttachmentId === attachment.id}
                        onClick={() => deleteAttachment(attachment)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Modal>

      <Modal open={billing !== null} onClose={() => setBilling(null)} title="Thiết lập chi phí sửa chữa"
        footer={<><Button variant="secondary" onClick={() => setBilling(null)}>Đóng</Button><Button type="submit" form="billing-form" loading={saving}>Lưu</Button></>}>
        {billing && <form id="billing-form" onSubmit={saveBilling} className="space-y-3">
          {error && <Alert type="error">{error}</Alert>}
          <label className="flex items-center gap-2"><input type="checkbox" checked={billing.isChargeable} onChange={e => setBilling({...billing,isChargeable:e.target.checked})} />Tính phí sửa chữa</label>
          <Input type="number" label="Tiền công (VNĐ)" min={0} step="1" max={999999999999999} disabled={!billing.isChargeable} value={billing.laborCost}
            onChange={e => setBilling({...billing,laborCost:Number(e.target.value)})} />
          <p className="text-xs text-slate-500">Linh kiện được tính từ danh sách đã sử dụng. Không thể thay đổi sau khi xuất hóa đơn.</p>
        </form>}
      </Modal>

      <Modal
        open={Boolean(partsFor)}
        onClose={() => setPartsFor(null)}
        title={`Linh kiện — yêu cầu${partsFor ? ` #${partsFor}` : ''}`}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setPartsFor(null)}>Hủy</Button>
            {canEditParts && <Button onClick={addPartLine} disabled={!partForm.partId || partForm.quantity < 1}>Thêm linh kiện</Button>}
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
                  {canEditParts && (
                    <button className="text-red-600 text-xs" onClick={() => removePartLine(l.id)}>Xóa</button>
                  )}
                </span>
              </li>
            ))}
            {partLines.length === 0 && <li className="text-slate-400">Chưa dùng linh kiện</li>}
          </ul>
          {canEditParts && (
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
                <input className="input" type="number" min={1} max={allParts.find(p => p.id === partForm.partId)?.stockQuantity || 10000} value={partForm.quantity}
                  onChange={(e) => setPartForm({ ...partForm, quantity: +e.target.value })} />
              </div>
            </div>
          )}
      </Modal>
    </div>
  );
}
