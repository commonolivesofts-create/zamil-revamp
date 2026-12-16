// Employee search and pick, shared by the role-assignment and business-unit scope drawers.
import type { EmployeeRef } from '@expensehub/shared';
import { Search, X } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../components/ui/Avatar';
import { Field } from '../../components/ui/Field';
import { Input } from '../../components/ui/Input';
import { useEmployeeSearch } from './hooks';

export function EmployeePicker({
  employee,
  onChange,
  error,
}: {
  employee: EmployeeRef | null;
  onChange: (employee: EmployeeRef | null) => void;
  error?: string;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const search = useEmployeeSearch(deferred);

  return (
    <>
      {employee ? (
        <div className="space-y-1.5">
          <span className="block text-sm font-medium">{t('rolesPage.employee')}</span>
          <div className="flex items-center gap-3 rounded-input border border-border px-3 py-2">
            <Avatar name={employee.fullName} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{employee.fullName}</p>
              <p className="truncate text-xs text-muted">
                {employee.personNumber} · {employee.jobName} · {employee.businessUnit}
              </p>
            </div>
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={() => onChange(null)}
              className="grid size-7 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        </div>
      ) : (
        <Field label={t('rolesPage.employee')} error={error}>
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('rolesPage.searchEmployee')}
              className="ps-9"
            />
          </div>
        </Field>
      )}
      {!employee && (
        <ul className="-mt-3 max-h-64 overflow-y-auto rounded-input border border-border">
          {(search.data?.items ?? []).length === 0 ? (
            <li className="px-3 py-3 text-sm text-muted">{t('rolesPage.noResults')}</li>
          ) : (
            search.data?.items.map((e) => (
              <li key={e.personId}>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    onChange(e);
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2 text-start hover:bg-surface-2"
                >
                  <Avatar name={e.fullName} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{e.fullName}</span>
                    <span className="block truncate text-xs text-muted">
                      {e.personNumber} · {e.jobName} · {e.businessUnit}
                    </span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </>
  );
}
