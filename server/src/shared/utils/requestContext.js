import { AsyncLocalStorage } from 'node:async_hooks';
import { AppError } from '../errors/AppError.js';

const requestSignalStorage = new AsyncLocalStorage();

/** Creates a canonical 499 error indicating the HTTP client disconnected before completion. */
export function createClientAbortedError(cause) {
  return new AppError(
    499,
    'CLIENT_CLOSED_REQUEST',
    'Request cancelled because the client disconnected',
    undefined,
    cause ? { cause } : undefined,
  );
}

/** Runs `callback` within a request-scoped `AbortSignal` context. */
export function runWithRequestSignal(signal, callback) {
  return requestSignalStorage.run(signal, callback);
}

/** Returns the active HTTP request's `AbortSignal`, or `undefined` outside an HTTP request. */
export function getRequestSignal() {
  return requestSignalStorage.getStore();
}

/** Throws `CLIENT_CLOSED_REQUEST` (499) immediately if `signal` is already aborted. */
export function throwIfAborted(signal = getRequestSignal()) {
  if (signal?.aborted) {
    throw createClientAbortedError(signal.reason);
  }
}
