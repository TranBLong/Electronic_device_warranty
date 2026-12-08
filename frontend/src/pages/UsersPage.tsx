import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import { useAuthStore } from '../store/authStore';
import type { User, UserRole, ServiceCenter, TechnicianPerformance } from '../types';
import { Plus, Pencil, Trash2, Search, Users, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { Button, Alert, Modal, Select, DetailGrid, DetailItem } from '../components/ui';
import { Pagination, parsePaged } from '../components/Pagination';
import UserAvatar from '../components/UserAvatar';
import { getCenters } from '../api/lists';
import { SortHeader } from '../components/SortHeader';
import { TableColumnSettings } from '../components/TableColumnSettings';

function mapUser(d: any): User {
  return {
    id: d.id ?? d.Id,
    fullName: d.fullName ?? d.FullName,
    email: d.email ?? d.Email,
    phone: d.phone ?? d.Phone,
    address: d.address ?? d.Address ?? null,
    dateOfBirth: d.dateOfBirth ?? d.DateOfBirth ?? null,
    gender: d.gender ?? d.Gender ?? null,
    role: d.role ?? d.Role,
    isActive: d.isActive ?? d.IsActive,
    createdAt: d.createdAt ?? d.CreatedAt,
    avatarUrl: d.avatarUrl ?? d.AvatarUrl,
    serviceCenterId: d.serviceCenterId ?? d.ServiceCenterId,
    serviceCenterName: d.serviceCenterName ?? d.ServiceCenterName,
  };
}

const roles: UserRole[] = ['Admin', 'Manager', 'Receptionist', 'Technician', 'Customer'];

const roleBadge: Record<string, string> = {
  Admin: 'badge-danger',
  Manager: 'badge-purple',
  Receptionist: 'badge-info',
  Technician: 'badge-warning',
  Customer: 'badge-success',
};

const emptyForm = {
  fullName: '',
  email: '',
  password: '',
  phone: '',
  address: '',
  dateOfBirth: '',
  gender: '',
  role: 'Customer' as UserRole,
  isActive: true,
  serviceCenterId: 0,
};

export default function UsersPage() {
  const { hasRole, user: me } = useAuthStore();
  const isAdmin = hasRole('Admin');
  const canManage = hasRole('Admin', 'Manager');

  const [items, setItems] = useState<User[]>([]);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [centerFilter, setCenterFilter] = useState('');
  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [performance, setPerformance] = useState<TechnicianPerformance[]>([]);
  useEffect(() => {
    if (!canManage) return;
    Promise.all([getCenters(), api.get<TechnicianPerformance[]>('/api/users/technicians/performance')])
      .then(([c, p]) => { setCenters(c); setPerformance(p.data); })
      .catch(e => setError(getErrorMessage(e)));
  }, [canManage]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<User | null>(null);
  const [sortBy, setSortBy] = useState('fullname');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    async (p = page, size = pageSize) => {
      if (!canManage) return;
      setLoading(true);
      try {
        const { data } = await api.get('/api/users', {
          params: {
            pageNumber: p,
            pageSize: size,
            keyword: keyword.trim() || undefined,
            role: roleFilter || undefined,
            serviceCenterId: centerFilter === '' ? undefined : Number(centerFilter),
            sortBy,
            sortDir,
          },
        });
        const parsed = parsePaged(data, mapUser);
        setItems(parsed.items);
        setPage(parsed.page);
        setPageSize(parsed.pageSize);
        setTotalPages(parsed.totalPages);
        setTotalCount(parsed.totalCount);
        setError('');
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [canManage, keyword, roleFilter, centerFilter, page, pageSize, sortBy, sortDir]
  );

  useEffect(() => {
    load(1, pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleFilter, centerFilter]);

  useEffect(() => {
    load(page, pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, sortBy, sortDir, roleFilter, centerFilter]);

  const searchNow = () => {
    setPage(1);
    load(1, pageSize);
  };

  const toggleSort = (column: string) => {
    setSortDir((direction) => sortBy === column ? (direction === 'asc' ? 'desc' : 'asc') : 'asc');
    setSortBy(column);
    setPage(1);
  };

  const openCreate = () => {
    if (!isAdmin) return;
    setEditing(null);
    setForm(emptyForm);
    setModal(true);
  };

  const openEdit = (u: User) => {
    if (!isAdmin) return;
    setEditing(u);
    setForm({
      fullName: u.fullName,
      email: u.email,
      password: '',
      phone: u.phone || '',
      address: u.address || '',
      dateOfBirth: u.dateOfBirth ? String(u.dateOfBirth).slice(0, 10) : '',
      gender: u.gender || '',
      role: u.role,
      isActive: u.isActive,
      serviceCenterId: u.serviceCenterId ?? 0,
    });
    setModal(true);
  };

  const onSave = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!isAdmin) return;
    setError('');
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/api/users/${editing.id}`, {
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          address: form.address.trim() || null,
          dateOfBirth: form.dateOfBirth || null,
          gender: form.gender || null,
          role: form.role,
          isActive: form.isActive,
          serviceCenterId: form.role === 'Customer' ? null : form.serviceCenterId || null,
          newPassword: form.password.trim() || null,
        });
      } else {
        if (form.password.length < 8) {
          setError('Mật khẩu tối thiểu 8 ký tự');
          setSaving(false);
          return;
        }
        await api.post('/api/users', {
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          password: form.password,
          phone: form.phone.trim() || null,
          address: form.address.trim() || null,
          dateOfBirth: form.dateOfBirth || null,
          gender: form.gender || null,
          role: form.role,
          isActive: form.isActive,
          serviceCenterId: form.role === 'Customer' ? null : form.serviceCenterId || null,
        });
      }
      setModal(false);
      await load(page, pageSize);
      setPerformance((await api.get<TechnicianPerformance[]>('/api/users/technicians/performance')).data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (u: User) => {
    if (!isAdmin) return;
    if (u.id === me?.id) {
      setError('Không thể vô hiệu hóa chính tài khoản đang đăng nhập.');
      return;
    }
    if (!confirm(`Vô hiệu hóa tài khoản "${u.fullName}" (${u.email})?`)) return;
    try {
      await api.delete(`/api/users/${u.id}`);
      await load(page, pageSize);
      setPerformance((await api.get<TechnicianPerformance[]>('/api/users/technicians/performance')).data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-slate-800 via-slate-700 to-cyan-800 p-6 text-white shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white/15 p-3">
              <Users size={28} />
            </div>
            <div>
              <h2 className="text-2xl font-bold">Người dùng</h2>
              <p className="text-slate-200 text-sm mt-0.5">
                {totalCount > 0
                  ? `${totalCount.toLocaleString()} tài khoản · phân trang server`
                  : 'Quản lý tài khoản hệ thống'}
              </p>
            </div>
          </div>
          {isAdmin && (
            <Button
              className="!bg-white !text-slate-800 hover:!bg-slate-100"
              icon={<Plus size={16} />}
              onClick={openCreate}
            >
              Thêm người dùng
            </Button>
          )}
        </div>
      </div>

      {error && <Alert type="error">{error}</Alert>}

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="relative flex-1 min-w-0">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Tìm tên, email, SĐT…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && searchNow()}
            />
          </div>
          <div className="w-full sm:w-44 shrink-0">
            <Select
              value={roleFilter}
              onValueChange={(value) => {
                setRoleFilter(value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'Tất cả vai trò' },
                ...roles.map((role) => ({ value: role, label: role })),
              ]}
            />
          </div>
          <div className="w-full sm:w-56 shrink-0">
            <Select label="Cơ sở" value={centerFilter} onValueChange={value => { setCenterFilter(value); setPage(1); }}
              options={[{value: '', label: 'Tất cả cơ sở'}, {value: '0', label: 'Chưa phân cơ sở'}, ...centers.map(c => ({value: c.id, label: c.name}))]} />
          </div>
          <div className="shrink-0">
            <Button variant="secondary" className="w-full sm:w-auto" onClick={searchNow} disabled={loading}>
              {loading ? 'Đang tải…' : 'Tìm kiếm'}
            </Button>
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <TableColumnSettings
          tableId="users"
          columns={[
            { key: 'fullName', label: 'Họ tên', width: 220 },
            { key: 'email', label: 'Email', width: 230 },
            { key: 'phone', label: 'Số điện thoại', width: 150 },
            { key: 'role', label: 'Vai trò', width: 130 },
            { key: 'serviceCenter', label: 'Cơ sở', width: 180 },
            { key: 'performance', label: 'Đánh giá KT', width: 180 },
            { key: 'status', label: 'Trạng thái', width: 130 },
            { key: 'createdAt', label: 'Ngày tạo', width: 150 },
            { key: 'actions', label: 'Thao tác', width: 180, hideable: false },
          ]}
        />
        <table className="data-table" data-column-table="users">
          <thead>
            <tr>
              <SortHeader label="Họ tên" column="fullname" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Email" column="email" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="SĐT" column="phone" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Vai trò" column="role" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Cơ sở" column="serviceCenterName" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Đánh giá KT" column="performance" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Trạng thái" column="status" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <SortHeader label="Ngày tạo" column="createdAt" sortKey={sortBy} sortDir={sortDir} onToggle={toggleSort} />
              <th className="text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((u) => (
              <tr key={u.id}>
                <td><div className="flex items-center gap-2 font-medium"><UserAvatar url={u.avatarUrl} name={u.fullName} />{u.fullName}</div></td>
                <td>{u.email}</td>
                <td>{u.phone || '—'}</td>
                <td>
                  <span className={roleBadge[u.role] || 'badge-neutral'}>{u.role}</span>
                </td>
                <td>{u.serviceCenterName || (u.role === 'Customer' || u.role === 'Admin' ? '—' : 'Chưa phân cơ sở')}</td>
                <td>{u.role === 'Technician' ? (() => { const p = performance.find(t => t.id === u.id); return p ? <div className="text-xs"><b>{p.averageRating == null ? 'Chưa có sao' : `${p.averageRating.toFixed(1)}/5 ★`}</b><br />{p.ratingCount} lượt · {p.openJobs} việc mở</div> : '—'; })() : '—'}</td>
                <td>
                  <span className={u.isActive ? 'badge-success' : 'badge-neutral'}>
                    {u.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td>{u.createdAt ? format(new Date(u.createdAt), 'dd/MM/yyyy') : '—'}</td>
                <td className="text-right whitespace-nowrap space-x-1">
                  <button type="button" className="btn-ghost btn-sm" title="Chi tiết" onClick={() => setDetail(u)}>
                    <Eye size={14} />
                  </button>
                  {isAdmin && (
                    <>
                    <button className="btn-ghost btn-sm" title="Sửa" onClick={() => openEdit(u)}>
                      <Pencil size={14} />
                    </button>
                    <button
                      className="btn-ghost btn-sm text-red-600"
                      title="Vô hiệu hóa"
                      onClick={() => onDelete(u)}
                      disabled={u.id === me?.id}
                    >
                      <Trash2 size={14} />
                    </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {items.length === 0 && !loading && (
              <tr>
                <td colSpan={9} className="text-center text-slate-400 py-10">
                  Không có dữ liệu (kiểm tra seed Development hoặc quyền Admin/Manager)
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
            onPageSizeChange={(s) => {
              setPageSize(s);
              setPage(1);
            }}
          />
        </div>
      </div>

      <Modal
        open={modal}
        title={editing ? 'Sửa người dùng' : 'Thêm người dùng'}
        onClose={() => setModal(false)}
        panelClassName="max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setModal(false)}>
              Hủy
            </Button>
            <Button type="submit" form="user-form" loading={saving}>
              Lưu
            </Button>
          </>
        }
      >
          <form id="user-form" onSubmit={onSave} className="space-y-3">
            <div>
              <label className="label">Họ tên</label>
              <input
                className="input"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="label">Email</label>
              <input
                className="input"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="label">{editing ? 'Mật khẩu mới (để trống nếu giữ)' : 'Mật khẩu'}</label>
              <input
                className="input"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required={!editing}
                minLength={editing ? undefined : 8}
              />
            </div>
            <div>
              <label className="label">SĐT</label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Giới tính</label>
              <Select
                value={form.gender}
                onValueChange={(value) => setForm({ ...form, gender: value })}
                placeholder="-- Chọn --"
                options={[
                  { value: 'Male', label: 'Nam' },
                  { value: 'Female', label: 'Nữ' },
                  { value: 'Other', label: 'Khác' },
                ]}
              />
            </div>
            <div>
              <label className="label">Địa chỉ</label>
              <input
                className="input"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Ngày sinh</label>
              <input
                className="input"
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Vai trò</label>
              <Select
                value={form.role}
                onValueChange={(value) => setForm({ ...form, role: value as UserRole, serviceCenterId: value === 'Customer' ? 0 : form.serviceCenterId })}
                options={roles.map((role) => ({ value: role, label: role }))}
              />
            </div>
            {form.role !== 'Customer' && <Select label="Cơ sở làm việc" value={form.serviceCenterId}
              placeholder={form.role === 'Admin' ? 'Toàn hệ thống' : '-- Chọn cơ sở --'}
              required={form.role !== 'Admin' && centers.length > 0}
              onValueChange={value => setForm({...form, serviceCenterId: +value})}
              options={centers.map(c => ({value: c.id, label: c.name}))} />}
            {error && <Alert type="error">{error}</Alert>}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Đang hoạt động
            </label>
          </form>
      </Modal>
      <Modal
          open={Boolean(detail)}
          onClose={() => setDetail(null)}
          title={detail ? `Chi tiết người dùng #${detail.id}` : 'Chi tiết người dùng'}
          footer={<Button variant="secondary" onClick={() => setDetail(null)}>Đóng</Button>}
      >
          {detail && (
            <DetailGrid>
              <DetailItem label="Họ tên"><div className="flex items-center gap-2"><UserAvatar url={detail.avatarUrl} name={detail.fullName} className="h-16 w-16" />{detail.fullName}</div></DetailItem>
              <DetailItem label="Cơ sở">{detail.serviceCenterName || '—'}</DetailItem>
              <DetailItem label="Email">{detail.email}</DetailItem>
              <DetailItem label="Số điện thoại">{detail.phone || '—'}</DetailItem>
              <DetailItem label="Vai trò">{detail.role}</DetailItem>
              <DetailItem label="Trạng thái">{detail.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'}</DetailItem>
              <DetailItem label="Ngày sinh">
                {detail.dateOfBirth ? format(new Date(detail.dateOfBirth), 'dd/MM/yyyy') : '—'}
              </DetailItem>
              <DetailItem label="Giới tính">{detail.gender || '—'}</DetailItem>
              <DetailItem label="Ngày tạo">
                {detail.createdAt ? format(new Date(detail.createdAt), 'dd/MM/yyyy') : '—'}
              </DetailItem>
              <DetailItem label="Địa chỉ" full>{detail.address || '—'}</DetailItem>
            </DetailGrid>
          )}
      </Modal>
    </div>
  );
}
