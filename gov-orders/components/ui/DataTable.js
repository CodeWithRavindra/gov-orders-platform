'use client';
import { useMemo, useState } from 'react';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, SortIcon } from './Icons';

export function DataTable({
  columns,
  data,
  rowKey = (row) => row.id,
  defaultSort = { key: 'createdAt', dir: 'desc' },
  initialPageSize = 10,
  emptyState = null,
  onRowClick,
}) {
  const [sort, setSort] = useState(defaultSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key);
    if (!col || !col.sortValue) return data;
    const copy = [...data];
    copy.sort((a, b) => {
      const va = col.sortValue(a);
      const vb = col.sortValue(b);
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
      else cmp = String(va ?? '').localeCompare(String(vb ?? ''));
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [data, columns, sort]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paged = sorted.slice(startIdx, startIdx + pageSize);

  const toggleSort = (col) => {
    if (!col.sortValue) return;
    setPage(1);
    setSort((prev) =>
      prev.key === col.key
        ? { key: col.key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key: col.key, dir: 'asc' }
    );
  };

  if (!data.length && emptyState) return emptyState;

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((col) => {
                const isSorted = sort.key === col.key;
                return (
                  <th key={col.key} style={col.thStyle}>
                    {col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          font: 'inherit',
                          color: isSorted ? 'var(--navy)' : 'inherit',
                          textTransform: 'inherit',
                          letterSpacing: 'inherit',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                          cursor: 'pointer',
                        }}
                      >
                        {col.header}
                        {isSorted ? (
                          sort.dir === 'asc' ? <ChevronUpIcon size={13} /> : <ChevronDownIcon size={13} />
                        ) : (
                          <SortIcon size={13} style={{ opacity: 0.45 }} />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {paged.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                style={onRowClick ? { cursor: 'pointer' } : undefined}
              >
                {columns.map((col) => (
                  <td key={col.key} style={col.tdStyle}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div
        className="row"
        style={{
          justifyContent: 'space-between',
          padding: '0.75rem 1rem',
          borderTop: '1px solid var(--line)',
          background: 'var(--surface-muted)',
        }}
      >
        <div className="mut num" style={{ fontSize: '0.82rem' }}>
          Showing <strong>{sorted.length ? startIdx + 1 : 0}</strong>–<strong>{Math.min(startIdx + pageSize, sorted.length)}</strong> of{' '}
          <strong>{sorted.length}</strong> orders
        </div>

        <div className="row" style={{ gap: '0.5rem' }}>
          <label htmlFor="dt-page-size" className="mut" style={{ margin: 0, fontSize: '0.8rem', fontWeight: 500 }}>
            Rows
          </label>
          <select
            id="dt-page-size"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            style={{ width: 'auto', padding: '0.28rem 0.5rem', fontSize: '0.82rem' }}
          >
            {[5, 10, 25, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn sm"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label="Previous page"
          >
            <ChevronLeftIcon size={14} /> Prev
          </button>
          <span className="mut num" style={{ fontSize: '0.82rem', padding: '0 0.25rem' }}>
            Page {safePage} / {totalPages}
          </span>
          <button
            type="button"
            className="btn sm"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label="Next page"
          >
            Next <ChevronRightIcon size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
