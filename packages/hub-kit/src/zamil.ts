// Zamil single sign-on for the HRMS hubs: one implementation instead of a copy per hub.
//
// A hub never sees the Zamil password and never parses the Zamil session itself. Its backend
// forwards the HttpOnly Zamil session cookie (same host name, any port) to the main server's
// GET /api/v1/access-control/me/hub-context?module=<HUB>, which answers with the employee number,
// the session's absolute expiry and the user's effective Security Administration permissions for
// that hub only. Answers are cached for 30 s per session token, so a revoked session or grant
// takes effect within 30 s.
//
// Framework-free on purpose (structural request/response types, global fetch, node:crypto): the
// hubs pass in their own error factory so errors flow through their existing error handlers.
import { createHash } from 'node:crypto';
import {
  hasPermission,
  hubAccessPermission,
  isModulePermission,
  NO_HUB_ACCESS,
  type HubModule,
} from './permissions.ts';

export interface ZamilSsoConfig {
  /** The main server's API base, e.g. http://127.0.0.1:7381/api/v1. Required to sign in. */
  apiBaseUrl?: string;
  /** The configured Zamil session cookie name (`__Host-zr_session`, or `zr_session` on test). */
  sessionCookieName: string;
  cookieSecure: boolean;
  cookieSameSite: 'lax' | 'strict';
}

/** What the hub learns about the signed-in Zamil user. */
export interface ZamilContext {
  personNumber: string;
  /** Absolute expiry of the Zamil session, seconds since the epoch. */
  absoluteExpiresAt: number;
  /** Effective permission keys of this user for this hub's module only. */
  permissions: readonly string[];
}

export type ZamilErrorCode = 'UNAUTHENTICATED' | 'FORBIDDEN' | 'UNAVAILABLE' | 'INTERNAL';

/** The parts of an Express request this module reads. */
export interface RequestLike {
  cookies?: Record<string, unknown>;
  get(name: string): string | undefined;
}

/** The parts of an Express response this module writes. */
export interface ResponseLike {
  clearCookie(
    name: string,
    options: { httpOnly: boolean; secure: boolean; sameSite: 'lax' | 'strict'; path: string },
  ): unknown;
}

export interface ZamilClientOptions {
  module: HubModule;
  /** Used in messages, e.g. "TrainingHub" or "the attendance system". */
  hubName: string;
  config: ZamilSsoConfig;
  /** Builds the hub's own error type (AppError) so its error handler maps the HTTP status. */
  toError: (code: ZamilErrorCode, message: string, details?: Record<string, unknown>) => Error;
  /**
   * Whether HUB:VIEW is required (default true). `false` exists only for the rollout window
   * before the hub's roles are granted in Security Administration; the hub must log a warning.
   * It waives only HUB:VIEW: hubs must keep checking function permissions (least privilege).
   */
  enforceHubAccess?: boolean;
  /** Code for "Zamil could not be reached" (hubs without an UNAVAILABLE code use INTERNAL). */
  unavailableCode?: 'UNAVAILABLE' | 'INTERNAL';
  /** Message overrides, for hubs that also offer their own login page. */
  messages?: { signInRequired?: string; unavailable?: string };
  /** Test seams. */
  fetch?: typeof fetch;
  now?: () => number;
  cacheMs?: number;
  timeoutMs?: number;
}

export interface ZamilClient {
  readonly module: HubModule;
  readonly enforceHubAccess: boolean;
  /** Validates the Zamil session cookie on this request and returns the user's context. */
  resolve(req: RequestLike): Promise<ZamilContext>;
  /** Throws FORBIDDEN (details.reason = NO_HUB_ACCESS) unless the user may open this hub. */
  assertHubAccess(context: ZamilContext): void;
  /** Hub sign-out: forgets the cached answer, revokes the central session, clears its cookie. */
  revoke(req: RequestLike, res: ResponseLike): Promise<void>;
  /** Clears the Zamil session cookies (every known profile name). */
  clearCookie(res: ResponseLike): void;
}

// Internal error, converted to the hub's error type at the public boundary.
class ZamilError extends Error {
  readonly code: ZamilErrorCode;
  readonly details: Record<string, unknown> | undefined;
  constructor(code: ZamilErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

// The Zamil session token format (server: 32 random bytes, base64url). Anything else is never
// forwarded, so a hub cannot be used to send arbitrary cookie values to the main server.
const SESSION_TOKEN = /^[A-Za-z0-9_-]{43}$/;
const KNOWN_COOKIE_NAMES = ['zr_session', '__Host-zr_session'];

interface PresentedCookie {
  name: string;
  header: string;
  key: string;
}

interface CacheEntry {
  until: number;
  context?: ZamilContext;
  pending?: Promise<ZamilContext>;
}

export function createZamilClient(options: ZamilClientOptions): ZamilClient {
  const { module, hubName, config } = options;
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const cacheMs = options.cacheMs ?? 30_000;
  const timeoutMs = options.timeoutMs ?? 5_000;
  const unavailableCode = options.unavailableCode ?? 'UNAVAILABLE';
  const enforceHubAccess = options.enforceHubAccess !== false;
  const signInRequiredMessage =
    options.messages?.signInRequired ?? 'Sign in to Zamil Digitalization first.';
  const unavailableMessage =
    options.messages?.unavailable ?? 'Zamil sign-in could not be checked. Try again.';
  const cookieNames = [...new Set([config.sessionCookieName, ...KNOWN_COOKIE_NAMES])];
  const cache = new Map<string, CacheEntry>();

  const signInRequired = () => new ZamilError('UNAUTHENTICATED', signInRequiredMessage);
  const unavailable = () => new ZamilError(unavailableCode, unavailableMessage);
  const convert = (error: unknown): unknown =>
    error instanceof ZamilError ? options.toError(error.code, error.message, error.details) : error;

  function presentedCookies(req: RequestLike): PresentedCookie[] {
    // APP_ENV=test uses `zr_session`; local development uses the __Host- cookie. The configured
    // name wins, with the other built-in profile name accepted when launch environments differ.
    const cookies: PresentedCookie[] = [];
    for (const name of cookieNames) {
      const token = req.cookies?.[name];
      if (typeof token !== 'string' || !SESSION_TOKEN.test(token)) continue;
      cookies.push({
        name,
        header: `${name}=${token}`,
        key: createHash('sha256').update(token).digest('hex'),
      });
    }
    return cookies;
  }

  function headers(cookie: PresentedCookie, req: RequestLike): Record<string, string> {
    const userAgent = req.get('User-Agent');
    return {
      Accept: 'application/json',
      Cookie: cookie.header,
      ...(userAgent && { 'User-Agent': userAgent }),
    };
  }

  async function fetchContext(cookie: PresentedCookie, req: RequestLike): Promise<ZamilContext> {
    if (!config.apiBaseUrl) throw signInRequired();
    let response: Response;
    try {
      response = await doFetch(
        `${config.apiBaseUrl}/access-control/me/hub-context?module=${encodeURIComponent(module)}`,
        { headers: headers(cookie, req), redirect: 'error', signal: AbortSignal.timeout(timeoutMs) },
      );
    } catch {
      throw unavailable();
    }

    if (response.status === 401 || response.status === 403) throw signInRequired();
    const envelope: unknown = await response.json().catch(() => null);
    if (!response.ok || !envelope || typeof envelope !== 'object') throw unavailable();

    const body = envelope as {
      success?: unknown;
      data?: {
        user?: { employeeNumber?: unknown };
        session?: { expiresAt?: unknown };
        permissions?: unknown;
      };
    };
    const personNumber = body.data?.user?.employeeNumber;
    const expiresAt =
      typeof body.data?.session?.expiresAt === 'string'
        ? Date.parse(body.data.session.expiresAt)
        : Number.NaN;
    const permissions = body.data?.permissions;
    if (
      body.success !== true ||
      typeof personNumber !== 'string' ||
      personNumber.trim() === '' ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= now() ||
      !Array.isArray(permissions)
    ) {
      throw new ZamilError('INTERNAL', 'Zamil returned an invalid sign-in response.');
    }

    return {
      personNumber: personNumber.trim(),
      absoluteExpiresAt: Math.floor(expiresAt / 1000),
      // Least privilege: keep only well-formed keys of this hub's own module.
      permissions: Object.freeze(permissions.filter((key) => isModulePermission(module, key))),
    };
  }

  async function resolveCookie(cookie: PresentedCookie, req: RequestLike): Promise<ZamilContext> {
    const at = now();
    for (const [key, entry] of cache) if (entry.until <= at) cache.delete(key);
    const cached = cache.get(cookie.key);
    if (cached?.context) return cached.context;
    if (cached?.pending) return cached.pending;

    // Concurrent requests with the same session share one call to the main server.
    const pending = fetchContext(cookie, req);
    cache.set(cookie.key, { until: at + cacheMs, pending });
    try {
      const context = await pending;
      if (cache.get(cookie.key)?.pending === pending) {
        cache.set(cookie.key, {
          until: Math.min(now() + cacheMs, context.absoluteExpiresAt * 1000),
          context,
        });
      }
      return context;
    } catch (error) {
      if (cache.get(cookie.key)?.pending === pending) cache.delete(cookie.key);
      throw error;
    }
  }

  async function resolve(req: RequestLike): Promise<ZamilContext> {
    try {
      const cookies = presentedCookies(req);
      if (cookies.length === 0) {
        throw new ZamilError(
          'FORBIDDEN',
          `No Zamil session cookie reached ${hubName}. Open it using the same hostname as Zamil and reload.`,
        );
      }
      if (!config.apiBaseUrl) {
        throw new ZamilError('INTERNAL', 'Zamil SSO is not configured for this environment.');
      }
      for (const cookie of cookies) {
        try {
          return await resolveCookie(cookie, req);
        } catch (error) {
          if (error instanceof ZamilError && error.code === 'UNAUTHENTICATED') continue;
          throw error;
        }
      }
      throw signInRequired();
    } catch (error) {
      throw convert(error);
    }
  }

  function assertHubAccess(context: ZamilContext): void {
    if (!enforceHubAccess || hasPermission(context.permissions, hubAccessPermission(module))) return;
    throw options.toError(
      'FORBIDDEN',
      `You do not have access to ${hubName}. Ask your administrator to grant it in Security Administration.`,
      { reason: NO_HUB_ACCESS },
    );
  }

  function clearCookie(res: ResponseLike): void {
    for (const name of cookieNames) {
      res.clearCookie(name, {
        httpOnly: true,
        secure: name.startsWith('__Host-') || config.cookieSecure,
        sameSite: config.cookieSameSite,
        path: '/',
      });
    }
  }

  async function revoke(req: RequestLike, res: ResponseLike): Promise<void> {
    const presented = presentedCookies(req);
    for (const cookie of presented) cache.delete(cookie.key);
    if (config.apiBaseUrl) {
      for (const cookie of presented) {
        try {
          if (await revokeCookie(cookie, req)) break;
        } catch {
          // Try the other known profile cookie before giving up on central revocation.
        }
      }
    }
    clearCookie(res);
  }

  /** Central logout needs the session-bound CSRF token, read with the same cookie first. */
  async function revokeCookie(cookie: PresentedCookie, req: RequestLike): Promise<boolean> {
    const base = config.apiBaseUrl;
    if (!base) return false;
    const csrfResponse = await doFetch(`${base}/auth/csrf`, {
      headers: headers(cookie, req),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const csrfBody = (await csrfResponse.json().catch(() => null)) as {
      success?: unknown;
      data?: { token?: unknown; headerName?: unknown };
    } | null;
    const token = csrfBody?.data?.token;
    if (
      !csrfResponse.ok ||
      csrfBody?.success !== true ||
      typeof token !== 'string' ||
      !SESSION_TOKEN.test(token) ||
      csrfBody.data?.headerName !== 'X-CSRF-Token'
    ) {
      return false;
    }
    const logoutResponse = await doFetch(`${base}/auth/logout`, {
      method: 'POST',
      headers: { ...headers(cookie, req), 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: '{}',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return logoutResponse.ok;
  }

  return { module, enforceHubAccess, resolve, assertHubAccess, revoke, clearCookie };
}
