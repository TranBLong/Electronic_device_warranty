import { useCallback, useEffect, useState } from 'react';
import { Search, ClipboardList, RefreshCw, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { api, getErrorMessage } from '../api/client';
import { Alert, Button, PageHeader } from '../components/ui';
import { Pagination, parsePaged } from '../components/Pagination';
import { TableColumnSettings } from '../components/TableColumnSettings';
import { SortHeader } from '../components/SortHeader';

interface AuditLog {
  id: number;
  userId: number | null;
  userName: string;
  action: string;
  entityName: string;
  entityId: string | null;
  oldValues: string | null;
  newValues: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

function mapAuditLog(data: any): AuditLog {
  return {
    id: data.id ?? data.Id,
    userId: data.userId ?? data.UserId ?? null,
    userName: data.userName ?? data.UserName ?? 'System',
    action: data.action ?? data.Action ?? '',
    entityName: data.entityName ?? data.EntityName ?? '',
    entityId: data.entityId ?? data.EntityId ?? null,
    oldValues: data.oldValues ?? data.OldValues ?? null,
    newValues: data.newValues ?? data.NewValues ?? null,
    ipAddress: data.ipAddress ?? data.IpAddress ?? null,
    userAgent: data.userAgent ?? data.UserAgent ?? null,
    createdAt: data.createdAt ?? data.CreatedAt,
  };
}

function prettyJson(value: string | null) {
  if (!value) return 'Không có dữ liệu';
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function actionClass(action: string) {
  switch (action.toUpperCase()) {
    case 'CREATE': return 'badge-success';
    case 'UPDATE': return 'badge-info';
    case 'DELETE': return 'badge-danger';
    default: return 'badge-neutral';
  }
}

export default function AuditLogsPage() {
  const [items, setItems] = useState<AuditLog[]>([]);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const [keyword, setKeyword] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (column: string) => {
    setSortDir((direction) =>
      sortBy === column
        ? direction === 'asc' ? 'desc' : 'asc'
        : 'asc'
    );
    setSortBy(column);
    setPage(1);
  };

  const load = useCallback(async (nextPage = page, nextPageSize = pageSize) => {
    setLoading(true);
    try {
      const { data } = await api.get('/api/audit-logs', {
        params: {
          pageNumber: nextPage,
          pageSize: nextPageSize,
          keyword: keyword.trim() || undefined,
          action: action || undefined,
          sortBy,
          sortDir,
        },
      });
      const result = parsePaged(data, mapAuditLog);
      setItems(result.items);
      setPage(result.page);
      setPageSize(result.pageSize);
      setTotalPages(result.totalPages);
      setTotalCount(result.totalCount);
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, keyword, action, sortBy, sortDir]);

  useEffect(() => {
    load(page, pageSize);
  }, [page, pageSize, action, sortBy, sortDir]);

  const search = () => {
    setPage(1);
    load(1, pageSize);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Nhật ký hoạt động"
        subtitle={`${totalCount.toLocaleString()} hoạt động được ghi nhận`}
        actions={
          <Button variant="secondary" onClick={() => load(page, pageSize)} disabled={loading}>
            <RefreshCw size={15} className="mr-2" /> Làm mới
          </Button>
        }
      />

      {error && <Alert type="error">{error}</Alert>}

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Tìm người dùng, thao tác, đối tượng hoặc ID..."
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && search()}
            />
          </div>
          <select
            className="input sm:w-44"
            value={action}
            onChange={(event) => {
              setAction(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả thao tác</option>
            <option value="CREATE">Thêm (CREATE)</option>
            <option value="UPDATE">Cập nhật (UPDATE)</option>
            <option value="DELETE">Xóa (DELETE)</option>
          </select>
          <Button onClick={search} disabled={loading}>
            <Search size={15} className="mr-2" /> Tìm kiếm
          </Button>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <TableColumnSettings
          tableId="audit-logs"
          columns={[
            { key: 'createdAt', label: 'Thời gian', width: 190 },
            { key: 'user', label: 'Người thực hiện', width: 220 },
            { key: 'action', label: 'Thao tác', width: 150 },
            { key: 'entity', label: 'Đối tượng', width: 160 },
            { key: 'entityId', label: 'ID đối tượng', width: 140 },
            { key: 'details', label: 'Chi tiết', width: 120, hideable: false },
          ]}
        />
        <table className="data-table min-w-[850px]" data-column-table="audit-logs">
          <thead>
            <tr>
              <SortHeader label="Thời gian" column="createdAt" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Người thực hiện" column="userName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Thao tác" column="action" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Đối tượng" column="entityName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="ID đối tượng" column="entityId" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <th className="text-right">Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="whitespace-nowrap">
                  {item.createdAt ? format(new Date(item.createdAt), 'dd/MM/yyyy HH:mm:ss') : '—'}
                </td>
                <td>
                  <div className="font-medium">{item.userName}</div>
                  <div className="text-xs text-slate-400">User ID: {item.userId ?? 'System'}</div>
                </td>
                <td><span className={actionClass(item.action)}>{item.action}</span></td>
                <td>{item.entityName}</td>
                <td>{item.entityId ?? '—'}</td>
                <td className="text-right">
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    title="Xem chi tiết"
                    onClick={() => setSelected(item)}
                  >
                    <Eye size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && !loading && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400">
                  <ClipboardList className="mx-auto mb-2" size={28} />
                  Chưa có nhật ký hoạt động phù hợp
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="p-4">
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

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 flex items-center justify-between border-b bg-white p-5">
              <div>
                <h3 className="text-lg font-semibold text-slate-800">Chi tiết nhật ký #{selected.id}</h3>
                <p className="text-sm text-slate-500">{selected.action} · {selected.entityName} #{selected.entityId ?? '—'}</p>
              </div>
              <button type="button" className="btn-secondary" onClick={() => setSelected(null)}>Đóng</button>
            </div>
            <div className="grid gap-4 p-5 md:grid-cols-2">
              <section>
                <h4 className="mb-2 font-semibold text-slate-700">Dữ liệu trước khi thay đổi</h4>
                <pre className="max-h-80 overflow-auto rounded-xl bg-slate-50 p-3 text-xs text-slate-700">{prettyJson(selected.oldValues)}</pre>
              </section>
              <section>
                <h4 className="mb-2 font-semibold text-slate-700">Dữ liệu sau khi thay đổi</h4>
                <pre className="max-h-80 overflow-auto rounded-xl bg-slate-50 p-3 text-xs text-slate-700">{prettyJson(selected.newValues)}</pre>
              </section>
              <section className="md:col-span-2 space-y-1 text-sm text-slate-600">
                <p><strong>IP:</strong> {selected.ipAddress || 'Không xác định'}</p>
                <p className="break-all"><strong>Trình duyệt:</strong> {selected.userAgent || 'Không xác định'}</p>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
