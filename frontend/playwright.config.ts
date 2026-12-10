import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Smoke test against the real app: starts `python run.py --seed` on a throw-away database
 * (port 5055) and opens every screen as a viewer and as admin.
 *
 *   npx playwright install chromium   # once
 *   npm run test:e2e
 */
const PORT = Number(process.env.PF_E2E_PORT ?? 5055);
export const ADMIN_PASSWORD = 'smoke-test-pw';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'off',
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `${process.env.PYTHON ?? 'python'} run.py --seed --no-browser --port ${PORT}`,
    cwd: '..',
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PATHFINDER_ADMIN_PASSWORD: ADMIN_PASSWORD,
      PATHFINDER_DATA_DIR: join(tmpdir(), `pathfinder-e2e-${PORT}`),
    },
  },
});
