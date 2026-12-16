// API §2 sign-in: ExpenseHub signs in from the Zamil session only (2026-12-16, supersedes D-58).
// This page shows why the user is here (session ended, no access) and sends them to Zamil.
import { Info, LogIn } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { clearSigningOut, safeNext } from '../../lib/session';
import { redirectToZamilLogin } from '../../lib/zamil-login';
import { AuthLayout } from './AuthLayout';
import { useMe } from './hooks';

// D-33: the quick-login picker is compiled out of production builds entirely.
const DevQuickLogin = import.meta.env.DEV ? lazy(() => import('./DevQuickLogin')) : null;

export function LoginPage({ ssoNotice }: { ssoNotice?: string } = {}) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const location = useLocation();
  const routeNotice = (location.state as { ssoNotice?: string } | null)?.ssoNotice;
  const notice = ssoNotice ?? routeNotice;
  const next = safeNext(params.get('next'));
  const expired = params.get('expired') === '1';
  const navigate = useNavigate();
  const me = useMe();

  useEffect(() => clearSigningOut(), []);

  if (me.data) return <Navigate to={next} replace />;

  return (
    <AuthLayout>
      <h1 className="text-title font-semibold">{t('login.title')}</h1>
      <p className="mt-1.5 text-sm text-muted">{t('login.subtitle')}</p>

      {notice && (
        <p role="alert" className="mt-4 rounded-input bg-info/10 px-3 py-2.5 text-sm text-info">
          {notice}
        </p>
      )}

      {expired && (
        <p
          role="status"
          className="mt-6 flex items-start gap-2 rounded-input bg-info/10 px-3 py-2.5 text-sm text-info"
        >
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t('login.expired')}
        </p>
      )}

      <Button size="lg" className="mt-6 w-full" onClick={() => redirectToZamilLogin()}>
        <LogIn aria-hidden />
        {t('login.submit')}
      </Button>

      {DevQuickLogin && (
        <Suspense fallback={null}>
          <DevQuickLogin onSignedIn={() => navigate(next, { replace: true })} />
        </Suspense>
      )}
    </AuthLayout>
  );
}
