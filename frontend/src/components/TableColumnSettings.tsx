import { useEffect, useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';

export type TableColumn = {
  key: string;
  label: string;
  width: number;
  hideable?: boolean;
};

type ColumnPreference = {
  visible: boolean;
  width: number;
};

type Props = {
  tableId: string;
  columns: TableColumn[];
};

const MIN_WIDTH = 60;
const MAX_WIDTH = 700;

function getDefaults(columns: TableColumn[]) {
  return Object.fromEntries(
    columns.map((column) => [
      column.key,
      { visible: true, width: column.width },
    ])
  ) as Record<string, ColumnPreference>;
}

function loadPreferences(tableId: string, columns: TableColumn[]) {
  const defaults = getDefaults(columns);

  try {
    if (typeof window === 'undefined') return defaults;

    const saved = localStorage.getItem(`table-columns-${tableId}`);
    if (!saved) return defaults;

    const parsed = JSON.parse(saved);

    return Object.fromEntries(
      columns.map((column) => {
        const value = parsed[column.key];
        return [
          column.key,
          {
            visible:
              column.hideable === false
                ? true
                : typeof value?.visible === 'boolean'
                  ? value.visible
                  : true,
            width:
              typeof value?.width === 'number'
                ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, value.width))
                : defaults[column.key].width,
          },
        ];
      })
    ) as Record<string, ColumnPreference>;
  } catch {
    return defaults;
  }
}

export function TableColumnSettings({ tableId, columns }: Props) {
  const [preferences, setPreferences] = useState(() =>
    loadPreferences(tableId, columns)
  );

  useEffect(() => {
    localStorage.setItem(
      `table-columns-${tableId}`,
      JSON.stringify(preferences)
    );
  }, [tableId, preferences]);

  const updateColumn = (key: string, changes: Partial<ColumnPreference>) => {
    setPreferences((previous) => ({
      ...previous,
      [key]: {
        ...previous[key],
        ...changes,
      },
    }));
  };

  const reset = () => {
    setPreferences(getDefaults(columns));
    localStorage.removeItem(`table-columns-${tableId}`);
  };

  const visibleWidth = columns.reduce(
    (total, column) =>
      total + (preferences[column.key]?.visible ? preferences[column.key].width : 0),
    0
  );

  const cssRules = columns.map((column, index) => {
    const position = index + 1;
    const selector =
      `table[data-column-table="${tableId}"] th:nth-child(${position}), ` +
      `table[data-column-table="${tableId}"] td:nth-child(${position})`;
    const preference = preferences[column.key];

    if (!preference?.visible) {
      return `
        ${selector} {
          display: none !important;
          width: 0 !important;
          min-width: 0 !important;
          max-width: 0 !important;
          padding-left: 0 !important;
          padding-right: 0 !important;
        }
      `;
    }

    return `
      ${selector} {
        width: ${preference.width}px;
        min-width: ${preference.width}px;
        max-width: ${preference.width}px;
      }
    `;
  }).join('\n');

  return (
    <>
      <style>
        {`
          table[data-column-table="${tableId}"] {
            table-layout: fixed;
            width: 100%;
            min-width: max(100%, ${visibleWidth}px);
          }
          ${cssRules}
        `}
      </style>

      <div className="flex justify-end p-3 pb-2">
        <details className="relative">
          <summary className="list-none cursor-pointer inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 shadow-sm hover:bg-slate-50 hover:border-blue-300 transition">
            <SlidersHorizontal size={16} />
            Tùy chỉnh cột
          </summary>

          <div className="absolute right-0 top-full z-40 mt-2 w-80 max-h-[480px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-slate-800">Tùy chỉnh bảng</h3>
                <p className="text-xs text-slate-400 mt-1">Ẩn/hiện và thay đổi kích thước cột</p>
              </div>
              <button
                type="button"
                onClick={reset}
                className="text-xs text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
              >
                <RotateCcw size={13} />
                Mặc định
              </button>
            </div>

            <div className="space-y-4">
              {columns.map((column) => {
                const preference = preferences[column.key];
                return (
                  <div key={column.key} className="border-b border-slate-100 pb-3 last:border-0">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={preference?.visible ?? true}
                          disabled={column.hideable === false}
                          onChange={(event) =>
                            updateColumn(column.key, { visible: event.target.checked })
                          }
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        {column.label}
                      </label>
                      <span className="text-xs text-slate-400 tabular-nums">
                        {preference?.width ?? column.width}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={MIN_WIDTH}
                      max={MAX_WIDTH}
                      step={10}
                      value={preference?.width ?? column.width}
                      onChange={(event) =>
                        updateColumn(column.key, { width: Number(event.target.value) })
                      }
                      className="w-full mt-2 accent-blue-600"
                      aria-label={`Chiều rộng cột ${column.label}`}
                    />
                  </div>
                );
              })}
            </div>

            <p className="text-xs text-slate-400 mt-3">
              Cấu hình được lưu riêng cho từng bảng trên trình duyệt này.
            </p>
          </div>
        </details>
      </div>
    </>
  );
}
