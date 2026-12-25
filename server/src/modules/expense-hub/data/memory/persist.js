// The demo data file: atomic save (temp file + rename) and validated load.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { SCHEMA_VERSION, TABLES } from './state.js';

export class DataFileError extends Error {
  constructor(file, reason) {
    super(`${reason} (${file}). Delete it to start again from seed data.`);
    this.name = 'DataFileError';
  }
}

export function loadState(file) {
  if (!existsSync(file)) return undefined;
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new DataFileError(file, 'The dev data file is not valid JSON');
  }
  const state = parsed;
  if (state?.schemaVersion !== SCHEMA_VERSION || typeof state.tables !== 'object') {
    throw new DataFileError(file, `The dev data file is not schema version ${SCHEMA_VERSION}`);
  }
  // Tables added since the file was written start empty; tables that no longer exist are dropped.
  const tables = Object.fromEntries(
    Object.keys(TABLES).map((name) => [name, state.tables[name] ?? {}]),
  );
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: state.createdAt ?? new Date().toISOString(),
    sequences: state.sequences ?? {},
    tables,
  };
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Writes the whole state atomically; a crash never leaves a half-written file. */
export function saveState(file, state) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(state), 'utf8');
  // Windows: antivirus or an open editor can briefly lock the target; retry a few times.
  for (let attempt = 1; ; attempt += 1) {
    try {
      renameSync(tmp, file);
      return;
    } catch (err) {
      if (attempt >= 5) {
        rmSync(tmp, { force: true });
        throw err;
      }
      sleepSync(20 * attempt);
    }
  }
}
