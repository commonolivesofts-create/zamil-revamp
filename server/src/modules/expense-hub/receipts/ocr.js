// Implements: FR-CAP-03, D-29 pluggable OCR, OQ-23 proposal — Tesseract.js running on the server
// with the English model shipped in node_modules (no receipt or request leaves the server).
import { createRequire } from 'node:module';
import path from 'node:path';
import { createWorker } from 'tesseract.js';
import { withTimeout } from './workQueue.js';

const OCR_TIMEOUT_MS = 30_000;

export class NoOcr {
  name = 'none';
  async recognize() {
    return '';
  }
  async close() {}
}

export class TesseractOcr {
  name = 'tesseract';
  worker;
  timeoutMs;
  constructor({ timeoutMs = OCR_TIMEOUT_MS } = {}) {
    this.timeoutMs = timeoutMs;
  }

  async start() {
    const require = createRequire(import.meta.url);
    const langPath = path.join(
      path.dirname(require.resolve('@tesseract.js-data/eng/package.json')),
      '4.0.0_best_int',
    );
    const worker = await createWorker('eng', 1, {
      langPath,
      cacheMethod: 'none',
      gzip: true,
      // Without a handler Tesseract.js throws from its message event, which ends the whole server.
      // The failed call is rejected as well, so nothing is lost here.
      errorHandler: () => {},
    });
    // A crashed worker thread: an 'error' event nobody listens to would end the server too.
    worker.worker.on('error', () => this.stop());
    return worker;
  }

  async recognize(png) {
    const running = (this.worker ??= this.start());
    try {
      const read = running.then((worker) => worker.recognize(png));
      const { data } = await withTimeout(read, this.timeoutMs, 'OCR took too long');
      return data.text;
    } catch (error) {
      // The next receipt gets a new worker: this one may be stuck or may never have started.
      this.stop();
      throw error instanceof Error ? error : new Error(String(error));
    }
  }

  /** Forgets the current worker and ends its thread without waiting for it. */
  stop() {
    const { worker } = this;
    this.worker = undefined;
    void worker?.then((w) => w.terminate()).catch(() => {});
  }

  async close() {
    const { worker } = this;
    this.worker = undefined;
    if (worker) await (await worker).terminate();
  }
}

export function createOcr(provider) {
  return provider === 'tesseract' ? new TesseractOcr() : new NoOcr();
}
