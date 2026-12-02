import { ToastProvider } from '@academy/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';

import type { AppContext } from './context.ts';

export function App({ context }: { context: AppContext }) {
  return (
    <QueryClientProvider client={context.queryClient}>
      <ToastProvider>
        <RouterProvider router={context.router} />
      </ToastProvider>
    </QueryClientProvider>
  );
}
