import { AlertTriangle, RotateCcw } from 'lucide-react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import { Page } from './PageHeader';

export function ErrorState({ error, onRetry, title = 'Something went wrong' }: { error?: unknown; onRetry?: () => void; title?: string }) {
  const msg = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center" role="alert">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-danger/10 text-danger">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h3 className="text-[0.9375rem] font-semibold">{title}</h3>
      {msg && <p className="mt-1.5 max-w-md text-sm text-muted">{msg}</p>}
      {onRetry && (
        <Button className="mt-5" size="sm" leftIcon={<RotateCcw className="h-3.5 w-3.5" />} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function RouteErrorBoundary() {
  const err = useRouteError();
  const notFound = isRouteErrorResponse(err) && err.status === 404;
  return (
    <Page>
      <Card>
        <ErrorState
          title={notFound ? 'Page not found' : 'This page crashed'}
          error={notFound ? 'The page you are looking for does not exist.' : err}
          onRetry={() => window.location.reload()}
        />
      </Card>
    </Page>
  );
}
