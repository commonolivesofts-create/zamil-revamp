import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Outlet } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '../../components/auth/RequireAuth';
import { json, meFixture, mockApi, renderRoutes, unauthenticated } from '../../test/render';
import { safeNext } from '../../lib/session';
import { LoginPage } from './LoginPage';

const routes = [
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Outlet />,
        children: [
          { index: true, element: <p>Home page</p> },
          { path: 'reports', element: <p>Reports page</p> },
        ],
      },
    ],
  },
];

const devUsers = json(200, {
  users: [
    {
      personNumber: '1009',
      fullName: 'Yousef Al-Malki',
      persona: 'System Admin',
      scenario: 'Setup',
      businessUnit: 'IPP',
      jobName: 'IT',
    },
  ],
});

afterEach(() => vi.unstubAllGlobals());

describe('LoginPage', () => {
  it('offers Zamil sign-in only: no password form (2026-12-16)', async () => {
    mockApi({
      'GET /api/v1/auth/me': unauthenticated,
      'POST /api/v1/auth/sso': unauthenticated,
      'GET /api/v1/auth/dev-users': () => devUsers,
    });
    renderRoutes(routes, '/login');
    expect(await screen.findByRole('button', { name: 'Sign in with Zamil' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Person number')).not.toBeInTheDocument();
  });

  it('uses an existing Zamil session without asking for a password, in one round trip', async () => {
    const fetchMock = mockApi({
      'GET /api/v1/auth/me': () => json(200, meFixture()),
    });
    renderRoutes(routes, '/reports');
    expect(await screen.findByText('Reports page')).toBeInTheDocument();
    const urls = fetchMock.mock.calls.map(([input]) => {
      const url = new URL(String(input), 'http://localhost');
      return url.pathname + url.search;
    });
    expect(urls).toContain('/api/v1/auth/me?sso=1');
    expect(urls).not.toContain('/api/v1/auth/sso');
  });

  it('shows why a Zamil user without Expense Hub access cannot sign in', async () => {
    mockApi({
      'GET /api/v1/auth/me': () =>
        json(403, {
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have access to ExpenseHub.',
            details: { reason: 'NO_HUB_ACCESS' },
          },
        }),
      'GET /api/v1/auth/dev-users': () => devUsers,
    });
    renderRoutes(routes, '/reports');
    expect(await screen.findByText(/You do not have access to ExpenseHub/)).toBeInTheDocument();
  });

  it('offers dev quick sign-in in dev builds (D-33)', async () => {
    mockApi({
      'GET /api/v1/auth/me': unauthenticated,
      'POST /api/v1/auth/sso': unauthenticated,
      'GET /api/v1/auth/dev-users': () => devUsers,
      'POST /api/v1/auth/dev-login': () =>
        json(200, meFixture({ permissions: ['EXPENSE_HUB.SETUP:MANAGE'] })),
    });
    renderRoutes(routes, '/login');
    await userEvent.click(await screen.findByRole('button', { name: /Yousef Al-Malki/ }));
    expect(await screen.findByText('Home page')).toBeInTheDocument();
  });
});

describe('RequireAuth', () => {
  it('sends a signed-out visitor to sign-in, remembering the page', async () => {
    mockApi({
      'GET /api/v1/auth/me': unauthenticated,
      'POST /api/v1/auth/sso': unauthenticated,
      'GET /api/v1/auth/dev-users': () => devUsers,
    });
    const { router } = renderRoutes(routes, '/reports');
    await screen.findByRole('heading', { name: 'Sign in' });
    await waitFor(() => expect(router.state.location.search).toBe('?next=%2Freports'));
  });

  it('renders the page for a signed-in user', async () => {
    mockApi({ 'GET /api/v1/auth/me': () => json(200, meFixture()) });
    renderRoutes(routes, '/reports');
    expect(await screen.findByText('Reports page')).toBeInTheDocument();
  });
});

describe('safeNext (open-redirect guard)', () => {
  it.each([
    [null, '/'],
    ['/reports', '/reports'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['https://evil.example', '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});
