function managerCheck({ ok, levels, problems, contact }) {
  if (ok) {
    return {
      code: 'LINE_MANAGER',
      ok: true,
      message: levels ? 'Your line managers can approve' : 'No line-manager step for your claims',
      contact: null,
    };
  }
  const detail = problems.join(' ');
  return {
    code: 'LINE_MANAGER',
    ok: false,
    message: `Your line managers cannot approve a claim yet. ${detail}`,
    detail,
    contact,
  };
}

/**
 * FR-SET-02: what an employee needs before a claim can be submitted and paid.
 * @param {object} employee
 * @param {object|null} [managers] approvals/managerCheck.js; without it that check is left out
 *   (on submission Workflow Manager V2 itself refuses a line that cannot approve)
 */
export function checkPrerequisites(employee, managers = null) {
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
    ...(managers ? [managerCheck(managers)] : []),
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
