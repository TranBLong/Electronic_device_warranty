import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { api, getErrorMessage } from '../api/client';
import { Alert, Button, PageHeader } from '../components/ui';
import { Pagination, parsePaged } from '../components/Pagination';
import type { AppNotification } from '../types';

function mapItem(d: any): AppNotification {
  return {
    id: d.id ?? d.Id,
    title: d.title ?? d.Title,
    message: d.message ?? d.Message,
    type: d.type ?? d.Type,
    isRead: d.isRead ?? d.IsRead,
    createdAt: d.createdAt ?? d.CreatedAt,
    repairRequestId: d.repairRequestId ?? d.RepairRequestId,
  };
}

export default function NotificationsPage() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [error, setError] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [unread, setUnread] = useState(0);

  const load = async (p = page, size = pageSize) => {
    try {
      const [{ data }, countRes] = await Promise.all([
        api.get('/api/notifications', {
          params: { pageNumber: p, pageSize: size, unreadOnly: unreadOnly || undefined },
        }),
        api.get('/api/notifications/unread-count'),
      ]);
      const parsed = parsePaged(data, mapItem);
      setItems(parsed.items);
      setTotalPages(parsed.totalPages);
      setTotalCount(parsed.totalCount);
      setPage(parsed.page);
      setPageSize(parsed.pageSize);
      setUnread(countRes.data?.count ?? countRes.data?.Count ?? 0);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    load(page, pageSize);
  }, [page, pageSize, unreadOnly]);

  const markOne = async (id: number) => {
    try {
      await api.put(`/api/notifications/${id}/read`);
      await load(page, pageSize);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const markAll = async () => {
    try {
      await api.put('/api/notifications/read-all');
      await load(1, pageSize);
      setPage(1);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Thông báo"
        subtitle={`${unread} chưa đọc`}
        actions={<Button variant="secondary" onClick={markAll}>Đánh dấu đã đọc hết</Button>}
      />
      {error && <Alert type="error">{error}</Alert>}
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} />
        Chỉ hiện chưa đọc
      </label>
      <div className="space-y-2">
        {items.length === 0 && <div className="card p-8 text-center text-slate-400">Không có thông báo</div>}
        {items.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => { if (!n.isRead) markOne(n.id); }}
            className={`card w-full text-left p-4 ${n.isRead ? 'opacity-70' : 'border-blue-200'}`}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="font-medium text-slate-800">{n.title}</p>
              <span className="text-xs text-slate-400">{format(new Date(n.createdAt), 'dd/MM/yyyy HH:mm')}</span>
            </div>
            <p className="text-sm text-slate-600 mt-1">{n.message}</p>
            <p className="text-xs text-slate-400 mt-2">
              {n.type}
              {n.repairRequestId ? ` · phiếu #${n.repairRequestId}` : ''}
              {n.isRead ? '' : ' · chưa đọc'}
            </p>
          </button>
        ))}
      </div>
      <Pagination
        page={page}
        totalPages={totalPages}
        totalCount={totalCount}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
      />
    </div>
  );
}