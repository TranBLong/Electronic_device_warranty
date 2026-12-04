import { FormEvent, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { api, getErrorMessage } from '../api/client';
import { Alert, Button, Input, PageHeader, TextArea } from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { Feedback } from '../types';

function mapItem(d: any): Feedback {
  return {
    id: d.id ?? d.Id,
    repairRequestId: d.repairRequestId ?? d.RepairRequestId,
    customerId: d.customerId ?? d.CustomerId,
    customerName: d.customerName ?? d.CustomerName,
    rating: d.rating ?? d.Rating,
    comment: d.comment ?? d.Comment,
    createdAt: d.createdAt ?? d.CreatedAt,
  };
}

export default function FeedbacksPage() {
  const { hasRole } = useAuthStore();
  const isCustomer = hasRole('Customer');
  const canReview = hasRole('Admin', 'Manager');

  const [items, setItems] = useState<Feedback[]>([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [repairRequestId, setRepairRequestId] = useState('');
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!canReview) return;
    try {
      const { data } = await api.get('/api/feedbacks');
      setItems((Array.isArray(data) ? data : []).map(mapItem));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    load();
  }, [canReview]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setOk('');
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
      await load();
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
        subtitle={isCustomer ? 'Chỉ đánh giá phiếu đã hoàn tất hoặc đã trả máy' : 'Khách đánh giá sau sửa chữa'}
      />
      {error && <Alert type="error">{error}</Alert>}
      {ok && <Alert type="success">{ok}</Alert>}
      {isCustomer && (
        <form className="card p-5 space-y-3 max-w-xl" onSubmit={onSubmit}>
          <Input label="Mã phiếu sửa chữa" value={repairRequestId} onChange={(e) => setRepairRequestId(e.target.value)} required />
          <label className="block text-sm">
            <span className="label">Số sao (1–5)</span>
            <select className="input" value={rating} onChange={(e) => setRating(e.target.value)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <TextArea label="Nhận xét" value={comment} onChange={(e) => setComment(e.target.value)} />
          <Button loading={saving} type="submit">Gửi đánh giá</Button>
        </form>
      )}
      {canReview && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500 border-b">
                <th className="px-4 py-3">Phiếu</th>
                <th className="px-4 py-3">Khách</th>
                <th className="px-4 py-3">Sao</th>
                <th className="px-4 py-3">Nhận xét</th>
                <th className="px-4 py-3">Ngày</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Chưa có đánh giá</td></tr>
              )}
              {items.map((f) => (
                <tr key={f.id} className="border-b border-slate-100">
                  <td className="px-4 py-3">#{f.repairRequestId}</td>
                  <td className="px-4 py-3">{f.customerName}</td>
                  <td className="px-4 py-3">{f.rating}/5</td>
                  <td className="px-4 py-3">{f.comment || '—'}</td>
                  <td className="px-4 py-3">{format(new Date(f.createdAt), 'dd/MM/yyyy HH:mm')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}