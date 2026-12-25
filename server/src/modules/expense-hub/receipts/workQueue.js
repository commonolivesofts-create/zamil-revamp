import { EhError } from '../expenseHub.errors.js';

/** Rejects after `ms`. The work itself is not stopped: the caller ends its worker. */
export function withTimeout(promise, ms, message) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * Runs one task at a time and refuses new ones when too many wait. Reading a receipt decodes
 * pictures of up to 64 megapixels, so several at once would take the API's memory and CPU.
 */
export class WorkQueue {
  maxWaiting;
  size = 0;
  tail = Promise.resolve();
  constructor({ maxWaiting = 10 } = {}) {
    this.maxWaiting = maxWaiting;
  }

  async run(task) {
    if (this.size > this.maxWaiting) {
      throw new EhError(
        'RATE_LIMITED',
        'Many receipts are being read right now. Please try again in a minute.',
      );
    }
    this.size += 1;
    const result = this.tail.then(task);
    this.tail = result.catch(() => {});
    try {
      return await result;
    } finally {
      this.size -= 1;
    }
  }
}
