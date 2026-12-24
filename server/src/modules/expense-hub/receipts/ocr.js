// Implements: FR-CAP-03, D-29 pluggable OCR, OQ-23 proposal — Tesseract.js running on the server
// with the English model shipped in node_modules (no receipt or request leaves the server).
import { createRequire } from 'node:module';
import path from 'node:path';
import { createWorker } from 'tesseract.js';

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

  start() {
    const require = createRequire(import.meta.url);
    const langPath = path.join(
      path.dirname(require.resolve('@tesseract.js-data/eng/package.json')),
      '4.0.0_best_int',
    );
    return createWorker('eng', 1, { langPath, cacheMethod: 'none', gzip: true });
  }

  async recognize(png) {
    this.worker ??= this.start();
    const worker = await this.worker;
    const { data } = await worker.recognize(png);
    return data.text;
  }

  async close() {
    if (this.worker) await (await this.worker).terminate();
    this.worker = undefined;
  }
}

export function createOcr(provider) {
  return provider === 'tesseract' ? new TesseractOcr() : new NoOcr();
}
