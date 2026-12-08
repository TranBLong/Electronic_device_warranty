
import { useEffect, useState } from 'react';

type Props = {
  page: number;
  totalPages: number;
  totalCount: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
};

const MIN_PAGE_SIZE = 1;
const MAX_PAGE_SIZE = 100;

export function Pagination({
  page,
  totalPages,
  totalCount,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: Props) {
  const [sizeInput, setSizeInput] = useState(String(pageSize));
  const [pageInput, setPageInput] = useState(String(page));

  useEffect(() => {
    setSizeInput(String(pageSize));
  }, [pageSize]);

  useEffect(() => {
    setPageInput(String(page));
  }, [page]);

  if (totalCount <= 0) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalCount);

  const applyPageNumber = () => {
    const parsed = Number(pageInput);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(page));
      return;
    }
    const nextPage = Math.min(Math.max(1, Math.floor(parsed)), Math.max(1, totalPages));
    setPageInput(String(nextPage));
    if (nextPage !== page) onPageChange(nextPage);
  };

  const applyPageSize = () => {
    if (!onPageSizeChange) return;

    const parsed = Number(sizeInput);

    if (!Number.isFinite(parsed)) {
      setSizeInput(String(pageSize));
      return;
    }

    const nextSize = Math.min(
      MAX_PAGE_SIZE,
      Math.max(MIN_PAGE_SIZE, Math.floor(parsed))
    );

    setSizeInput(String(nextSize));

    if (nextSize !== pageSize) {
      onPageSizeChange(nextSize);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
      <p className="text-sm text-slate-500">
        Hiển thị{' '}
        <span className="font-medium text-slate-700">
          {from}–{to}
        </span>{' '}
        /{' '}
        <span className="font-medium text-slate-700">
          {totalCount}
        </span>{' '}
        bản ghi
      </p>

      <div className="flex items-center gap-2 flex-wrap">
        {onPageSizeChange && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <span>Số lượng/trang:</span>

            <input
              type="number"
              min={MIN_PAGE_SIZE}
              max={MAX_PAGE_SIZE}
              step={1}
              className="input py-1.5 text-sm w-20"
              value={sizeInput}
              aria-label="Số lượng bản ghi trên mỗi trang"
              onChange={(e) => setSizeInput(e.target.value)}
              onBlur={applyPageSize}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  applyPageSize();
                  e.currentTarget.blur();
                }
              }}
            />
          </label>
        )}

        <button
          type="button"
          className="btn-secondary py-1.5 px-3 text-sm disabled:opacity-40"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          ← Trước
        </button>

        <span className="text-sm text-slate-600 tabular-nums px-1">
          {page} / {Math.max(1, totalPages)}
        </span>

        <label className="flex items-center gap-1 text-sm text-slate-600">
          <span>Đến trang:</span>
          <input
            type="number"
            min={1}
            max={Math.max(1, totalPages)}
            step={1}
            className="input py-1.5 text-sm w-16"
            value={pageInput}
            aria-label="Số trang muốn đến"
            onChange={(e) => setPageInput(e.target.value)}
            onBlur={applyPageNumber}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                applyPageNumber();
                e.currentTarget.blur();
              }
            }}
          />
          <button type="button" className="btn-secondary py-1.5 px-2 text-sm" onClick={applyPageNumber}>
            Đến
          </button>
        </label>

        <button
          type="button"
          className="btn-secondary py-1.5 px-3 text-sm disabled:opacity-40"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Sau →
        </button>
      </div>
    </div>
  );
}

/** Normalize API list payload (array or PagedResult). */
export function parsePaged<T>(data: any, mapFn: (d: any) => T) {
  const raw = Array.isArray(data)
    ? data
    : data?.items ?? data?.Items ?? [];

  const page = Number(data?.pageNumber ?? data?.PageNumber ?? 1) || 1;
  const pageSize = Number(data?.pageSize ?? data?.PageSize ?? 20) || 20;
  const totalCount = Number(
    data?.totalCount ??
    data?.TotalCount ??
    (Array.isArray(data) ? data.length : raw.length)
  ) || 0;
  const suppliedTotalPages = data?.totalPages ?? data?.TotalPages;
  const totalPages = Number.isFinite(Number(suppliedTotalPages))
    ? Number(suppliedTotalPages)
    : Math.ceil(totalCount / pageSize);

  return {
    items: (Array.isArray(raw) ? raw : []).map(mapFn),
    page,
    pageSize,
    totalCount,
    totalPages: Math.max(1, totalPages),
  };
}
