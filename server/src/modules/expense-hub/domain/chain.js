/** "Line Manager", then "Line Manager · level 2", … for the hierarchy steps (D-49). */
export function hierarchyStepName(base, level) {
  return level === 1 ? base : `${base} · level ${level}`;
}

export function planChain(input) {
  const chain = input.claimantIsCeo ? 'CEO_CLAIMANT' : 'STANDARD';
  const rules = input.rules[chain];
  if (rules.length === 0) return { ok: false, chain, problem: { code: 'NO_RULES', chain } };

  const steps = [];
  for (const rule of rules) {
    const base = {
      seq: rule.seq,
      stepName: rule.stepName,
      ruleId: rule.ruleId,
      isAuditStep: rule.isAuditStep === 'Y',
    };

    // FR-APR-02: a TOTAL_GT step without its own amount uses CEO_THRESHOLD_SAR.
    if (rule.conditionType === 'TOTAL_GT') {
      const limit = rule.conditionAmountSar ?? input.ceoThresholdSar;
      if (input.totalSar <= limit) {
        // Kept as a SKIPPED row so the stepper and history can say why.
        steps.push({
          ...base,
          assignedTo: input.claimant.personId,
          status: 'SKIPPED',
          note: 'BELOW_THRESHOLD',
        });
        continue;
      }
    }

    // D-49: one step per manager above the claimant. FR-APR-08: nobody above → blocked (the
    // CEO's own claims use the CEO_CLAIMANT chain, which has no hierarchy step).
    if (rule.approverSource === 'SUPERVISOR_HIERARCHY') {
      if (input.supervisorChain.length === 0) {
        return { ok: false, chain, problem: { code: 'NO_SUPERVISOR' } };
      }
      input.supervisorChain.forEach((managerId, index) =>
        steps.push({
          ...base,
          stepName: hierarchyStepName(rule.stepName, index + 1),
          assignedTo: managerId,
          status: 'WAITING',
          note: null,
        }),
      );
      continue;
    }

    let approver;
    if (rule.approverSource === 'SUPERVISOR') {
      approver = input.claimant.supervisorId;
      if (approver === null) return { ok: false, chain, problem: { code: 'NO_SUPERVISOR' } };
    } else {
      const role = rule.roleCode;
      approver = input.roleHolder(role);
      if (approver === null) {
        return {
          ok: false,
          chain,
          problem: { code: 'NO_ROLE_HOLDER', stepName: rule.stepName, role },
        };
      }
    }

    let note = null;
    // D-34 / FR-APR-07: never the claimant; always the HCM supervisor, never the backup.
    if (approver === input.claimant.personId) {
      if (input.claimant.supervisorId === null) {
        return { ok: false, chain, problem: { code: 'NO_SUPERVISOR' } };
      }
      approver = input.claimant.supervisorId;
      note = 'SELF_APPROVAL';
    }

    steps.push({ ...base, assignedTo: approver, status: 'WAITING', note });
  }

  // A hierarchy rule can expand into several steps: number the steps 1…n in chain order.
  steps.forEach((step, index) => (step.seq = index + 1));
  const first = steps.find((s) => s.status === 'WAITING');
  if (first) first.status = 'PENDING';
  return { ok: true, chain, steps };
}
