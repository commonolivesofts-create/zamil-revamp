import { applyDelegation } from '../delegations/delegationModel.js';

/*
 * Task activation (E3): creates the tasks of a level that has just started, applying the
 * delegation rules that are ACTIVE at this moment. Used at submission (first level) and when a
 * decision starts the next level. Rules:
 *   - the task keeps its ORIGINAL approver (who the hierarchy named); the HOLDER is the substitute
 *     at the end of the delegation chain, acting on behalf of the original approver;
 *   - the substitute may only take the actions both the level and every rule in the chain allow;
 *   - a substitute without an active account is ignored (the task stays with the approver), so a
 *     rule can never strand a task;
 *   - a delegation that ends at someone who may not decide this request (`mayHold`: the requester,
 *     where the level keeps them out) is ignored too;
 *   - delegations never move tasks that already exist.
 */
export async function assignTasks(
  c,
  {
    repository,
    delegations,
    history,
    instanceId,
    stageId,
    tasks,
    formId,
    workflowId,
    at,
    mayHold = () => true,
  },
) {
  const stamp = at.toISOString();
  const rules = tasks.length && delegations ? await delegations.liveDelegations(c) : [];
  const created = [];
  for (const planned of tasks) {
    let task = planned;
    const applied = rules.length
      ? applyDelegation(rules, planned.originalUserId, { formId, workflowId, at })
      : null;
    const holder = applied ? await delegations.findAccount(c, applied.holderUserId) : null;
    if (holder && mayHold(holder)) {
      task = {
        ...planned,
        holderUserId: applied.holderUserId,
        onBehalfOfUserId: planned.originalUserId,
        delegationId: applied.chain[0].delegationId,
        allowedActions: planned.allowedActions.filter((a) => applied.allowedActions.includes(a)),
      };
    }
    const taskId = await repository.insertTask(c, {
      instanceId,
      stageId,
      ...task,
      assignedAt: stamp,
    });
    await history({
      stageId,
      taskId,
      actionCode: 'TASK_ASSIGNED',
      toUserId: task.holderUserId,
      onBehalfOfUserId: task.onBehalfOfUserId ?? null,
    });
    if (task !== planned) {
      await history({
        stageId,
        taskId,
        actionCode: 'TASK_DELEGATED',
        fromUserId: planned.originalUserId,
        toUserId: task.holderUserId,
        onBehalfOfUserId: planned.originalUserId,
        detail: { delegations: applied.chain.map((step) => step.delegationId) },
      });
    }
    created.push({ taskId, ...task });
  }
  return created;
}
