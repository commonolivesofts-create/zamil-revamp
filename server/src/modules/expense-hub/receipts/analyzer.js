// Renders the receipt and looks for its QR code in a worker thread. pdf.js and jsQR are plain
// JavaScript loops over content the user supplied: in the main thread a crafted file would freeze
// the whole API, and a timeout could not even fire.
import { Worker } from 'node:worker_threads';
import { withTimeout } from './workQueue.js';

const ANALYSIS_TIMEOUT_MS = 30_000;

export class ReceiptAnalyzer {
  worker;
  timeoutMs;
  constructor({ timeoutMs = ANALYSIS_TIMEOUT_MS } = {}) {
    this.timeoutMs = timeoutMs;
  }

  start() {
    const worker = new Worker(new URL('./analysis.worker.js', import.meta.url), {
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    });
    // Idle crashes only drop the worker; a crash during a job is reported by analyze().
    worker.on('error', () => this.forget(worker));
    worker.on('exit', () => this.forget(worker));
    return worker;
  }

  forget(worker) {
    if (this.worker === worker) this.worker = undefined;
  }

  /**
   * One call at a time (the service queues them).
   * @returns {Promise<{ png: Buffer|null, qrText: string|null }>}
   */
  async analyze(buffer, mime) {
    const worker = (this.worker ??= this.start());
    worker.ref();
    let settle;
    const answer = new Promise((resolve, reject) => {
      settle = {
        message: resolve,
        error: reject,
        exit: () => reject(new Error('The receipt reader stopped')),
      };
    });
    for (const [event, listener] of Object.entries(settle)) worker.once(event, listener);
    try {
      worker.postMessage({ buffer, mime });
      const { png, qrText } = await withTimeout(
        answer,
        this.timeoutMs,
        'Reading the receipt took too long',
      );
      worker.unref();
      return { png: png && Buffer.from(png), qrText };
    } catch (error) {
      this.forget(worker);
      void worker.terminate();
      throw error;
    } finally {
      for (const [event, listener] of Object.entries(settle)) worker.off(event, listener);
    }
  }

  async close() {
    await this.worker?.terminate();
  }
}
