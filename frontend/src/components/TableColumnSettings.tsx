import { useEffect, useMemo, useState } from 'react';
import { GripVertical, RotateCcw, SlidersHorizontal } from 'lucide-react';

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

const MIN_WIDTH = 10;
const MAX_WIDTH = 700;

function getDefaults(columns: TableColumn[]) {
  return Object.fromEntries(
    columns.map((column) => [
      column.key,
      { visible: true, width: column.width },
    ])
  ) as Record<string, ColumnPreference>;
}

function getDefaultOrder(columns: TableColumn[]) {
  return columns.map((column) => column.key);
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

function loadOrder(tableId: string, columns: TableColumn[]) {
  const defaults = getDefaultOrder(columns);
  try {
    if (typeof window === 'undefined') return defaults;
    const saved = localStorage.getItem(`table-column-order-${tableId}`);
    if (!saved) return defaults;
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return defaults;

    const valid = parsed.filter(
      (key): key is string =>
        typeof key === 'string' && defaults.includes(key)
    );
    return [...valid, ...defaults.filter((key) => !valid.includes(key))];
  } catch {
    return defaults;
  }
}

export function TableColumnSettings({ tableId, columns }: Props) {
  const [preferences, setPreferences] = useState(() =>
    loadPreferences(tableId, columns)
  );
  const [columnOrder, setColumnOrder] = useState(() =>
    loadOrder(tableId, columns)
  );
  const [draggedKey, setDraggedKey] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(
      `table-columns-${tableId}`,
      JSON.stringify(preferences)
    );
  }, [tableId, preferences]);

  useEffect(() => {
    localStorage.setItem(
      `table-column-order-${tableId}`,
      JSON.stringify(columnOrder)
    );
  }, [tableId, columnOrder]);

  const orderedColumns = useMemo(() => {
    const byKey = new Map<string, TableColumn>();
    columns.forEach((column) => byKey.set(column.key, column));
    return columnOrder
      .map((key) => byKey.get(key))
      .filter((column): column is TableColumn => Boolean(column));
  }, [columns, columnOrder]);

  const updateColumn = (key: string, changes: Partial<ColumnPreference>) => {
    setPreferences((previous) => ({
      ...previous,
      [key]: {
        ...previous[key],
        ...changes,
      },
    }));
  };

  const moveColumn = (targetKey: string) => {
    if (!draggedKey || draggedKey === targetKey) return;
    setColumnOrder((previous) => {
      const next = [...previous];
      const from = next.indexOf(draggedKey);
      const to = next.indexOf(targetKey);
      if (from < 0 || to < 0) return previous;
      next.splice(from, 1);
      next.splice(to, 0, draggedKey);
      return next;
    });
    setDraggedKey(null);
  };

  const reset = () => {
    setPreferences(getDefaults(columns));
    setColumnOrder(getDefaultOrder(columns));
    localStorage.removeItem(`table-columns-${tableId}`);
    localStorage.removeItem(`table-column-order-${tableId}`);
  };

  const visibleWidth = columns.reduce(
    (total, column) =>
      total + (preferences[column.key]?.visible ? preferences[column.key].width : 0),
    0
  );

  const orderByKey = Object.fromEntries(
    columnOrder.map((key, index) => [key, index + 1])
  ) as Record<string, number>;

  const actionCellRules = columns
    .map((column, index) => {
      if (!['action', 'actions'].includes(column.key.toLowerCase())) return '';

      const position = index + 1;

      return `
        table[data-column-table="${tableId}"] td:not([colspan]):nth-child(${position}) {
          display: flex !important;
          flex-wrap: wrap !important;
          align-items: center;
          justify-content: flex-start;
          align-content: center;
          gap: 6px;
          white-space: normal !important;
          height: auto;
          min-height: 52px;
          overflow-wrap: anywhere;
        }

        /* Nút thao tác nằm trực tiếp trong td */
        table[data-column-table="${tableId}"] td:not([colspan]):nth-child(${position}) > button,
        table[data-column-table="${tableId}"] td:not([colspan]):nth-child(${position}) > a {
          display: inline-flex !important;
          flex: 0 0 auto !important;
          width: auto !important;
          max-width: 100%;
          margin: 0 !important;
          white-space: nowrap !important;
        }

        /* Nhóm nút thao tác nằm trong div hoặc phần tử bao ngoài */
        table[data-column-table="${tableId}"] td:not([colspan]):nth-child(${position}) > *:not(button):not(a) {
          display: flex !important;
          flex: 1 1 100%;
          flex-direction: row;
          flex-wrap: wrap !important;
          align-items: center;
          justify-content: flex-start !important;
          gap: 6px;
          width: 100%;
          min-width: 0;
          margin: 0 !important;
        }

        /* Giữ kích thước nút, không cho nút bị ép méo */
        table[data-column-table="${tableId}"] td:not([colspan]):nth-child(${position}) > * > * {
          flex: 0 0 auto !important;
          width: auto !important;
          min-width: 0;
          max-width: 100%;
          white-space: nowrap !important;
        }

        table[data-column-table="${tableId}"] th:nth-child(${position}) {
          white-space: normal;
        }
      `;
    })
    .join('\n');

  const cssRules = columns.map((column, index) => {
    const position = index + 1;
    const selector =
      `table[data-column-table="${tableId}"] th:nth-child(${position}), ` +
      `table[data-column-table="${tableId}"] td:not([colspan]):nth-child(${position})`;
    const preference = preferences[column.key];
    const order = orderByKey[column.key] ?? position;

    if (!preference?.visible) {
      return `
        ${selector} {
          display: none !important;
          width: 0 !important;
          min-width: 0 !important;
          max-width: 0 !important;
          flex: 0 0 0 !important;
          padding-left: 0 !important;
          padding-right: 0 !important;
        }
      `;
    }

    return `
      ${selector} {
        order: ${order};
        width: ${preference.width}px;
        min-width: ${preference.width}px;
        max-width: ${preference.width}px;
        flex: 0 0 ${preference.width}px;
        box-sizing: border-box;
      }
    `;
  }).join('\n');

  return (
    <>
      <style>
        {`
          table[data-column-table="${tableId}"] {
            display: block;
            table-layout: auto;
            width: max-content;
            min-width: max(100%, ${visibleWidth}px);
          }
          table[data-column-table="${tableId}"] thead,
          table[data-column-table="${tableId}"] tbody {
            display: block;
          }
          table[data-column-table="${tableId}"] tr {
            display: flex;
            width: max-content;
            min-width: 100%;
          }
          table[data-column-table="${tableId}"] th,
          table[data-column-table="${tableId}"] td {
            display: block;
            flex-shrink: 0;
          }
          table[data-column-table="${tableId}"] td[colspan] {
            order: 0 !important;
            flex: 1 0 100% !important;
            width: 100% !important;
            max-width: none !important;
          }
          ${cssRules}
          ${actionCellRules}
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
                <p className="text-xs text-slate-400 mt-1">Kéo để đổi vị trí, ẩn/hiện và chỉnh độ rộng cột</p>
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

            <div className="space-y-3">
              {orderedColumns.map((column) => {
                const preference = preferences[column.key];
                return (
                  <div
                    key={column.key}
                    draggable
                    onDragStart={() => setDraggedKey(column.key)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => moveColumn(column.key)}
                    onDragEnd={() => setDraggedKey(null)}
                    className={`border-b border-slate-100 pb-3 last:border-0 rounded ${draggedKey === column.key ? 'opacity-40' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                        <GripVertical size={16} className="cursor-grab text-slate-400" />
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
              Thứ tự, độ rộng (tối thiểu 10px) và trạng thái cột được lưu riêng cho từng bảng trên trình duyệt này.
            </p>
          </div>
        </details>
      </div>
    </>
  );
}
