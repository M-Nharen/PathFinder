import { downloadFile, http } from './client';
import type { Settings } from './types';

export const settingsApi = {
  get: () => http.get<Settings>('/settings'),
  update: (body: Partial<Settings>) => http.put<Settings>('/settings', body),
  /**
   * Backup/restore/demo-reset are not in SPEC §5; see DECISIONS.md.
   * Backend exposes them under /settings/* .
   */
  downloadBackup: () => downloadFile('/settings/backup', `pathfinder-backup-${new Date().toISOString().slice(0, 10)}.db`),
  restoreBackup: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return http.post<{ ok: boolean }>('/settings/restore', fd);
  },
  resetDemo: () => http.post<{ ok: boolean }>('/settings/reset-demo'),
};
