// What the signed-in user may see and do, from their Security Administration permissions
// (GET /auth/me). Only hides what the API refuses anyway; the API checks every request.
import { useMemo } from 'react';
import { hasAll, hasAny, type Permission } from '@attendance/shared';
import { useMe } from './session';

export interface Can {
  /** Holds every listed permission. */
  (...required: Permission[]): boolean;
  /** Holds at least one of the listed permissions. */
  any: (...options: Permission[]) => boolean;
}

export function useCan(): Can {
  const { permissions } = useMe();
  return useMemo(() => {
    const can = ((...required: Permission[]) => hasAll(permissions, required)) as Can;
    can.any = (...options: Permission[]) => hasAny(permissions, options);
    return can;
  }, [permissions]);
}
