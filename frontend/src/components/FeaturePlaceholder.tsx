import { Construction } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';
import { Page, PageHeader } from './PageHeader';

/** Stub page used until a workstream implements its feature (SPEC §7). */
export function FeaturePlaceholder({ title, description, owner }: { title: string; description?: string; owner?: string }) {
  return (
    <Page>
      <PageHeader title={title} description={description} />
      <Card>
        <EmptyState
          illustration="route"
          title={`${title} is on the roadmap`}
          description={
            <>
              This screen is a stub so routing, breadcrumbs and the command palette work end-to-end.
              {owner && <span className="mt-2 flex items-center justify-center gap-1.5 text-xs"><Construction className="h-3.5 w-3.5" /> Owned by workstream {owner}</span>}
            </>
          }
        />
      </Card>
    </Page>
  );
}
