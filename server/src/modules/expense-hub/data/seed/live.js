import { APPROVAL_RULES, AUDIT_RULES, expenseType, SYSTEM_OPTIONS } from './setup-data.js';

const SYSTEM = { actorId: null };

/** OQ-32 (23 Oct 2026): Finance's expense accounts. Limits stay open (none) for now. */
export const LIVE_EXPENSE_ACCOUNTS = [
  '55101',
  '55102',
  '55103',
  '55104',
  '55105',
  '55106',
  '55107',
  '55108',
  '55109',
  '55110',
  '55111',
  '55112',
  '55113',
  '55114',
  '55116',
  '55201',
  '55202',
  '55203',
  '55204',
  '55205',
  '55206',
  '55207',
];

const ICONS = [
  [/air|ticket|flight|travel/i, 'plane'],
  [/hotel|accommodation|lodging/i, 'bed-double'],
  [/meal|food|entertain|hospitality/i, 'utensils'],
  [/fuel|petrol/i, 'fuel'],
  [/car|vehicle|transport|taxi/i, 'car'],
  [/phone|mobile|telecom|communication/i, 'smartphone'],
  [/internet|wifi/i, 'wifi'],
  [/training|course|education|seminar/i, 'graduation-cap'],
  [/gift|donation/i, 'gift'],
];
const iconFor = (name) => ICONS.find(([re]) => re.test(name))?.[1] ?? 'briefcase';

/** What seedLiveSetup() loads, by repository. */
export const SETUP_ROWS = {
  systemOptions: SYSTEM_OPTIONS,
  approvalRules: APPROVAL_RULES,
  auditRules: AUDIT_RULES,
};

/** Options, approval rules and audit rules only — no demo people, no demo master data. */
export async function seedLiveSetup(data) {
  await data.withTransaction(async (r) => {
    if ((await r.systemOptions.list()).length > 0) return;
    for (const [repo, rows] of Object.entries(SETUP_ROWS)) {
      for (const row of rows) await r[repo].insert(row, SYSTEM);
    }
  });
}

async function createExpenseTypes(r) {
  if ((await r.expenseTypes.list()).length > 0) return 0;
  const accounts = new Map(
    (await r.coaValues.listBySegment('ACCOUNT')).map((v) => [v.value, v.description]),
  );
  let sortOrder = 10;
  for (const account of LIVE_EXPENSE_ACCOUNTS) {
    const name = (accounts.get(account) || `Account ${account}`).slice(0, 80);
    await r.expenseTypes.insert(
      expenseType({
        typeCode: `ACC_${account}`,
        name,
        naturalAccount: account,
        icon: iconFor(name),
        sortOrder,
        isPlaceholder: 'N',
      }),
      SYSTEM,
    );
    sortOrder += 10;
  }
  return LIVE_EXPENSE_ACCOUNTS.length;
}

/** Idempotent: does nothing once employees exist. */
export async function bootstrapLive(deps) {
  const { data, jobs, logger } = deps;
  if ((await data.read((r) => r.employees.count())) > 0) return;

  await seedLiveSetup(data);
  for (const job of ['sync-hcm', 'sync-coa', 'sync-trips-quickpays', 'sync-rates']) {
    const run = await jobs.run(job);
    logger.info(
      { job, status: run.status, rowsRead: run.rowsRead, error: run.errorText ?? undefined },
      'live bootstrap sync',
    );
  }

  await data.withTransaction(async (r) => {
    const types = await createExpenseTypes(r);
    const employees = (await r.employees.list()).filter((e) => e.active === 'Y');
    logger.info(
      { employees: employees.length, expenseTypes: types },
      'live bootstrap done — grant EXPENSE_HUB roles in Security Administration; set approval roles and business-unit scope in Setup',
    );
  });
}
