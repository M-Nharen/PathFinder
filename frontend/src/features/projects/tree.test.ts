import { describe, expect, it } from 'vitest';
import type { TaskRow } from '@/api/types';
import { computeMove, descendantIds, orderTree, visibleRows, wbsMap } from './tree';

const row = (id: number, parent_id: number | null, sort_order: number, depth = 0, has_children = false): TaskRow =>
  ({ id, parent_id, sort_order, depth, has_children, name: `T${id}` } as unknown as TaskRow);

// 1 ─┬ 2
//    └ 3 ── 4
// 5
const rows = [row(5, null, 1), row(4, 3, 0, 2), row(3, 1, 1, 1, true), row(1, null, 0, 0, true), row(2, 1, 0, 1)];

describe('tree utils', () => {
  it('orders depth-first by sort_order', () => {
    expect(orderTree(rows).map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
  });
  it('hides collapsed subtrees', () => {
    expect(visibleRows(orderTree(rows), new Set([1])).map((r) => r.id)).toEqual([1, 5]);
    expect(visibleRows(orderTree(rows), new Set([3])).map((r) => r.id)).toEqual([1, 2, 3, 5]);
  });
  it('finds descendants', () => {
    expect([...descendantIds(rows, 1)].sort()).toEqual([2, 3, 4]);
  });
  it('computes WBS numbers', () => {
    const w = wbsMap(orderTree(rows));
    expect([w.get(1), w.get(2), w.get(3), w.get(4), w.get(5)]).toEqual(['1', '1.1', '1.2', '1.2.1', '2']);
  });
  it('computes move payloads and rejects drops into own subtree', () => {
    const o = orderTree(rows);
    const by = new Map(o.map((r) => [r.id, r]));
    expect(computeMove(o, 5, by.get(2)!, 'before')).toEqual({ parent_id: 1, sort_order: 0 });
    expect(computeMove(o, 5, by.get(3)!, 'after')).toEqual({ parent_id: 1, sort_order: 2 });
    expect(computeMove(o, 5, by.get(3)!, 'inside')).toEqual({ parent_id: 3, sort_order: 1 });
    expect(computeMove(o, 2, by.get(3)!, 'after')).toEqual({ parent_id: 1, sort_order: 1 });
    expect(computeMove(o, 1, by.get(4)!, 'inside')).toBeNull();
    expect(computeMove(o, 3, by.get(3)!, 'before')).toBeNull();
  });
});
