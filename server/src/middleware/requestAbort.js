import { runWithRequestSignal } from '../shared/utils/requestContext.js';

/**
 * Tracks premature HTTP client disconnections (`close` before `finish`) and propagates an
 * `AbortSignal` to downstream async/database work without treating normal completion as abort.
 */
export function requestAbortMiddleware(req, res, next) {
  const controller = new AbortController();
  req.abortSignal = controller.signal;

  const cleanup = () => {
    res.removeListener('close', onClose);
    res.removeListener('finish', onFinish);
  };

  const onFinish = () => {
    cleanup();
  };

  const onClose = () => {
    cleanup();
    if (!res.writableFinished && !controller.signal.aborted) {
      controller.abort(new Error('Client disconnected before response finished'));
    }
  };

  res.once('finish', onFinish);
  res.once('close', onClose);

  runWithRequestSignal(controller.signal, () => next());
}
