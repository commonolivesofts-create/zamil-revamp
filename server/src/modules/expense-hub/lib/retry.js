export const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** First attempt, then one retry per entry in delaysMs (waiting that long before it). */
export async function withRetry(fn, options) {
  const sleep = options.sleep ?? realSleep;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return { ok: true, value: await fn(), retries: attempt };
    } catch (error) {
      const delay = options.delaysMs[attempt];
      if (delay === undefined || !options.isRetryable(error)) {
        return { ok: false, error, retries: attempt };
      }
      await sleep(delay);
    }
  }
}
