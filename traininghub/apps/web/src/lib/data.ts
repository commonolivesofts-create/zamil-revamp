import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  hasAny,
  type Category,
  type Me,
  type Permission,
  type RoleCode,
  type Skill,
} from '@traininghub/shared';
import { api, ApiError } from './api';

export interface Lookups {
  categories: Category[];
  skills: (Skill & { usedBy: number })[];
  positions: {
    id: number;
    name: string;
    grade: string | null;
    status: string;
    versionNo: number;
    ownerPersonId: number | null;
  }[];
  people: {
    personId: number;
    personNumber: string;
    fullName: string;
    positionId: number | null;
    managerId: number | null;
    jobName: string | null;
  }[];
  roles: RoleCode[];
}

/** Signed in to Zamil, but not granted TrainingHub in Security Administration. */
export const isNoHubAccess = (error: unknown) =>
  error instanceof ApiError && (error.details as { reason?: string } | undefined)?.reason === 'NO_HUB_ACCESS';

export const useMe = () => {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const hadSignedInUser = Boolean(queryClient.getQueryData<Me>(['me']));
      // When an established TrainingHub session expires, send the user through Zamil login: do
      // not silently exchange a still-active parent cookie and keep this hub session alive.
      if (hadSignedInUser) return api.get<Me>('/me');
      // A fresh visit signs in from the HttpOnly Zamil cookie in the same round trip (the API
      // validates it server-to-server and issues a bounded local session).
      try {
        return await api.get<Me>('/me?sso=1');
      } catch (error) {
        // No Zamil cookie (403) means signed out of Zamil: App redirects to the Zamil login page
        // on 401. A refused TrainingHub access (NO_HUB_ACCESS) is shown as it is.
        if (error instanceof ApiError && error.status === 403 && !isNoHubAccess(error))
          throw new ApiError(401, 'UNAUTHENTICATED', error.message);
        throw error;
      }
    },
    staleTime: 15_000,
    refetchInterval: (query) => (query.state.status === 'error' ? false : 60_000),
  });
};
export const useLookups = () =>
  useQuery({ queryKey: ['lookups'], queryFn: () => api.get<Lookups>('/lookups'), staleTime: 60_000 });
export function useGet<T>(
  key: QueryKey,
  url: string | null,
  opts: { refetchInterval?: number; staleTime?: number } = {},
) {
  return useQuery({ queryKey: key, queryFn: () => api.get<T>(url!), enabled: !!url, ...opts });
}

/** A mutation that toasts, invalidates everything relevant and surfaces API errors. */
export function useAction<V, R = unknown>(
  fn: (v: V) => Promise<R>,
  opts: {
    success?: string | ((r: R) => string);
    invalidate?: QueryKey[];
    onSuccess?: (r: R) => void;
    onError?: (e: ApiError) => void;
  } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      const msg = typeof opts.success === 'function' ? opts.success(r) : opts.success;
      if (msg) toast.success(msg);
      for (const k of opts.invalidate ?? [[]]) void qc.invalidateQueries({ queryKey: k });
      void qc.invalidateQueries({ queryKey: ['me'] });
      opts.onSuccess?.(r);
    },
    onError: (e) => {
      const err = e instanceof ApiError ? e : new ApiError(0, 'INTERNAL', String(e));
      if (opts.onError) opts.onError(err);
      else toast.error(err.message);
    },
  });
}

export const skillMap = (l?: Lookups) => new Map((l?.skills ?? []).map((s) => [s.id, s]));
export const catMap = (l?: Lookups) => new Map((l?.categories ?? []).map((c) => [c.id, c]));
export const personMap = (l?: Lookups) => new Map((l?.people ?? []).map((p) => [p.personId, p]));
/** Role membership, for labels only (e.g. "HR Lead pool"). Access is decided by `can`. */
export const hasRole = (me: Me | undefined, ...r: RoleCode[]) =>
  !!me && (me.roles.includes('SYS_ADMIN') || r.some((x) => me.roles.includes(x)));
/**
 * True when the user holds at least one of the TRAINING_HUB permissions (Security Administration).
 * Hides what the API would refuse; the API still checks every call.
 */
export const can = (me: Me | undefined, ...keys: Permission[]) => hasAny(me?.permissions, keys);
