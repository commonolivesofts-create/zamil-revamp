// The EH_* tables as the Oracle repositories use them: entity property -> column and type. Every
// table and column name in the generated SQL comes from here (checked against the DDL in
// database-changes/20261224_expensehub_tables by tests/expense-hub/data-oracle.test.js).
//
// Types: num | str | date ('YYYY-MM-DD') | ts (UTC ISO string) | sar (integer halalas, stored as
// NUMBER(14,2) riyals) | dec8 / dec4 (exact decimal string) | json | clob. `text` is a string that
// is never null for the services: Oracle stores '' as NULL, so NULL reads back as ''.

const snake = (prop) => prop.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** `level` is reserved in Oracle SQL and `at` in PL/SQL; `interface` is a PL/SQL keyword. */
const COLUMN_NAMES = { level: 'violation_level', at: 'event_at', interface: 'interface_code' };

const AUDIT = {
  createdAt: 'ts',
  createdBy: 'num',
  updatedAt: 'ts',
  updatedBy: 'num',
  version: 'num',
};

function table(name, { key, identity = null, versioned = false, reference = false }, columns) {
  const all = versioned ? { ...columns, ...AUDIT } : columns;
  return Object.freeze({
    table: name,
    key: Object.freeze([key].flat()),
    identity,
    versioned,
    // Mirror and type rows: read once per transaction or read() however often they are asked for.
    reference,
    columns: Object.freeze(
      Object.fromEntries(
        Object.entries(all).map(([prop, type]) => [
          prop,
          Object.freeze({ name: COLUMN_NAMES[prop] ?? snake(prop), type }),
        ]),
      ),
    ),
  });
}

const mirror = (key) => ({ key, reference: true });
const entity = (key) => ({ key, identity: key, versioned: true });
const log = (key) => ({ key, identity: key });

export const SCHEMA = Object.freeze({
  // ─── Fusion mirrors ───────────────────────────────────────────────────────
  employees: table('EH_EMPLOYEES', mirror('personId'), {
    personId: 'num',
    personNumber: 'str',
    fullName: 'str',
    fullNameAr: 'str',
    email: 'str',
    mobile: 'str',
    assignmentId: 'num',
    businessUnit: 'str',
    jobName: 'str',
    locationCode: 'str',
    costCenter: 'str',
    supervisorId: 'num',
    defaultExpenseAccount: 'str',
    payeeOk: 'str',
    supplierNumber: 'str',
    supplierSite: 'str',
    active: 'str',
    syncedAt: 'ts',
  }),
  coaValues: table('EH_COA_VALUES', mirror(['segment', 'value']), {
    segment: 'str',
    value: 'str',
    description: 'text',
    enabled: 'str',
    startDate: 'date',
    endDate: 'date',
    syncedAt: 'ts',
  }),
  businessTrips: table('EH_BUSINESS_TRIPS', mirror('tripId'), {
    tripId: 'num',
    personId: 'num',
    absenceType: 'str',
    startDate: 'date',
    endDate: 'date',
    days: 'num',
    destination: 'str',
    approvalStatus: 'str',
    syncedAt: 'ts',
  }),
  quickPays: table('EH_QUICK_PAYS', log('quickPayId'), {
    quickPayId: 'num',
    payrollActionId: 'num',
    runResultId: 'num',
    personId: 'num',
    elementName: 'str',
    amountSar: 'sar',
    effectiveDate: 'date',
    businessUnit: 'str',
    syncedAt: 'ts',
  }),
  rates: table('EH_RATES', mirror(['fromCcy', 'toCcy', 'rateType', 'rateDate']), {
    fromCcy: 'str',
    toCcy: 'str',
    rateType: 'str',
    rateDate: 'date',
    rate: 'dec8',
    syncedAt: 'ts',
  }),

  // ─── Setup ────────────────────────────────────────────────────────────────
  expenseTypes: table(
    'EH_EXPENSE_TYPES',
    { ...entity('typeId'), reference: true },
    {
      typeId: 'num',
      typeCode: 'str',
      name: 'str',
      nameAr: 'str',
      category: 'str',
      naturalAccount: 'str',
      defaultLimitSar: 'sar',
      limitAction: 'str',
      receiptOverSar: 'sar',
      justificationReq: 'str',
      attendeesReq: 'str',
      vatEligible: 'str',
      unit: 'str',
      unitRateSar: 'dec4',
      icon: 'str',
      sortOrder: 'num',
      isPlaceholder: 'str',
      active: 'str',
    },
  ),
  systemOptions: table(
    'EH_SYSTEM_OPTIONS',
    { key: ['optionKey', 'businessUnit'], versioned: true },
    {
      optionKey: 'str',
      businessUnit: 'str',
      optionValue: 'text',
      valueType: 'str',
      description: 'str',
    },
  ),
  auditRules: table(
    'EH_AUDIT_RULES',
    { key: 'ruleCode', versioned: true },
    { ruleCode: 'str', paramNumber: 'num', active: 'str' },
  ),

  // ─── Claims ───────────────────────────────────────────────────────────────
  reports: table('EH_REPORTS', entity('reportId'), {
    reportId: 'num',
    reportNumber: 'str',
    personId: 'num',
    businessUnit: 'str',
    purpose: 'str',
    reportDate: 'date',
    status: 'str',
    totalSar: 'sar',
    cashSar: 'sar',
    cardSar: 'sar',
    vatSar: 'sar',
    advanceAppliedSar: 'sar',
    netPayableSar: 'sar',
    auditSelected: 'str',
    infoRequested: 'str',
    submittedAt: 'ts',
    approvedAt: 'ts',
    releasedAt: 'ts',
    fusionInvoiceId: 'num',
    fusionInvoiceNum: 'str',
    fusionStatus: 'str',
    paymentRef: 'str',
    paidAt: 'ts',
    syncError: 'str',
    source: 'str',
  }),
  expenses: table('EH_EXPENSES', entity('expenseId'), {
    expenseId: 'num',
    personId: 'num',
    reportId: 'num',
    lineNo: 'num',
    expenseDate: 'date',
    typeId: 'num',
    merchant: 'str',
    description: 'str',
    attendees: 'str',
    justification: 'str',
    quantity: 'num',
    unitRateSar: 'dec4',
    amount: 'sar',
    currency: 'str',
    fxRate: 'dec8',
    fxRateDate: 'date',
    amountSar: 'sar',
    vatSar: 'sar',
    netSar: 'sar',
    approvedAmountSar: 'sar',
    adjustmentReason: 'str',
    taxInvoice: 'str',
    receiptRequired: 'str',
    receiptAttached: 'str',
    chargeAccount: 'str',
    costCenter: 'str',
    tripId: 'num',
    quickPayId: 'num',
    source: 'str',
    cardTxnId: 'num',
    receiptHash: 'str',
    policyLevel: 'str',
  }),
  policyViolations: table('EH_POLICY_VIOLATIONS', log('violationId'), {
    violationId: 'num',
    expenseId: 'num',
    ruleCode: 'str',
    level: 'str',
    message: 'str',
    createdAt: 'ts',
  }),
  receipts: table('EH_RECEIPTS', entity('receiptId'), {
    receiptId: 'num',
    expenseId: 'num',
    personId: 'num',
    filePath: 'str',
    originalName: 'str',
    mime: 'str',
    sizeBytes: 'num',
    sha256: 'str',
    ocrJson: 'json',
    qrJson: 'json',
    qrValid: 'str',
    qrErrors: 'str',
    verifiedByAuditor: 'str',
    source: 'str',
  }),
  audits: table('EH_AUDIT', entity('auditId'), {
    auditId: 'num',
    reportId: 'num',
    reasons: 'json',
    auditorId: 'num',
    outcome: 'str',
    notes: 'str',
    actedAt: 'ts',
  }),

  // ─── Finance ──────────────────────────────────────────────────────────────
  quickPayInvoices: table('EH_QUICK_PAY_INVOICES', entity('qpInvoiceId'), {
    qpInvoiceId: 'num',
    quickPayId: 'num',
    status: 'str',
    invoiceNumber: 'str',
    fusionInvoiceId: 'num',
    fusionStatus: 'str',
    paymentRef: 'str',
    paidAt: 'ts',
    syncError: 'str',
    excludedReason: 'str',
    requestedBy: 'num',
  }),
  advances: table('EH_ADVANCES', entity('advanceId'), {
    advanceId: 'num',
    advanceNumber: 'str',
    personId: 'num',
    businessUnit: 'str',
    purpose: 'str',
    amountSar: 'sar',
    appliedSar: 'sar',
    refundedSar: 'sar',
    status: 'str',
    approverId: 'num',
    approvedAt: 'ts',
    disbursedBy: 'num',
    disbursedAt: 'ts',
    voucherNo: 'str',
    fusionRef: 'str',
  }),
  advanceApplications: table('EH_ADVANCE_APPLICATIONS', log('applicationId'), {
    applicationId: 'num',
    advanceId: 'num',
    reportId: 'num',
    amountSar: 'sar',
    appliedAt: 'ts',
  }),
  cardTransactions: table('EH_CARD_TRANSACTIONS', log('txnId'), {
    txnId: 'num',
    cardLast4: 'str',
    personId: 'num',
    txnDate: 'date',
    postingDate: 'date',
    merchant: 'str',
    mcc: 'str',
    amount: 'sar',
    currency: 'str',
    amountSar: 'sar',
    status: 'str',
    fileName: 'str',
    fileLine: 'num',
  }),

  // ─── History and operations ───────────────────────────────────────────────
  reportHistory: table('EH_REPORT_HISTORY', log('historyId'), {
    historyId: 'num',
    entityType: 'str',
    entityId: 'num',
    at: 'ts',
    actorId: 'num',
    action: 'str',
    fromStatus: 'str',
    toStatus: 'str',
    detail: 'json',
  }),
  setupHistory: table('EH_SETUP_HISTORY', log('id'), {
    id: 'num',
    tableName: 'str',
    rowKey: 'str',
    at: 'ts',
    actorId: 'num',
    oldJson: 'json',
    newJson: 'json',
  }),
  integrationLog: table('EH_INTEGRATION_LOG', log('logId'), {
    logId: 'num',
    interface: 'str',
    direction: 'str',
    refType: 'str',
    refId: 'str',
    httpMethod: 'str',
    url: 'str',
    request: 'json',
    response: 'clob',
    httpStatus: 'num',
    status: 'str',
    retries: 'num',
    durationMs: 'num',
    at: 'ts',
  }),
  jobRuns: table('EH_JOB_RUNS', log('runId'), {
    runId: 'num',
    jobName: 'str',
    startedAt: 'ts',
    endedAt: 'ts',
    status: 'str',
    rowsRead: 'num',
    rowsChanged: 'num',
    errorText: 'str',
  }),
  notifications: table('EH_NOTIFICATIONS', log('notificationId'), {
    notificationId: 'num',
    channel: 'str',
    recipientId: 'num',
    templateCode: 'str',
    payload: 'json',
    status: 'str',
    attempts: 'num',
    sentAt: 'ts',
    errorText: 'str',
    createdAt: 'ts',
  }),
  locks: table('EH_LOCKS', { key: 'lockKey' }, { lockKey: 'str', holder: 'str', claimedAt: 'ts' }),
  sequences: table('EH_DOC_SEQUENCES', { key: 'seqName' }, { seqName: 'str', lastValue: 'num' }),
});

const ORACLE_IDENTIFIER = /^[A-Z][A-Z0-9_$#]{0,127}$/;

/** `OWNER.` or ''. Configuration, but still checked before it becomes part of a statement. */
export function ownerPrefix(schema) {
  if (!schema) return '';
  const owner = String(schema).trim().toUpperCase();
  if (!ORACLE_IDENTIFIER.test(owner)) throw new Error('Invalid EXPENSE_HUB_DB_SCHEMA');
  return `${owner}.`;
}
