import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { useMemo, useState, type HTMLAttributes, type ReactNode, type TdHTMLAttributes, type ThHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { EmptyState } from './EmptyState';
import { SkeletonTable } from './Skeleton';

export const Table = ({ className, ...p }: HTMLAttributes<HTMLTableElement>) => (
  <div className="w-full overflow-x-auto">
    <table className={cn('w-full border-separate border-spacing-0 text-sm', className)} {...p} />
  </div>
);
export const THead = ({ className, ...p }: HTMLAttributes<HTMLTableSectionElement>) => <thead className={cn('sticky top-0 z-[1] bg-surface', className)} {...p} />;
export const TBody = (p: HTMLAttributes<HTMLTableSectionElement>) => <tbody {...p} />;
export const Tr = ({ className, interactive, selected, ...p }: HTMLAttributes<HTMLTableRowElement> & { interactive?: boolean; selected?: boolean }) => (
  <tr className={cn('group', interactive && 'cursor-pointer hover:bg-surface-2/50', selected && 'bg-accent/[0.06]', className)} {...p} />
);
export const Th = ({ className, ...p }: ThHTMLAttributes<HTMLTableCellElement>) => (
  <th className={cn('h-9 border-b border-border/70 px-3 text-left text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted first:pl-4 last:pr-4', className)} {...p} />
);
export const Td = ({ className, ...p }: TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn('h-[var(--row-h)] border-b border-border/40 px-3 align-middle first:pl-4 last:pr-4 group-last:border-b-0', className)} {...p} />
);

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Value used for sorting; omit to make the column unsortable. */
  sort?: (row: T) => string | number | null | undefined;
  className?: string;
  headerClassName?: string;
  align?: 'left' | 'right' | 'center';
  width?: string | number;
}

export interface DataTableProps<T> {
  rows: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  className?: string;
  dense?: boolean;
}

/** Sortable data table with skeleton + empty state. */
export function DataTable<T>({ rows, columns, rowKey, loading, onRowClick, empty, initialSort, className }: DataTableProps<T>) {
  const [sort, setSort] = useState(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!rows || !sort) return rows ?? [];
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const get = col.sort;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const r = va < vb ? -1 : va > vb ? 1 : 0;
      return sort.dir === 'asc' ? r : -r;
    });
  }, [rows, sort, columns]);

  if (loading) return <SkeletonTable cols={Math.min(columns.length, 6)} />;
  const align = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : '');

  return (
    <div className={cn('pf-card overflow-hidden', className)}>
      <Table>
        <THead>
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <Th key={c.key} className={cn(align(c.align), c.headerClassName)} style={{ width: c.width }} aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                  {c.sort ? (
                    <button
                      type="button"
                      className={cn('inline-flex items-center gap-1 uppercase hover:text-text', active && 'text-text')}
                      onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'asc' }))}
                    >
                      {c.header}
                      {active ? sort!.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
                    </button>
                  ) : (
                    c.header
                  )}
                </Th>
              );
            })}
          </tr>
        </THead>
        <TBody>
          {sorted.map((r) => (
            <Tr
              key={rowKey(r)}
              interactive={!!onRowClick}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(r); } : undefined}
            >
              {columns.map((c) => (
                <Td key={c.key} className={cn(align(c.align), c.className)}>
                  {c.cell(r)}
                </Td>
              ))}
            </Tr>
          ))}
        </TBody>
      </Table>
      {sorted.length === 0 && (empty ?? <EmptyState compact title="Nothing here yet" illustration="inbox" />)}
    </div>
  );
}
