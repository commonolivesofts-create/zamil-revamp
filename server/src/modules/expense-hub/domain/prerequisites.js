/** FR-SET-02: what an employee needs before a claim can be submitted and paid. */
export function checkPrerequisites(employee) {
  const checks = [
    employee.active === 'Y'
      ? {
          code: 'ACTIVE_ASSIGNMENT',
          ok: true,
          message: 'Active assignment in Oracle HCM',
          contact: null,
        }
      : {
          code: 'ACTIVE_ASSIGNMENT',
          ok: false,
          message: 'Your assignment is not active in Oracle HCM. Contact HR.',
          contact: 'HR',
        },
    employee.defaultExpenseAccount
      ? { code: 'DEFAULT_ACCOUNT', ok: true, message: 'Default expense account set', contact: null }
      : {
          code: 'DEFAULT_ACCOUNT',
          ok: false,
          message: 'Your default expense account is missing in Oracle HCM. Contact HR.',
          contact: 'HR',
        },
    employee.payeeOk === 'Y'
      ? { code: 'PAYEE', ok: true, message: 'Bank details ready for reimbursement', contact: null }
      : {
          code: 'PAYEE',
          ok: false,
          message:
            'You are not yet set up for reimbursement in Oracle Payables (supplier or bank account). Contact Finance (AP).',
          contact: 'FINANCE',
        },
  ];
  return { ok: checks.every((c) => c.ok), checks };
}
