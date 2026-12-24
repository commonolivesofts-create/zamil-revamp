// Implements: D-33 run modes (TRD §10).

export const DATA_MODES = ['memory', 'oracle'];

export const FUSION_MODES = ['mock', 'live'];

export const NOTIFY_TRANSPORTS = ['outbox', 'smtp'];

export const APP_ENVS = ['development', 'test', 'production'];

/** Header required on every mutating request (TRD §5 CSRF). */
export const CSRF_HEADER = 'X-Requested-With';
export const CSRF_HEADER_VALUE = 'ExpenseHub';
