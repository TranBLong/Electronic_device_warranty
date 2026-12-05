
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { ArrowLeft, Search, ShieldCheck, ShieldAlert, ShieldX } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';

interface WarrantyLookupResult {
  id: number;
  productId: number;
  productName: string;
  serialNumber: string;
  startDate: string;
  endDate: string;
  status: string;
}

function formatDate(value: string) {
  if (!value) return '—';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('vi-VN').format(date);
}

function getStatusInfo(status: string) {
  switch (status) {
    case 'Active':
      return {
        label: 'Còn bảo hành',
        className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
        icon: <ShieldCheck size={20} />,
      };
    case 'Expired':
      return {
        label: 'Đã hết hạn',
        className: 'bg-amber-50 text-amber-700 ring-amber-600/20',
        icon: <ShieldAlert size={20} />,
      };
    case 'Voided':
      return {
        label: 'Đã vô hiệu',
        className: 'bg-red-50 text-red-700 ring-red-600/20',
        icon: <ShieldX size={20} />,
      };
    default:
      return {
        label: status || 'Không xác định',
        className: 'bg-slate-100 text-slate-700 ring-slate-500/20',
        icon: <ShieldAlert size={20} />,
      };
  }
}

export default function WarrantyLookupPage() {
  const [serialNumber, setSerialNumber] = useState('');
  const [result, setResult] = useState<WarrantyLookupResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const serial = serialNumber.trim().toUpperCase();

    if (!serial) {
      setError('Vui lòng nhập mã Serial Number.');
      setResult(null);
      return;
    }

    setLoading(true);
    setError('');
    setResult(null);

    try {
      const response = await api.get(
        `/api/warranty-cards/by-serial/${encodeURIComponent(serial)}`
      );

      const data = response.data;

      setResult({
        id: data.id ?? data.Id,
        productId: data.productId ?? data.ProductId,
        productName: data.productName ?? data.ProductName,
        serialNumber: data.serialNumber ?? data.SerialNumber,
        startDate: data.startDate ?? data.StartDate,
        endDate: data.endDate ?? data.EndDate,
        status: data.status ?? data.Status,
      });
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 404) {
        setError('Không tìm thấy thông tin bảo hành với mã Serial này.');
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const statusInfo = result ? getStatusInfo(result.status) : null;

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center justify-between">
          <Link
            to="/login"
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-blue-600"
          >
            <ArrowLeft size={16} />
            Quay lại đăng nhập
          </Link>

          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck size={24} />
            <span className="text-lg font-bold">E-Warranty</span>
          </div>
        </div>

        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
            <Search size={30} />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tra cứu bảo hành
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            Nhập mã Serial Number trên thiết bị để kiểm tra thông tin bảo hành.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label htmlFor="serialNumber" className="mb-2 block text-sm font-semibold text-slate-700">
                Mã Serial Number
              </label>

              <input
                id="serialNumber"
                type="text"
                value={serialNumber}
                onChange={(event) => setSerialNumber(event.target.value)}
                placeholder="Ví dụ: DLSXPS13-001"
                autoComplete="off"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm uppercase outline-none transition placeholder:normal-case placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Search size={17} />
              {loading ? 'Đang tra cứu...' : 'Tra cứu ngay'}
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {result && statusInfo && (
            <div className="mt-6 border-t border-slate-100 pt-6">
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    Kết quả tra cứu
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">
                    {result.productName || 'Sản phẩm'}
                  </h2>
                </div>

                <span
                  className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold ring-1 ring-inset ${statusInfo.className}`}
                >
                  {statusInfo.icon}
                  {statusInfo.label}
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs text-slate-500">Mã Serial Number</p>
                  <p className="mt-1 break-all font-mono text-sm font-semibold text-slate-900">
                    {result.serialNumber}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs text-slate-500">Mã phiếu bảo hành</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    #{result.id}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs text-slate-500">Ngày bắt đầu</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {formatDate(result.startDate)}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="text-xs text-slate-500">Ngày kết thúc</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {formatDate(result.endDate)}
                  </p>
                </div>
              </div>

              <p className="mt-5 text-xs leading-relaxed text-slate-500">
                Thông tin trên được truy xuất từ hệ thống E-Warranty.
                Nếu có sai lệch, vui lòng liên hệ trung tâm bảo hành để được hỗ trợ.
              </p>
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          © 2026 E-Warranty System
        </p>
      </div>
    </div>
  );
}
