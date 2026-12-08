
import { FormEvent, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { api, getErrorMessage } from '../api/client';
import { Alert, Button, Select, PageHeader, TextArea } from '../components/ui';
import { Pagination, parsePaged } from '../components/Pagination';
import { TableColumnSettings } from '../components/TableColumnSettings';
import { SortHeader } from '../components/SortHeader';
import { useAuthStore } from '../store/authStore';
import { useSearchParams } from 'react-router-dom';
import { getRepairRequests } from '../api/lists';
import type { Feedback, RepairRequest } from '../types';

function mapItem(d: any): Feedback {
  return {
    id: d.id ?? d.Id,
    repairRequestId: d.repairRequestId ?? d.RepairRequestId,
    customerId: d.customerId ?? d.CustomerId,
    customerName: d.customerName ?? d.CustomerName,
    rating: d.rating ?? d.Rating,
    technicianName: d.technicianName ?? d.TechnicianName,
    technicianId: d.technicianId ?? d.TechnicianId,
    comment: d.comment ?? d.Comment,
    createdAt: d.createdAt ?? d.CreatedAt,
  };
}

export default function FeedbacksPage() {
  const { hasRole } = useAuthStore();
  const isCustomer = hasRole('Customer');
  const canReview = hasRole('Admin', 'Manager', 'Customer', 'Technician');
  const [params] = useSearchParams();
  const [eligible, setEligible] = useState<RepairRequest[]>([]);
  const refreshEligible = async () => {
    if (!isCustomer) return;
    try {setEligible((await getRepairRequests()).filter(r => (r.status === 'Completed' || r.status === 'Returned') && !r.hasFeedback));}
    catch(e) {setError(getErrorMessage(e));}
  };
  useEffect(() => { void refreshEligible(); }, [isCustomer]);

  const [items, setItems] = useState<Feedback[]>([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [repairRequestId, setRepairRequestId] = useState(params.get('repair') || '');
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const load = async (p = page, size = pageSize) => {
    if (!canReview) return;

    try {
      const { data } = await api.get('/api/feedbacks', {
        params: {
          pageNumber: p,
          pageSize: size,
          sortBy,
          sortDir,
        },
      });

      const parsed = parsePaged(data, mapItem);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReview, page, pageSize, sortBy, sortDir]);

  const toggleSort = (column: string) => {
    setSortDir((direction) => sortBy === column ? (direction === 'asc' ? 'desc' : 'asc') : 'asc');
    setSortBy(column);
    setPage(1);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setOk('');
    setError('');

    try {
      await api.post('/api/feedbacks', {
        repairRequestId: Number(repairRequestId),
        rating: Number(rating),
        comment: comment.trim() || null,
      });

      setOk('Đã gửi đánh giá.');
      setRepairRequestId('');
      setComment('');
      setRating('5');

      await load(page, pageSize);
      await refreshEligible();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Đánh giá"
        subtitle={
          isCustomer
            ? 'Chỉ đánh giá phiếu đã hoàn tất hoặc đã trả máy'
            : 'Khách đánh giá sau sửa chữa'
        }
      />

      {error && <Alert type="error">{error}</Alert>}
      {ok && <Alert type="success">{ok}</Alert>}

      {isCustomer && (
        <form
          className="card p-5 space-y-3 max-w-xl"
          onSubmit={onSubmit}
        >
          <Select label="Phiếu đã hoàn tất / trả máy" value={repairRequestId}
            onValueChange={setRepairRequestId} placeholder="-- Chọn yêu cầu --" required
            options={eligible.map(r => ({value:r.id, label:`#${r.id} — ${r.productName || 'Thiết bị'} — ${r.technicianName || 'Chưa gán kỹ thuật viên'}`}))} />
          {eligible.length === 0 && <p className="text-sm text-slate-500">Chưa có phiếu đủ điều kiện đánh giá.</p>}

          <label className="block text-sm">
            <span className="label">Số sao (1–5)</span>
            <select
              className="input"
              value={rating}
              onChange={(e) => setRating(e.target.value)}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <TextArea
            label="Nhận xét"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />

          <Button loading={saving} type="submit" disabled={!eligible.some(r => r.id === Number(repairRequestId))}>
            Gửi đánh giá
          </Button>
        </form>
      )}

      {canReview && (
        <div className="card overflow-x-auto">
          <TableColumnSettings tableId="feedbacks" columns={[
            { key: 'repairRequest', label: 'Phiếu', width: 100 },
            { key: 'customer', label: 'Khách', width: 180 },
            { key: 'technician', label: 'Kỹ thuật viên', width: 180 },
            { key: 'rating', label: 'Sao', width: 80 },
            { key: 'comment', label: 'Nhận xét', width: 300 },
            { key: 'createdAt', label: 'Ngày', width: 170 },
          ]} />
          <table className="w-full text-sm" data-column-table="feedbacks">
            <thead>
              <tr className="text-left text-slate-500 border-b">
                <SortHeader label="Phiếu" column="repairRequestId" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
                <SortHeader label="Khách" column="customerName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
                <SortHeader label="Kỹ thuật viên" column="technicianName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
                <SortHeader label="Sao" column="rating" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
                <SortHeader label="Nhận xét" column="comment" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
                <SortHeader label="Ngày" column="createdAt" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              </tr>
            </thead>

            <tbody>
              {items.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    Chưa có đánh giá
                  </td>
                </tr>
              )}

              {items.map((f) => (
                <tr
                  key={f.id}
                  className="border-b border-slate-100"
                >
                  <td className="px-4 py-3">
                    #{f.repairRequestId}
                  </td>
                  <td className="px-4 py-3">
                    {f.customerName}
                  </td>
                  <td className="px-4 py-3">{f.technicianName || '—'}</td>
                  <td className="px-4 py-3">
                    {f.rating}/5
                  </td>
                  <td className="px-4 py-3">
                    {f.comment || '—'}
                  </td>
                  <td className="px-4 py-3">
                    {format(
                      new Date(f.createdAt),
                      'dd/MM/yyyy HH:mm'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="p-4">
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={totalCount}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
