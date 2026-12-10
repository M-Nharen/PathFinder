import { beforeAll, describe, expect, it } from 'vitest';

// minimal localStorage for node
beforeAll(() => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

const call = async (method: any, path: string, body?: unknown, q = '') => {
  const { handleMockRequest } = await import('./index');
  const res = await handleMockRequest(method, path, new URLSearchParams(q), body);
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : undefined };
};

describe('mock api', () => {
  it('seeds projects with scheduled tasks', async () => {
    const { data: projects } = await call('GET', '/projects');
    expect(projects).toHaveLength(2);
    const { data: tasks } = await call('GET', `/projects/${projects[0].id}/tasks`);
    expect(tasks.length).toBeGreaterThan(15);
    expect(tasks.every((t: any) => t.computed_start && t.computed_end)).toBe(true);
    expect(tasks.some((t: any) => t.depth === 2)).toBe(true);
    expect(tasks.some((t: any) => t.conflict)).toBe(true);
  });

  it('rejects writes without admin and accepts after login', async () => {
    const { data: projects } = await call('GET', '/projects');
    expect((await call('PATCH', `/projects/${projects[0].id}`, { name: 'X' })).status).toBe(401);
    expect((await call('POST', '/auth/login', { password: 'nope', remember: false })).status).toBe(401);
    expect((await call('POST', '/auth/login', { password: 'admin', remember: false })).status).toBe(200);
    expect((await call('GET', '/auth/me')).data.is_admin).toBe(true);
  });

  it('rejects dependency cycles with 409', async () => {
    const { data: projects } = await call('GET', '/projects');
    const { data: g } = await call('GET', `/projects/${projects[0].id}/gantt`);
    const dep = g.dependencies[0];
    const r = await call('POST', '/dependencies', { predecessor_id: dep.successor_id, successor_id: dep.predecessor_id, type: 'FS' });
    expect(r.status).toBe(409);
    expect(r.data.code).toBe('dependency_cycle');
  });

  it('applies delta progress on previous cumulative', async () => {
    const { data: wk } = await call('GET', '/progress/week', undefined, '');
    const row = wk.rows.find((r: any) => r.current_percent < 90);
    expect(row).toBeTruthy();
    const base = row.last_log?.percent_complete ?? 0;
    const { data } = await call('PUT', '/progress', [{ task_id: row.task_id, week_start: wk.week_start, delta: 10 }]);
    expect(data.saved[0].percent_complete).toBe(Math.min(100, base + 10));
  });

  it('returns reports, workload and balances', async () => {
    const { data: projects } = await call('GET', '/projects');
    const { data: rep } = await call('GET', `/reports/project/${projects[0].id}`);
    expect(rep.burnup.length).toBeGreaterThan(4);
    const { data: wl } = await call('GET', '/workload');
    expect(wl.people).toHaveLength(8);
    const { data: bal } = await call('GET', '/leave/balances', undefined, `year=${new Date().getFullYear()}`);
    expect(bal.length).toBe(32);
  });
});
