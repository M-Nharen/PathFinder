import { expect, test, type Page } from '@playwright/test';
import { ADMIN_PASSWORD } from '../playwright.config';

/** Every top-level screen (and each tab) of the app. Ids 1 exist in the demo seed. */
const ROUTES = [
  '/', '/projects', '/projects/1', '/projects/1/timeline', '/projects/1/board', '/projects/1/report', '/projects/1?task=3',
  '/people', '/people/1', '/people/1/timeline', '/people/1/workload', '/people/1/leave', '/people/1/loans',
  '/weekly', '/calendars', '/leave', '/loans', '/reports', '/reports/1', '/reports/workload', '/settings',
];

/** Collect console errors, uncaught exceptions and failed API calls for the whole page lifetime. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url()}`); });
  return problems;
}

async function visitAll(page: Page, problems: string[]) {
  for (const route of ROUTES) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main'), `main content on ${route}`).toBeVisible();
    await expect(page.getByText(/couldn.t load|something went wrong|page not found/i), `error state on ${route}`).toHaveCount(0);
    expect(problems, `problems on ${route}`).toEqual([]);
  }
}

test('every screen renders for a view-only user', async ({ page }) => {
  const problems = watch(page);
  await visitAll(page, problems);
  // view-only: no create buttons
  await page.goto('/projects');
  await expect(page.getByRole('button', { name: /new project/i })).toHaveCount(0);
});

test('every screen renders for the admin', async ({ page }) => {
  const problems = watch(page);
  const r = await page.request.post('/api/auth/login', { data: { password: ADMIN_PASSWORD, remember: true } });
  expect(r.ok()).toBeTruthy();
  await visitAll(page, problems);
  await page.goto('/projects');
  await expect(page.getByRole('button', { name: /new project/i }).first()).toBeVisible();
});

test('themes switch on every screen without errors', async ({ page }) => {
  const problems = watch(page);
  for (const route of ['/', '/projects/1/timeline', '/reports/1', '/reports/workload', '/calendars']) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    for (const theme of ['Daylight', 'Forest', 'Dusk', 'High contrast', 'Midnight']) {
      await page.getByRole('button', { name: 'Change theme' }).click();
      await page.getByRole('menuitemradio', { name: new RegExp(theme) }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'midnight');
  }
  expect(problems).toEqual([]);
});

test('admin can create a project with a task', async ({ page }) => {
  const problems = watch(page);
  await page.request.post('/api/auth/login', { data: { password: ADMIN_PASSWORD, remember: true } });
  await page.goto('/projects');
  await page.getByRole('button', { name: /new project/i }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Name/).fill('Smoke Test Project');
  await dialog.getByLabel(/^Code/).fill('SMK');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/projects\/\d+/);
  await page.getByLabel('New task name').fill('First task');
  await page.getByLabel('New task name').press('Enter');
  await expect(page.getByText('First task').first()).toBeVisible();
  expect(problems).toEqual([]);
});
