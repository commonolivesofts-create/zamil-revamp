// Business-unit scope (2026-12-16): which BUs a user's EXPENSE_HUB functions cover — Finance
// claims, payables and the readiness report. The functions are granted in Security
// Administration; nobody changes their own scope (SoD, enforced by the API too).
import { BUSINESS_UNITS, type BuScopeDto, type EmployeeRef } from '@expensehub/shared';
import { MapPinned } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Drawer } from '../../components/ui/Drawer';
import { Field } from '../../components/ui/Field';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useCurrentUser } from '../../lib/session';
import { EmployeePicker } from './EmployeePicker';
import { useAddBuScope, useBuScopes, useRemoveBuScope } from './hooks';

/** Select value for an all-units scope (stored as businessUnit null). */
const ALL_UNITS = '*';

export function BuScopeSection({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const scopes = useBuScopes();
  const remove = useRemoveBuScope();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<BuScopeDto | null>(null);

  const confirmRemove = async () => {
    if (!removing) return;
    try {
      await remove.mutateAsync(removing.scopeId);
      toast.success(t('buScope.removedToast'));
      setRemoving(null);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const items = scopes.data?.items ?? [];

  return (
    <section aria-labelledby="bu-scope" className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="bu-scope" className="font-semibold">
            {t('buScope.title')}
          </h2>
          <p className="mt-1 text-sm text-muted">{t('buScope.description')}</p>
        </div>
        {canManage && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <MapPinned aria-hidden />
            {t('buScope.add')}
          </Button>
        )}
      </div>

      {scopes.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <Card className="overflow-hidden">
          {items.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted">{t('buScope.empty')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((s) => (
                <li key={s.scopeId} className="flex items-center gap-3 px-5 py-3">
                  <Avatar name={s.fullName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{s.fullName}</p>
                    <p className="text-xs text-muted">{s.personNumber}</p>
                  </div>
                  <span className="rounded-pill bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
                    {s.businessUnit ?? t('common.allUnits')}
                  </span>
                  {canManage && s.personId !== me.user.personId && (
                    <Button variant="ghost" size="sm" onClick={() => setRemoving(s)}>
                      {t('buScope.remove')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <AddDrawer open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t('buScope.remove')}
        body={
          removing
            ? t('buScope.removeConfirm', {
                name: removing.fullName,
                bu: removing.businessUnit ?? t('common.allUnits'),
              })
            : undefined
        }
        confirmLabel={t('buScope.remove')}
        pending={remove.isPending}
        onConfirm={() => void confirmRemove()}
      />
    </section>
  );
}

function AddDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const add = useAddBuScope();
  const [employee, setEmployee] = useState<EmployeeRef | null>(null);
  const [bu, setBu] = useState('');
  const [error, setError] = useState<string | null>(null);
  // An all-units scope is the widest grant, so it must be chosen, never the untouched default
  // (secure defaults / least privilege): '' means "not chosen yet" and blocks the save.

  useEffect(() => {
    if (!open) return;
    setEmployee(null);
    setBu('');
    setError(null);
  }, [open]);

  const submit = async () => {
    if (!employee) {
      setError(t('rolesPage.searchEmployee'));
      return;
    }
    if (!bu) {
      setError(t('buScope.chooseUnit'));
      return;
    }
    try {
      await add.mutateAsync({
        personId: employee.personId,
        businessUnit: (bu === ALL_UNITS ? null : bu) as BuScopeDto['businessUnit'],
      });
      toast.success(t('buScope.addedToast'));
      onOpenChange(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={t('buScope.addTitle')}
      description={t('buScope.addBody')}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('setup.cancel')}
          </Button>
          <Button loading={add.isPending} onClick={() => void submit()}>
            {t('buScope.add')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && (
          <p role="alert" className="rounded-input bg-block/10 px-3 py-2 text-sm text-block">
            {error}
          </p>
        )}
        <EmployeePicker employee={employee} onChange={setEmployee} />
        <Field label={t('rolesPage.businessUnit')}>
          <Select value={bu} onChange={(e) => setBu(e.target.value)}>
            <option value="" disabled>
              {t('buScope.chooseUnit')}
            </option>
            <option value={ALL_UNITS}>{t('rolesPage.allUnits')}</option>
            {BUSINESS_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Drawer>
  );
}
