// Serves a hub's production web build (apps/web/dist) from its API, so the browser gets one
// origin, hashed assets cached for a year, and an index.html that is revalidated on every visit.
// Uses Node built-ins only; the hub passes its own express.static so this package stays dependency-free.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** The parts of Express's request, response and middleware types that this module uses. */
export interface WebRequest {
  method: string;
  path: string;
  secure: boolean;
  headers: Record<string, string | string[] | undefined>;
}
export interface WebResponse {
  setHeader(name: string, value: string): unknown;
  status(code: number): WebResponse;
  send(body: Buffer): unknown;
  end(): unknown;
}
export type WebHandler = (req: WebRequest, res: WebResponse, next: (err?: unknown) => void) => void;
export interface StaticOptions {
  index: false;
  redirect: false;
  dotfiles: 'ignore';
  fallthrough: true;
  setHeaders(res: WebResponse, filePath: string): void;
}
/**
 * express.static. Its handler is typed against Node's IncomingMessage, so the parameters are
 * `never` here: hub-kit only ever hands it the request and response Express gave us.
 */
export type StaticFactory = (
  root: string,
  options: StaticOptions,
) => (req: never, res: never, next: (err?: unknown) => void) => unknown;

export interface WebAppOptions {
  /** Absolute path of the built web app (the folder holding index.html). */
  dist: string;
  /** The hub's express.static. */
  serveStatic: StaticFactory;
  /** Requests under this prefix are never answered with index.html. Default '/api'. */
  apiPrefix?: string;
  /** Extra origins the page may call with fetch, e.g. the Zamil app for Workflow Manager V2. */
  connectSrc?: readonly string[];
}

const YEAR = 'public, max-age=31536000, immutable';
const HOUR = 'public, max-age=3600';
const REVALIDATE = 'no-cache';

/**
 * Cache policy for a file under dist, given its path relative to dist.
 * Vite writes content-hashed files to assets/, so a changed file always gets a new name.
 */
export function cacheControlFor(relativePath: string): string {
  const p = relativePath.split(path.sep).join('/');
  if (p === 'index.html') return REVALIDATE;
  if (p.startsWith('assets/')) return YEAR;
  return HOUR;
}

/** CSP source expressions ('sha256-…') for every inline <script> in the page. */
export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [, attrs = '', body = ''] = match;
    if (/\bsrc\s*=/i.test(attrs) || body.length === 0) continue;
    hashes.push(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
  }
  return hashes;
}

/**
 * The page's Content-Security-Policy: helmet's defaults, plus the hashes of the inline scripts
 * index.html really contains (so no 'unsafe-inline' for scripts) and any extra fetch origins.
 * upgrade-insecure-requests is sent only over HTTPS: on a plain-HTTP test host it would break
 * every asset request.
 */
export function pageCsp(options: { scriptHashes: readonly string[]; connectSrc?: readonly string[]; secure: boolean }): string {
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    `connect-src ${["'self'", ...(options.connectSrc ?? [])].join(' ')}`,
    "font-src 'self' https: data:",
    "form-action 'self'",
    "frame-ancestors 'self'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    `script-src ${["'self'", ...options.scriptHashes].join(' ')}`,
    "script-src-attr 'none'",
    "style-src 'self' https: 'unsafe-inline'",
  ];
  if (options.secure) directives.push('upgrade-insecure-requests');
  return directives.join(';');
}

/** Absolute origin of a URL, or undefined for a relative or invalid value. */
export function originOf(url: string | undefined): string | undefined {
  if (!url?.trim()) return undefined;
  try {
    const { origin } = new URL(url.trim());
    return origin === 'null' ? undefined : origin;
  } catch {
    return undefined;
  }
}

function acceptsHtml(req: WebRequest): boolean {
  const accept = req.headers.accept;
  const value = Array.isArray(accept) ? accept.join(',') : (accept ?? '');
  return value.includes('text/html');
}

/**
 * Middleware that serves the built web app, or null when there is no build (development and
 * tests, where Vite serves the page). Mount it after the API router and before the 404 handler.
 */
/**
 * Whether a request path names a source map. Checked on the decoded path (canonicalise before
 * validating, OWASP input validation): the static server decodes `%6Dap` to `map`, and Windows
 * resolves `x.map.` or `x.map::$DATA` to `x.map`, so a plain endsWith('.map') can be bypassed.
 * A path that does not decode is treated as a map, i.e. refused.
 */
export function isSourceMap(requestPath: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return true;
  }
  return /\.map(?![a-z0-9])/i.test(decoded);
}

export function webAppHandlers(options: WebAppOptions): WebHandler[] | null {
  const indexFile = path.join(options.dist, 'index.html');
  if (!existsSync(indexFile)) return null;

  const html = readFileSync(indexFile);
  const scriptHashes = inlineScriptHashes(html.toString('utf8'));
  const apiPrefix = (options.apiPrefix ?? '/api').replace(/\/+$/, '');
  const isApi = (p: string) => p === apiPrefix || p.startsWith(`${apiPrefix}/`);

  const files = options.serveStatic(options.dist, {
    index: false,
    redirect: false,
    dotfiles: 'ignore',
    fallthrough: true,
    setHeaders: (res, filePath) => res.setHeader('Cache-Control', cacheControlFor(path.relative(options.dist, filePath))),
  });

  const assets: WebHandler = (req, res, next) => {
    // The build keeps source maps for the error tracker; the public site does not publish them.
    if (isApi(req.path) || isSourceMap(req.path)) return next();
    files(req as never, res as never, next);
  };

  const page: WebHandler = (req, res, next) => {
    // A path with a file extension is a missing file (or a source map), never a client route.
    const isFile = path.posix.extname(req.path) !== '';
    if ((req.method !== 'GET' && req.method !== 'HEAD') || isApi(req.path) || isFile || !acceptsHtml(req)) return next();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', REVALIDATE);
    res.setHeader('Content-Security-Policy', pageCsp({ scriptHashes, connectSrc: options.connectSrc, secure: req.secure }));
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).send(html);
  };

  return [assets, page];
}
