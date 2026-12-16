// UI-UX §3 app shell: sidebar / rail + top bar + content; bottom tabs on mobile.
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, ScrollRestoration } from 'react-router';
import { Skeleton } from '../ui/Skeleton';
import { BottomTabs } from './BottomTabs';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const { t } = useTranslation();
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <div className="eh-shell min-h-dvh bg-canvas text-ink md:flex">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-input focus:bg-surface focus:px-3 focus:py-2 focus:shadow-raised"
      >
        {t('app.skipToContent')}
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenPalette={() => setPaletteOpen(true)} />
        <main
          id="main"
          tabIndex={-1}
          className="eh-main w-full min-w-0 flex-1 pb-28 pt-5 outline-none md:pb-16"
        >
          {/* Pages are lazy chunks (routes.tsx): keep the shell and show a skeleton meanwhile. */}
          <Suspense fallback={<PageLoading label={t('app.loading')} />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <BottomTabs />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      <ScrollRestoration />
    </div>
  );
}

function PageLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 md:px-8"
    >
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
