import { useMemo, useState, type ReactNode } from 'react';

export interface Column<T> {
  key: string;
  label: string;
  /** Sort value; null sorts last. Omit to make the column unsortable. */
  value?: (row: T) => number | null;
  render: (row: T) => ReactNode;
  title?: string;
}

interface StatTableProps<T> {
  rows: T[];
  rowKey: (row: T) => string;
  /** First column: identity (rank, team, player). Stays pinned while the numbers scroll. */
  lead: { label: string; render: (row: T, index: number) => ReactNode };
  columns: Column<T>[];
  defaultSort?: string;
  /** Lower is better for this column (economy, average conceded). */
  ascending?: string[];
  onRowClick?: (row: T) => void;
  highlight?: (row: T) => boolean;
  empty?: string;
  caption: string;
}

/** Ruled, sortable stat table. Numbers are right-aligned and tabular; the sorted column is emphasised. */
export function StatTable<T>({ rows, rowKey, lead, columns, defaultSort, ascending = [], onRowClick, highlight, empty, caption }: StatTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(
    defaultSort ? { key: defaultSort, dir: ascending.includes(defaultSort) ? 1 : -1 } : null
  );

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!sort || !col?.value) return rows;
    const value = col.value;
    return [...rows].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return (av - bv) * sort.dir;
    });
  }, [rows, columns, sort]);

  if (rows.length === 0) return <p className="py-8 text-sm text-[var(--kb-muted)]">{empty ?? 'Nothing to show yet.'}</p>;

  return (
    <div className="kb-no-scrollbar -mx-3.5 overflow-x-auto px-3.5 sm:mx-0 sm:px-0">
      <table className="kb-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{lead.label}</th>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <th key={c.key} scope="col" title={c.title} aria-sort={active ? (sort!.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  {c.value ? (
                    <button
                      type="button"
                      className={`uppercase tracking-[0.04em] ${active ? 'text-[var(--kb-text)]' : ''}`}
                      onClick={() => setSort({ key: c.key, dir: active ? (sort!.dir === 1 ? -1 : 1) : ascending.includes(c.key) ? 1 : -1 })}
                    >
                      {c.label}
                      {active ? (sort!.dir === 1 ? ' ↑' : ' ↓') : ''}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr
              key={rowKey(row)}
              data-link={onRowClick ? 'true' : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={highlight?.(row) ? 'bg-[var(--kb-surface-tint)]' : ''}
            >
              <td>{lead.render(row, i)}</td>
              {columns.map((c) => (
                <td key={c.key} className={sort?.key === c.key ? 'kb-sorted' : ''}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
