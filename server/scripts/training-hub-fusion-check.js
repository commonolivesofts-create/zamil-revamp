// npm run fusion:training-hub-check
// Runs the Training Hub employee reports in Fusion (read-only; nothing is written anywhere) and
// prints what answered: row count and column names, never a row, a user name or a password.
import { pathToFileURL } from 'node:url';

/** One line per report; `ok` when at least one gives usable employees. */
export async function checkEmployeeReports(fusion, { now = new Date(), run } = {}) {
  const missing = ['baseUrl', 'user', 'password'].filter((key) => !fusion[key]);
  if (missing.length) {
    return { ok: false, lines: [`Not set in the server configuration: ${missing.join(', ')}`] };
  }
  const connection = {
    baseUrl: fusion.baseUrl,
    user: fusion.user,
    password: fusion.password,
    timeoutMs: 60_000,
  };
  const reports = [...new Set([fusion.employeeReport, fusion.employeeReportFallback])].filter(
    Boolean,
  );
  // Loaded only now, so that a configuration problem is reported in plain words below.
  const { riyadhDate } = await import('../src/modules/training-hub/domain/context.js');
  const { runBipReport } = await import('../src/modules/training-hub/integrations/fusion/bip.js');
  const { mapEmployeeRow } =
    await import('../src/modules/training-hub/integrations/fusion/employees.js');
  const lines = [];
  let ok = false;
  for (const report of reports) {
    try {
      const { body } = await (run ?? runBipReport)(connection, report, {
        P_AS_OF_DATE: riyadhDate(now),
      });
      const usable = body.filter(mapEmployeeRow).length;
      ok ||= usable > 0;
      lines.push(
        `${report}: ${body.length} rows, ${usable} usable; columns ${Object.keys(body[0] ?? {}).join(', ') || '(none)'}`,
      );
    } catch (error) {
      // A FusionError carries no credentials; anything else is named only.
      lines.push(`${report}: ${error?.name === 'FusionError' ? error.message : 'failed'}`);
    }
  }
  return { ok, lines };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { describeStartupError } = await import('./lib/safeErrors.js');
  try {
    const { config } = await import('../src/config/index.js');
    const { fusion } = config.trainingHub;
    console.log(`Training Hub reads employees in ${fusion.mode} mode.`);
    const { ok, lines } = await checkEmployeeReports(fusion);
    console.log(lines.map((line) => `  ${line}`).join('\n'));
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error(describeStartupError(error));
    process.exitCode = 2;
  }
}
