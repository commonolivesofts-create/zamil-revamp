// Guards for operator scripts that write: they run only against the approved TEST database.
import { APPROVED_TARGETS } from './rbacRegistration.js';

export class TargetRefused extends Error {
  name = 'TargetRefused';
}

/**
 * The flags given, after checking that `--target=TEST` is one of them and none is unknown.
 * @param {string[]} argv
 * @param {string[]} [allowed] flags without a value, e.g. ['--apply']
 */
export function parseTestTarget(argv, allowed = []) {
  const unknown = argv.filter((arg) => arg !== '--target=TEST' && !allowed.includes(arg));
  if (unknown.length) throw new TargetRefused(`unknown argument ${unknown[0]}`);
  if (!argv.includes('--target=TEST')) throw new TargetRefused('--target=TEST is required');
  return new Set(argv);
}

/** What the database says it is, not what the configuration calls it. */
export async function assertTestDatabase(connection, env) {
  if (env === 'production') throw new TargetRefused('NODE_ENV is production');
  const { rows } = await connection.execute(`SELECT SYS_CONTEXT('USERENV', 'DB_NAME') FROM dual`);
  const [[name]] = rows;
  if (name !== APPROVED_TARGETS.TEST.dbName) {
    throw new TargetRefused(`the connected database is not TEST (DB_NAME ${name})`);
  }
  return name;
}
