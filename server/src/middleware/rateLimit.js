import { isIPv6 } from 'node:net';
import { AppError } from '../shared/errors/AppError.js';
import { logger } from '../shared/logger/index.js';

// Bound on tracked clients so a flood of distinct addresses cannot grow memory without limit.
const MAX_TRACKED_CLIENTS = 10000;

/**
 * The client a request is counted against. IPv4 (including IPv4-mapped IPv6) counts per address;
 * IPv6 counts per /64, the block a single subscriber is normally given, so rotating through
 * addresses of one's own block does not escape the limit.
 */
export function clientKey(ip) {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!isIPv6(ip)) return ip;

  const address = ip.split('%')[0].toLowerCase();
  const [head, tail = ''] = address.split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  const missing = 8 - headGroups.length - tailGroups.length;
  const groups = address.includes('::')
    ? [...headGroups, ...Array(Math.max(0, missing)).fill('0'), ...tailGroups]
    : headGroups;
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * Fixed-window limiter keyed by client (`clientKey(req.ip)`; `req.ip` honours TRUST_PROXY_HOPS).
 *
 * State is held in this process only: each instance enforces its own limit and counts reset on
 * restart. It complements, and never replaces, the persistent per-account lockout. A shared or
 * gateway-level limiter is required when more than one instance serves traffic.
 *
 * When the table is full of live windows, the oldest window is dropped to admit the new client:
 * refusing every new client instead would let a flood of addresses lock everyone out.
 */
export function createRateLimiter({
  max,
  windowMs,
  now = Date.now,
  maxClients = MAX_TRACKED_CLIENTS,
}) {
  const clients = new Map();

  function prune(current) {
    for (const [key, entry] of clients) {
      if (entry.resetAt <= current) clients.delete(key);
    }
  }

  return function rateLimit(req, res, next) {
    const current = now();
    const key = clientKey(req.ip);

    let entry = clients.get(key);
    if (!entry || entry.resetAt <= current) {
      clients.delete(key);
      if (clients.size >= maxClients) prune(current);
      // Map order is insertion order, so the first key holds the oldest window.
      while (clients.size >= maxClients) clients.delete(clients.keys().next().value);
      entry = { count: 0, resetAt: current + windowMs };
      clients.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      if (entry.count === max + 1) {
        logger.warn({ path: req.path, correlationId: req.id }, 'Rate limit exceeded');
      }
      return next(rateLimited(res, entry.resetAt - current));
    }
    next();
  };
}

function rateLimited(res, retryAfterMs) {
  res.set('Retry-After', String(Math.max(1, Math.ceil(retryAfterMs / 1000))));
  return new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.');
}
