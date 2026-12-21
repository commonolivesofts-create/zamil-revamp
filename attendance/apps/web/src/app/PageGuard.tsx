// Opens a page only for users whose Security Administration permissions allow it (the API refuses
// the data anyway). Users without the dashboard land on the first page they may open instead.
import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { PageState } from '../components/Feedback';
import { ALL_NAV_ITEMS, BUILT_PAGES, navAllowed, type NavItem } from './navigation';
import { useMe } from './session';

export function PageGuard({ item, children }: { item: NavItem; children: ReactNode }) {
  const { permissions } = useMe();
  if (navAllowed(item, permissions)) return children;
  if (item.path === '/') {
    const first = ALL_NAV_ITEMS.find(
      (nav) => nav.path !== '/' && BUILT_PAGES.has(nav.id) && navAllowed(nav, permissions),
    );
    if (first) return <Navigate to={first.path} replace />;
  }
  return (
    <PageState
      kind="error"
      title="No access to this page"
      description={`You do not have permission to open ${item.label}. Ask your administrator to grant it in Security Administration.`}
    />
  );
}
