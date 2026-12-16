import { useQuery, useQueryClient } from '@tanstack/react-query';
// Shown when TrainingHub cannot sign the user in. Sign-in is through the Zamil session only (no
// local passwords); development builds can also offer the quick sign-in.
import { GraduationCap, LogIn, Search, Zap } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../lib/api';
import { redirectToZamilLogin } from '../lib/zamil-login';
import { Alert, Avatar, Button, Card, Input } from '../components/ui';

interface QuickPerson {
  personId: number;
  personNumber: string;
  fullName: string;
  jobName: string | null;
  hint: string;
}

export function LoginPage({ notice }: { notice?: string } = {}) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const cfg = useQuery({
    queryKey: ['auth-config'],
    queryFn: () => api.get<{ quickLogin: boolean; dataMode: string; fusionMode: string }>('/auth/config'),
  });
  const [q, setQ] = useState('');
  const quick = useQuery({
    queryKey: ['quick', q],
    queryFn: () => api.get<QuickPerson[]>(`/auth/quick-list?q=${encodeURIComponent(q)}`),
    enabled: !!cfg.data?.quickLogin,
  });
  // Whatever URL the sign-in page was shown on, a fresh sign-in always lands on the dashboard.
  const done = async () => {
    nav('/', { replace: true });
    await qc.invalidateQueries({ queryKey: ['me'] });
  };
  const asPerson = async (id: number) => {
    await api.post('/auth/quick', { personId: id });
    await done();
  };
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-brand-2 p-12 text-[#f5f7f9] lg:flex lg:flex-col">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-brand/15 text-brand">
            <GraduationCap className="size-5" />
          </span>
          <b className="text-[17px] text-white">TrainingHub</b>
        </div>
        <div className="mt-auto max-w-md">
          <h1 className="text-[34px] font-bold leading-tight tracking-tight text-white">
            Close skill gaps with the right training, approved the right way.
          </h1>
          <p className="mt-4 text-[14px] text-[#aebbc7]">
            Job Skills Matrix, eligibility, approvals, attendance and assessments — one flow for Zamil Plastic
            Industries.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-3 text-[12px]">
            {['Profiles per position', 'Rules HR controls', 'Manager → HR Lead'].map((t) => (
              <div key={t} className="rounded-xl border border-white/10 bg-white/5 p-3 text-[#d5dbe0]">
                {t}
              </div>
            ))}
          </div>
        </div>
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-brand/10 blur-3xl" />
      </section>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-[22px] font-bold tracking-tight">Sign in</h2>
          <p className="mt-1 text-[12.5px] text-muted">TrainingHub uses your Zamil sign-in.</p>
          {notice && (
            <Alert tone="warn" className="mt-4">
              {notice}
            </Alert>
          )}
          <Button
            variant="primary"
            className="mt-6 w-full"
            onClick={redirectToZamilLogin}
            icon={<LogIn className="size-4" />}
          >
            Sign in with Zamil
          </Button>
          {cfg.data?.quickLogin && (
            <Card className="mt-8 p-3">
              <div className="mb-2 flex items-center gap-2 px-1 text-[11.5px] font-bold text-opt-ink">
                <Zap className="size-3.5" /> Development quick sign-in
              </div>
              <div className="relative mb-2">
                <Search className="absolute left-2.5 top-2.5 size-3.5 text-fine" />
                <Input
                  className="pl-8"
                  placeholder="Search any employee…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <div className="max-h-72 space-y-0.5 overflow-y-auto scroll-thin">
                {(quick.data ?? []).map((p) => (
                  <button
                    key={p.personId}
                    onClick={() => void asPerson(p.personId)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-hover"
                    data-testid={`quick-${p.personNumber}`}
                  >
                    <Avatar name={p.fullName} id={p.personId} />
                    <span className="min-w-0">
                      <b className="block truncate text-[12px]">{p.fullName}</b>
                      <small className="block truncate text-[10.5px] text-muted">{p.hint || p.jobName}</small>
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-2 px-1 text-[10.5px] text-fine">
                Data: {cfg.data.dataMode} · Fusion: {cfg.data.fusionMode}. Disabled in production.
              </p>
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}
