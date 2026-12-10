import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { ApiError } from '@/api';
import { installUnauthorizedHandler } from '@/lib/auth';
import { ThemeProvider } from '@/theme';
import { router } from './router';
import { toast } from '@/components/ui';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    },
    mutations: {
      onError: (err) => {
        if (err instanceof ApiError && err.status === 401) toast.error('Admin login required', { description: 'Unlock admin mode to make changes.' });
      },
    },
  },
});

function AuthBridge() {
  const qc = useQueryClient();
  useEffect(() => {
    const off = installUnauthorizedHandler(qc);
    return () => { off(); };
  }, [qc]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthBridge />
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export { queryClient };
