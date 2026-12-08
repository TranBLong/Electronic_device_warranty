import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Receipt, Plus, Search, Eye } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { getRepairRequests } from '../api/lists';
import {
  Alert,
  Button,
  Input,
  Modal,
  PageHeader,
  Select,
  DetailGrid,
  DetailItem,
} from '../components/ui';
import { Pagination, parsePaged } from '../components/Pagination';
import { SortHeader } from '../components/SortHeader';
import { TableColumnSettings } from '../components/TableColumnSettings';
import { useAuthStore } from '../store/authStore';
import type { Invoice, Payment, PaymentMethod, RepairRequest } from '../types';

function mapInvoice(d: any): Invoice {
  return {
    id: d.id ?? d.Id,
    invoiceNumber: d.invoiceNumber ?? d.InvoiceNumber,
    repairRequestId: d.repairRequestId ?? d.RepairRequestId,
    partsTotal: d.partsTotal ?? d.PartsTotal,
    laborTotal: d.laborTotal ?? d.LaborTotal,
    totalAmount: d.totalAmount ?? d.TotalAmount,
    status: d.status ?? d.Status,
    issuedAt: d.issuedAt ?? d.IssuedAt,
    paidAt: d.paidAt ?? d.PaidAt,
    customerName: d.customerName ?? d.CustomerName,
    paidAmount: d.paidAmount ?? d.PaidAmount ?? 0,
    remainingAmount: d.remainingAmount ?? d.RemainingAmount ??
      Math.max(0, (d.totalAmount ?? d.TotalAmount ?? 0) - (d.paidAmount ?? d.PaidAmount ?? 0)),
  };
}

function mapPayment(d: any): Payment {
  return {
    id: d.id ?? d.Id,
    invoiceId: d.invoiceId ?? d.InvoiceId,
    amount: d.amount ?? d.Amount,
    method: d.method ?? d.Method,
    note: d.note ?? d.Note,
    paidAt: d.paidAt ?? d.PaidAt,
    receivedByName: d.receivedByName ?? d.ReceivedByName,
  };
}

const money = (n: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(n);

const statusLabel: Record<string, string> = {
  Unpaid: 'Chưa trả',
  PartiallyPaid: 'Trả một phần',
  Paid: 'Đã trả đủ',
  Cancelled: 'Đã hủy',
};

export default function InvoicesPage() {
  const { hasRole } = useAuthStore();
  const isCustomer = hasRole('Customer');
  const canBill = hasRole('Admin', 'Manager', 'Receptionist');

  const [items, setItems] = useState<Invoice[]>([]);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState('issuedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [createOpen, setCreateOpen] = useState(false);
  const [repairRequestId, setRepairRequestId] = useState('');
  const [eligible, setEligible] = useState<RepairRequest[]>([]);
  const [loadingEligible, setLoadingEligible] = useState(false);
  const selected = eligible.find(r => String(r.id) === repairRequestId);
  const [saving, setSaving] = useState(false);

  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [note, setNote] = useState('');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const load = async (p = page, size = pageSize) => {
    try {
      if (isCustomer) {
        const { data } = await api.get('/api/invoices/my');
        const list = (Array.isArray(data) ? data : []).map(mapInvoice);
        setItems(list);
        setTotalCount(list.length);
        setTotalPages(1);
        setPage(1);
      } else {
        const { data } = await api.get('/api/invoices', {
          params: {
            keyword: appliedKeyword || undefined,
            status: status || undefined,
            pageNumber: p,
            pageSize: size,
            sortBy,
            sortDir,
          },
        });
        const parsed = parsePaged(data, mapInvoice);
        setItems(parsed.items);
        setTotalPages(parsed.totalPages);
        setTotalCount(parsed.totalCount);
        setPage(parsed.page);
        setPageSize(parsed.pageSize);
      }
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    load(page, pageSize);
  }, [page, pageSize, appliedKeyword, status, isCustomer, sortBy, sortDir]);

  const toggleSort = (column: string) => {
    setSortDir((direction) => sortBy === column
      ? (direction === 'asc' ? 'desc' : 'asc')
      : 'asc');
    setSortBy(column);
    setPage(1);
  };

  const openPay = async (invoice: Invoice) => {
    setPayInvoice(invoice);
    setAmount(String(invoice.remainingAmount ?? Math.max(0, invoice.totalAmount - (invoice.paidAmount ?? 0))));
    setMethod('Cash');
    setNote('');
    setPayments([]);
    if (!canBill) return;
    try {
      const { data } = await api.get('/api/payments', { params: { invoiceId: invoice.id } });
      setPayments((Array.isArray(data) ? data : []).map(mapPayment));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const openDetail = async (invoice: Invoice) => {
    setLoadingDetail(true);
    setError('');

    try {
      const { data } = await api.get(`/api/invoices/${invoice.id}`);
      setViewInvoice(mapInvoice(data));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingDetail(false);
    }
  };

  const openCreate = async () => {
    setCreateOpen(true); setRepairRequestId(''); setEligible([]); setLoadingEligible(true);
    try { setEligible((await getRepairRequests()).filter(r => !r.hasInvoice && ['Completed','Returned'].includes(r.status))); }
    catch (err) { setError(getErrorMessage(err)); } finally { setLoadingEligible(false); }
  };

  const onCreate = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await api.post('/api/invoices', {
        repairRequestId: Number(repairRequestId),

      });
      setCreateOpen(false);
      setRepairRequestId('');
      await load(1, pageSize);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const onPay = async () => {
    if (!payInvoice) return;
    setSaving(true);
    try {
      await api.post('/api/payments', {
        invoiceId: payInvoice.id,
        amount: Number(amount),
        method,
        note: note.trim() || null,
      });
      setPayInvoice(null);
      await load(page, pageSize);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Hóa đơn"
        subtitle={isCustomer ? 'Hóa đơn sửa chữa của bạn' : 'Tạo hóa đơn và ghi nhận thanh toán'}
        actions={
          canBill ? (
            <Button icon={<Plus size={16} />} onClick={openCreate}>
              Tạo hóa đơn
            </Button>
          ) : undefined
        }
      />
      {error && <Alert type="error">{error}</Alert>}
      {!isCustomer && (
        <div className="card p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Số hóa đơn hoặc tên khách"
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
          <select className="input sm:w-48" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Mọi trạng thái</option>
            <option value="Unpaid">Chưa trả</option>
            <option value="PartiallyPaid">Trả một phần</option>
            <option value="Paid">Đã trả đủ</option>
            <option value="Cancelled">Đã hủy</option>
          </select>
          <Button variant="secondary" onClick={() => { setAppliedKeyword(keyword.trim()); setPage(1); }}>Tìm</Button>
        </div>
      )}
      <div className="card overflow-x-auto">
        <TableColumnSettings
          tableId="invoices"
          columns={[
            { key: 'invoiceNumber', label: 'Số hóa đơn', width: 180 },
            { key: 'repairRequest', label: 'Phiếu sửa chữa', width: 120 },
            { key: 'customer', label: 'Khách hàng', width: 200 },
            { key: 'total', label: 'Tổng tiền', width: 160 },
            { key: 'status', label: 'Trạng thái', width: 150 },
            { key: 'issuedAt', label: 'Ngày lập', width: 190 },
            { key: 'actions', label: 'Thao tác', width: 160, hideable: false },
          ]}
        />
        <table className="w-full text-sm" data-column-table="invoices">
          <thead>
            <tr className="text-left text-slate-500 border-b">
              <SortHeader label="Số HĐ" column="invoiceNumber" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Phiếu" column="repairRequestId" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Khách" column="customerName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Tổng" column="totalAmount" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Trạng thái" column="status" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Ngày lập" column="issuedAt" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={canBill ? 7 : 6} className="px-4 py-10 text-center text-slate-400">
                  <Receipt className="mx-auto mb-2" size={20} />
                  Chưa có hóa đơn
                </td>
              </tr>
            )}
            {items.map((inv) => (
              <tr key={inv.id} className="border-b border-slate-100">
                <td className="px-4 py-3 font-medium">{inv.invoiceNumber}</td>
                <td className="px-4 py-3">#{inv.repairRequestId}</td>
                <td className="px-4 py-3">{inv.customerName || '—'}</td>
                <td className="px-4 py-3">{money(inv.totalAmount)}</td>
                <td className="px-4 py-3">{statusLabel[inv.status] || inv.status}</td>
                <td className="px-4 py-3">{format(new Date(inv.issuedAt), 'dd/MM/yyyy HH:mm')}</td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      title="Xem chi tiết hóa đơn"
                      aria-label={`Xem chi tiết hóa đơn ${inv.invoiceNumber}`}
                      disabled={loadingDetail}
                      onClick={() => openDetail(inv)}
                    >
                      <Eye size={14} />
                    </button>

                    {canBill &&
                      inv.status !== 'Paid' &&
                      inv.status !== 'Cancelled' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => openPay(inv)}
                        >
                          Ghi nhận trả
                        </Button>
                      )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!isCustomer && (
          <div className="px-4 pb-3">
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={totalCount}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
            />
          </div>
        )}
      </div>
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Tạo hóa đơn"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Hủy</Button>
            <Button loading={saving} disabled={!selected || loadingEligible} onClick={onCreate}>Lưu</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select label="Phiếu đã hoàn tất, chưa lập hóa đơn" value={repairRequestId} onValueChange={setRepairRequestId} options={[{value:"",label: loadingEligible ? "Đang tải..." : "Chọn phiếu"}, ...eligible.map(r => ({value:String(r.id),label:`#${r.id} — ${r.productName || "Thiết bị"} — ${r.customerName}`}))]} />
          {selected && <p className="text-sm">{selected.isChargeable ? `Tiền công: ${money(selected.laborCost || 0)}` : "Bảo hành miễn phí"}</p>}
          {!loadingEligible && eligible.length === 0 && <p className="text-sm text-slate-500">Không có phiếu đủ điều kiện lập hóa đơn.</p>}
          <p className="text-xs text-slate-500">Tiền công và linh kiện lấy từ phiếu. Chỉnh tiền công tại Yêu cầu sửa chữa → Chi phí trước khi lập hóa đơn.</p>
        </div>
      </Modal>
      <Modal
        open={payInvoice !== null}
        onClose={() => setPayInvoice(null)}
        title={payInvoice ? `Thanh toán ${payInvoice.invoiceNumber}` : 'Thanh toán'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayInvoice(null)}>Đóng</Button>
            <Button loading={saving} onClick={onPay}>Ghi nhận</Button>
          </>
        }
      >
        {payInvoice && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Tổng hóa đơn: {money(payInvoice.totalAmount)}</p>
            <p className="text-sm text-slate-600">Đã thanh toán: {money(payInvoice.paidAmount ?? 0)}</p>
            <p className="text-sm font-medium text-slate-800">Còn phải thanh toán: {money(payInvoice.remainingAmount ?? payInvoice.totalAmount - (payInvoice.paidAmount ?? 0))}</p>
            <Input label="Số tiền" type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <Select
              label="Hình thức"
              value={method}
              onValueChange={(value) => setMethod(value as PaymentMethod)}
              options={[
                { value: 'Cash', label: 'Tiền mặt' },
                { value: 'BankTransfer', label: 'Chuyển khoản' },
                { value: 'Card', label: 'Thẻ' },
              ]}
            />
            <Input label="Ghi chú" value={note} onChange={(e) => setNote(e.target.value)} />
            {payments.length > 0 && (
              <ul className="text-sm text-slate-600 space-y-1">
                {payments.map((p) => (
                  <li key={p.id}>{money(p.amount)} · {p.method} · {p.receivedByName}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={viewInvoice !== null}
        onClose={() => setViewInvoice(null)}
        title={
          viewInvoice
            ? `Chi tiết hóa đơn ${viewInvoice.invoiceNumber}`
            : 'Chi tiết hóa đơn'
        }
        footer={
          <Button
            variant="secondary"
            onClick={() => setViewInvoice(null)}
          >
            Đóng
          </Button>
        }
      >
        {viewInvoice && (
          <DetailGrid>
            <DetailItem label="Số hóa đơn">
              {viewInvoice.invoiceNumber}
            </DetailItem>

            <DetailItem label="Phiếu sửa chữa">
              #{viewInvoice.repairRequestId}
            </DetailItem>

            <DetailItem label="Khách hàng">
              {viewInvoice.customerName || '—'}
            </DetailItem>

            <DetailItem label="Ngày lập">
              {format(new Date(viewInvoice.issuedAt), 'dd/MM/yyyy HH:mm')}
            </DetailItem>

            <DetailItem label="Tiền linh kiện">
              {money(viewInvoice.partsTotal)}
            </DetailItem>

            <DetailItem label="Tiền công">
              {money(viewInvoice.laborTotal)}
            </DetailItem>

            <DetailItem label="Tổng tiền">
              <span className="font-semibold text-indigo-600">
                {money(viewInvoice.totalAmount)}
              </span>
            </DetailItem>

            <DetailItem label="Trạng thái">
              {statusLabel[viewInvoice.status] || viewInvoice.status}
            </DetailItem>

            <DetailItem label="Đã thanh toán">
              {money(viewInvoice.paidAmount ?? 0)}
            </DetailItem>

            <DetailItem label="Còn phải thanh toán">
              {money(viewInvoice.remainingAmount ?? 0)}
            </DetailItem>

            <DetailItem label="Ngày thanh toán">
              {viewInvoice.paidAt
                ? format(new Date(viewInvoice.paidAt), 'dd/MM/yyyy HH:mm')
                : 'Chưa thanh toán'}
            </DetailItem>
          </DetailGrid>
        )}

        {loadingDetail && (
          <p className="text-sm text-slate-500">Đang tải chi tiết hóa đơn...</p>
        )}
      </Modal>
    </div>
  );
}