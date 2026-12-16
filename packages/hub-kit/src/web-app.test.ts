import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  cacheControlFor,
  inlineScriptHashes,
  isSourceMap,
  originOf,
  pageCsp,
  webAppHandlers,
  type StaticOptions,
  type WebHandler,
  type WebRequest,
} from './web-app.ts';

const INLINE = "document.documentElement.dataset.theme='dark';";
const sha = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;

const dist = mkdtempSync(path.join(tmpdir(), 'hub-kit-dist-'));
mkdirSync(path.join(dist, 'assets'));
writeFileSync(
  path.join(dist, 'index.html'),
  `<!doctype html><html><head><script>${INLINE}</script><script type="module" src="/assets/index-AbC123xy.js"></script></head><body></body></html>`,
);
after(() => rmSync(dist, { recursive: true, force: true }));

function fakeRes() {
  const res = {
    headers: {} as Record<string, string>,
    code: 0,
    body: undefined as Buffer | undefined,
    ended: false,
    setHeader(name: string, value: string) {
      res.headers[name.toLowerCase()] = value;
      return res;
    },
    status(code: number) {
      res.code = code;
      return res;
    },
    send(body: Buffer) {
      res.body = body;
      return res;
    },
    end() {
      res.ended = true;
      return res;
    },
  };
  return res;
}

function req(p: string, extra: Partial<WebRequest> = {}): WebRequest {
  return { method: 'GET', path: p, secure: false, headers: { accept: 'text/html,*/*' }, ...extra };
}

function run(handlers: WebHandler[], r: WebRequest) {
  const res = fakeRes();
  let reachedEnd = false;
  const step = (i: number) => {
    if (i === handlers.length) {
      reachedEnd = true;
      return;
    }
    handlers[i]!(r, res, () => step(i + 1));
  };
  step(0);
  return { res, reachedEnd };
}

describe('cacheControlFor', () => {
  it('caches hashed assets for a year and revalidates the page', () => {
    assert.equal(cacheControlFor('assets/index-AbC123xy.js'), 'public, max-age=31536000, immutable');
    assert.equal(cacheControlFor(path.join('assets', 'x.css')), 'public, max-age=31536000, immutable');
    assert.equal(cacheControlFor('index.html'), 'no-cache');
    assert.equal(cacheControlFor('favicon.svg'), 'public, max-age=3600');
    assert.equal(cacheControlFor('orvexa/assets/css/tailwind.css'), 'public, max-age=3600');
  });
});

describe('inlineScriptHashes / pageCsp', () => {
  it('hashes inline scripts only', () => {
    const html = `<script>${INLINE}</script><script src="/a.js"></script><script type="module" src="/b.js"></script>`;
    assert.deepEqual(inlineScriptHashes(html), [sha(INLINE)]);
  });

  it('allows only self and the hashes for scripts; upgrades only over HTTPS', () => {
    const csp = pageCsp({ scriptHashes: [sha(INLINE)], connectSrc: ['https://zamil.example'], secure: false });
    assert.match(csp, new RegExp(`script-src 'self' ${sha(INLINE).replace(/[+/]/g, '\\$&')}(;|$)`));
    assert.match(csp, /connect-src 'self' https:\/\/zamil\.example;/);
    assert.doesNotMatch(csp, /unsafe-eval|script-src[^;]*unsafe-inline/);
    assert.doesNotMatch(csp, /upgrade-insecure-requests/);
    assert.match(pageCsp({ scriptHashes: [], secure: true }), /upgrade-insecure-requests$/);
  });

  it('originOf keeps absolute origins only', () => {
    assert.equal(originOf('https://zamil.example/login?x=1'), 'https://zamil.example');
    assert.equal(originOf('/login'), undefined);
    assert.equal(originOf(''), undefined);
    assert.equal(originOf(undefined), undefined);
  });
});

describe('isSourceMap', () => {
  it('sees through encoding and Windows path tricks', () => {
    for (const p of [
      '/assets/a.js.map',
      '/assets/a.js.MAP',
      '/assets/a.js.%6Dap',
      '/assets/a.js%2Emap',
      '/assets/a.js.map.',
      '/assets/a.js.map::$DATA',
      '/assets/a.js.map/',
      '/assets/%E0%A4%A.js',
    ]) {
      assert.equal(isSourceMap(p), true, p);
    }
    for (const p of ['/assets/a.js', '/assets/sitemap.xml', '/maps/route', '/assets/a.mapper.js']) {
      assert.equal(isSourceMap(p), false, p);
    }
  });
});

describe('webAppHandlers', () => {
  const served: string[] = [];
  let staticOptions: StaticOptions | undefined;
  const serveStatic = (root: string, options: StaticOptions): WebHandler => {
    staticOptions = options;
    return (r, res, next) => {
      if (r.path === '/assets/index-AbC123xy.js') {
        served.push(r.path);
        options.setHeaders(res, path.join(root, 'assets', 'index-AbC123xy.js'));
        res.status(200).end();
        return;
      }
      next();
    };
  };
  const handlers = webAppHandlers({ dist, serveStatic, connectSrc: ['https://zamil.example'] })!;

  it('returns null when there is no build', () => {
    assert.equal(webAppHandlers({ dist: path.join(dist, 'missing'), serveStatic }), null);
  });

  it('configures express.static without index, redirects or dotfiles', () => {
    assert.equal(staticOptions?.index, false);
    assert.equal(staticOptions?.redirect, false);
    assert.equal(staticOptions?.dotfiles, 'ignore');
  });

  it('serves hashed assets with the immutable policy', () => {
    const { res } = run(handlers, req('/assets/index-AbC123xy.js', { headers: { accept: '*/*' } }));
    assert.deepEqual(served, ['/assets/index-AbC123xy.js']);
    assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable');
  });

  it('answers client routes with index.html, no-cache and a hashed CSP', () => {
    const { res, reachedEnd } = run(handlers, req('/reports/42'));
    assert.equal(reachedEnd, false);
    assert.equal(res.code, 200);
    assert.equal(res.headers['cache-control'], 'no-cache');
    assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
    assert.ok(res.headers['content-security-policy']?.includes(sha(INLINE)));
    assert.ok(res.body?.toString().includes('<!doctype html>'));
  });

  it('never answers API paths, source maps, writes or non-HTML requests with the page', () => {
    for (const r of [
      req('/api/v1/nope'),
      req('/api'),
      req('/assets/index-AbC123xy.js.map', { headers: { accept: '*/*' } }),
      req('/assets/index-AbC123xy.js.map'),
      req('/reports', { method: 'POST' }),
      req('/missing.js', { headers: { accept: '*/*' } }),
    ]) {
      const { res, reachedEnd } = run(handlers, r);
      assert.equal(reachedEnd, true, `${r.method} ${r.path} should reach the 404 handler`);
      assert.equal(res.body, undefined);
    }
  });

  it('answers HEAD with headers only', () => {
    const { res } = run(handlers, req('/', { method: 'HEAD' }));
    assert.equal(res.code, 200);
    assert.equal(res.ended, true);
    assert.equal(res.body, undefined);
  });
});
