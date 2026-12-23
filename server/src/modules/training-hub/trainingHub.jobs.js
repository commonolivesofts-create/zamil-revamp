// TrainingHub background jobs (ported from the hub's jobs.ts): the nightly Fusion employee sync
// and approval reminders. Run them on one instance only (TRAINING_HUB_JOBS_ENABLED).
import { riyadhDate, systemClock } from './domain/context.js';
import { syncEmployees } from './integrations/fusion/sync.js';

export const JOB_INTERVAL_MS = 5 * 60_000;

/**
 * Starts the 5-minute (unref'd) tick. Returns a stop function.
 * @param {object} deps
 * @param {object} deps.store TrainingHub store
 * @param {{ fusion: object }} deps.config the trainingHub config block
 * @param {{ fetchEmployees: Function }} deps.source employee source for the configured mode
 * @param {(ctx) => Promise<number>} [deps.sendReminders] approval reminders (requests slice)
 * @param {object} [deps.log]
 * @param {Function} [deps.clock]
 * @param {{ setInterval, clearInterval }} [deps.timers] injectable for tests
 */
export function startTrainingHubJobs({
  store,
  config,
  source,
  sendReminders,
  log,
  clock = systemClock,
  timers = globalThis,
}) {
  let lastSyncDay = '';
  let lastReminderHour = '';
  const ctx = () => ({ store, clock, log, actor: null, permissions: Object.freeze([]) });

  const tick = async () => {
    const now = clock();
    const riyadhHour = (now.getUTCHours() + 3) % 24;
    const day = riyadhDate(now);
    try {
      if (riyadhHour === config.fusion.syncHour && lastSyncDay !== day) {
        lastSyncDay = day;
        const r = await syncEmployees(ctx(), source, { maxDrop: config.fusion.maxDrop });
        log?.info({ status: r.statusCode }, `TrainingHub nightly employee sync: ${r.message}`);
      }
      const hourKey = `${day}T${riyadhHour}`;
      if (
        sendReminders &&
        riyadhHour >= 8 &&
        riyadhHour <= 17 &&
        riyadhHour % 3 === 2 &&
        lastReminderHour !== hourKey
      ) {
        lastReminderHour = hourKey;
        const n = await sendReminders(ctx());
        if (n) log?.info(`TrainingHub sent ${n} approval reminder(s)`);
      }
    } catch (error) {
      log?.error({ err: error }, 'TrainingHub background job failed');
    }
  };

  const timer = timers.setInterval(() => void tick(), JOB_INTERVAL_MS);
  timer?.unref?.();
  const stop = () => timers.clearInterval(timer);
  stop.tick = tick;
  return stop;
}
