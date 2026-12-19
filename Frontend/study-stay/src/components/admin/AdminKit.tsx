import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Meta } from '../../types';
import type { Page } from '../../services/endpoints';
import { EmptyState, ErrorState, Pagination, Skeleton } from '../ui';
import { errorMessage } from '../../lib/errors';
import { cx } from '../../lib/cx';

export const usePaged = <T,>(fetcher: (page: number) => Promise<Page<T>>, deps: unknown[]) => {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<T[] | null>(null);
  const [meta, setMeta] = useState<Meta | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;
  const depKey = JSON.stringify(deps);
  const firstRun = useRef(true);

  useEffect(() => { if (firstRun.current) { firstRun.current = false; return; } setPage(1); }, [depKey]);
  useEffect(() => {
    let active = true;
    setItems(null); setError(null);
    fetchRef.current(page)
      .then((result) => { if (active) { setItems(result.items); setMeta(result.meta); } })
      .catch((err) => { if (active) { setError(errorMessage(err)); setItems([]); } });
    return () => { active = false; };
  }, [page, depKey, tick]);
  const reload = useCallback(() => setTick((value) => value + 1), []);
  return { items, meta, page, setPage, error, reload };
};

export interface Column<T> { header: string; cell: (row: T) => ReactNode; className?: string }

export function DataTable<T extends { id: number | string }>({ rows, columns, meta, page, onPage, error, onRetry, emptyTitle, emptyText }: {
  rows: T[] | null; columns: Array<Column<T>>; meta?: Meta; page: number; onPage: (page: number) => void; error?: string | null; onRetry?: () => void; emptyTitle: string; emptyText?: string;
}) {
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (rows === null) return <div className="space-y-2.5">{[1, 2, 3, 4, 5].map((n) => <Skeleton key={n} className="h-14" />)}</div>;
  if (rows.length === 0) return <EmptyState title={emptyTitle} text={emptyText} />;
  return (
    <>
      <div className="overflow-x-auto rounded-2xl border border-ink-200/70 bg-white shadow-card">
        <table className="w-full min-w-[720px] text-start text-[14px]">
          <thead className="bg-ink-50 text-xs font-bold text-ink-500"><tr>{columns.map((column) => <th key={column.header} className={cx('whitespace-nowrap px-4 py-3 text-start', column.className)}>{column.header}</th>)}</tr></thead>
          <tbody className="divide-y divide-ink-100">{rows.map((row) => (<tr key={row.id} className="align-top transition hover:bg-ink-50/60">{columns.map((column) => <td key={column.header} className={cx('px-4 py-3.5', column.className)}>{column.cell(row)}</td>)}</tr>))}</tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-ink-400">إجمالي النتائج: {(meta?.total ?? rows.length).toLocaleString('ar-EG')}</p>
      <Pagination page={meta?.page ?? page} totalPages={meta?.totalPages ?? 1} onChange={onPage} />
    </>
  );
}
