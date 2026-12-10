import type { ID, TaskRow } from '@/api/types';

/** Children lists keyed by parent id (`null` = roots), each sorted by sort_order. */
export function childrenMap(rows: TaskRow[]): Map<ID | null, TaskRow[]> {
  const m = new Map<ID | null, TaskRow[]>();
  for (const r of rows) {
    const k = r.parent_id ?? null;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(r);
  }
  for (const list of m.values()) list.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  return m;
}

/** Depth-first ordering of the tree (the API already returns this, but be robust). */
export function orderTree(rows: TaskRow[]): TaskRow[] {
  const m = childrenMap(rows);
  const out: TaskRow[] = [];
  const walk = (pid: ID | null, depth: number) => {
    for (const r of m.get(pid) ?? []) {
      out.push(r.depth === depth ? r : { ...r, depth });
      walk(r.id, depth + 1);
    }
  };
  walk(null, 0);
  // orphans (parent missing) — append so nothing disappears
  if (out.length < rows.length) {
    const seen = new Set(out.map((r) => r.id));
    for (const r of rows) if (!seen.has(r.id)) out.push(r);
  }
  return out;
}

/** Rows visible given a set of collapsed parent ids. */
export function visibleRows(ordered: TaskRow[], collapsed: Set<ID>): TaskRow[] {
  const out: TaskRow[] = [];
  let hideBelow: number | null = null;
  for (const r of ordered) {
    if (hideBelow !== null) {
      if (r.depth > hideBelow) continue;
      hideBelow = null;
    }
    out.push(r);
    if (collapsed.has(r.id) && r.has_children) hideBelow = r.depth;
  }
  return out;
}

/** All descendant ids of a task. */
export function descendantIds(rows: TaskRow[], id: ID): Set<ID> {
  const m = childrenMap(rows);
  const out = new Set<ID>();
  const walk = (pid: ID) => {
    for (const c of m.get(pid) ?? []) {
      out.add(c.id);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

/** Ancestors from root → direct parent. */
export function ancestors(byId: Map<ID, TaskRow>, row: TaskRow): TaskRow[] {
  const out: TaskRow[] = [];
  let cur = row.parent_id != null ? byId.get(row.parent_id) : undefined;
  while (cur) {
    out.unshift(cur);
    cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined;
  }
  return out;
}

/** WBS label ("2.3.1"): the backend sends `wbs`; compute it if missing. */
export function wbsMap(ordered: TaskRow[]): Map<ID, string> {
  const out = new Map<ID, string>();
  const counters: number[] = [];
  for (const r of ordered) {
    const given = (r as TaskRow & { wbs?: string }).wbs;
    counters.length = r.depth + 1;
    counters[r.depth] = (counters[r.depth] ?? 0) + 1;
    out.set(r.id, given ?? counters.join('.'));
  }
  return out;
}

export type DropPosition = 'before' | 'after' | 'inside';

/**
 * Compute the `/tasks/{id}/move` payload for dropping `dragId` relative to `target`.
 * Returns null for an invalid drop (onto itself / its own subtree).
 */
export function computeMove(rows: TaskRow[], dragId: ID, target: TaskRow, pos: DropPosition): { parent_id: ID | null; sort_order: number } | null {
  if (dragId === target.id) return null;
  if (descendantIds(rows, dragId).has(target.id)) return null;
  if (pos === 'inside') {
    const kids = childrenMap(rows).get(target.id)?.filter((k) => k.id !== dragId) ?? [];
    return { parent_id: target.id, sort_order: kids.length };
  }
  const parent = target.parent_id ?? null;
  const siblings = (childrenMap(rows).get(parent) ?? []).filter((k) => k.id !== dragId);
  const idx = siblings.findIndex((s) => s.id === target.id);
  return { parent_id: parent, sort_order: pos === 'before' ? idx : idx + 1 };
}
