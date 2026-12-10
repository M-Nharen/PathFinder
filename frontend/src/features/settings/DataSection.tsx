import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup, Download, RotateCcw, Upload } from 'lucide-react';
import { useRef } from 'react';
import { settingsApi } from '@/api';
import { Button, Card, CardHeader, confirm, toast } from '@/components/ui';
import { useIsAdmin } from '@/lib/auth';
import { SettingRow } from './SettingRow';

export function DataSection() {
  const isAdmin = useIsAdmin();
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);

  const download = useMutation({
    mutationFn: settingsApi.downloadBackup,
    onSuccess: () => toast.success('Backup downloaded'),
    onError: (e) => toast.fromError(e),
  });
  const restore = useMutation({
    mutationFn: (f: File) => settingsApi.restoreBackup(f),
    onSuccess: () => { qc.invalidateQueries(); toast.success('Backup restored', { description: 'All data was replaced from the backup file.' }); },
    onError: (e) => toast.fromError(e),
  });
  const reset = useMutation({
    mutationFn: settingsApi.resetDemo,
    onSuccess: () => { qc.invalidateQueries(); toast.success('Demo data restored'); },
    onError: (e) => toast.fromError(e),
  });

  return (
    <Card>
      <CardHeader title="Backup & data" subtitle="Everything lives in a single SQLite file (data/pathfinder.db)." icon={<DatabaseBackup className="h-4 w-4" />} />
      <SettingRow title="Download backup" description="A copy of the full database. Keep it somewhere safe.">
        <Button leftIcon={<Download className="h-4 w-4" />} loading={download.isPending} onClick={() => download.mutate()} disabled={!isAdmin}>Download .db</Button>
      </SettingRow>
      <SettingRow title="Restore from backup" description="Replaces ALL current data with the uploaded file.">
        <input ref={file} type="file" accept=".db,.sqlite,.sqlite3,application/octet-stream" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          if (await confirm({ title: 'Restore this backup?', description: `All current data will be replaced with “${f.name}”. This cannot be undone.`, confirmLabel: 'Restore', danger: true })) restore.mutate(f);
        }} />
        <Button leftIcon={<Upload className="h-4 w-4" />} loading={restore.isPending} disabled={!isAdmin} onClick={() => file.current?.click()}>Upload backup…</Button>
      </SettingRow>
      <SettingRow title="Reset demo data" description="Wipes everything and reloads the sample projects, people and calendars.">
        <Button variant="danger" leftIcon={<RotateCcw className="h-4 w-4" />} loading={reset.isPending} disabled={!isAdmin} onClick={async () => {
          if (await confirm({ title: 'Reset to demo data?', description: 'All projects, people, leave and progress will be replaced by the demo dataset.', confirmLabel: 'Reset everything', danger: true })) reset.mutate();
        }}>Reset demo data</Button>
      </SettingRow>
      {!isAdmin && <p className="mt-4 text-xs text-muted">Unlock admin mode to back up or change data.</p>}
    </Card>
  );
}
