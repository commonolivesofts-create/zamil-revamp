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
export const liveRules = (c, delegations, tasks) =>
  tasks.length && delegations ? delegations.liveDelegations(c) : [];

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
    // The live delegation rules, when the caller has read them (liveRules).
    rules = null,
  },
) {
  const stamp = at.toISOString();
  const live = rules ?? (await liveRules(c, delegations, tasks));
  const assigned = [];
  for (const planned of tasks) {
    let task = planned;
    const applied = live.length
      ? applyDelegation(live, planned.originalUserId, { formId, workflowId, at })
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
    assigned.push({ planned, task, applied });
  }
  // Together: one round trip however many people the level has.
  const taskIds = await Promise.all(
    assigned.map(({ task }) =>
      repository.insertTask(c, { instanceId, stageId, ...task, assignedAt: stamp }),
    ),
  );
  const created = [];
  for (const [i, { planned, task, applied }] of assigned.entries()) {
    const taskId = taskIds[i];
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
