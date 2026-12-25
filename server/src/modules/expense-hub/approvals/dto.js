// Workflow Manager V2 requests as the claim pages show them. Names only: user ids stay here.

const unique = (names) => [...new Set(names.filter(Boolean))];

/** Report lists: who has the claim now. `latest` = the runtime's summary of the last request. */
export function waitingOnDto(latest) {
  return latest?.status === 'IN_PROCESS' && latest.levelName
    ? { levelName: latest.levelName, approvers: latest.waitingOn, since: latest.waitingSince }
    : null;
}

const DECISIONS = ['APPROVED', 'REJECTED', 'RETURNED'];

function decisionDto(task, actions) {
  const action = actions.find((a) => a.taskId === task.taskId && a.actionCode === task.outcome);
  return {
    name: action?.actorName ?? task.holderName,
    outcome: task.outcome,
    at: task.completedAt,
    comment: action?.comment ?? null,
  };
}

function cycleDto(request) {
  return {
    instanceId: request.instanceId,
    cycleNo: request.cycleNo,
    status: request.status,
    submittedAt: request.submittedAt,
    completedAt: request.completedAt,
    stages: request.stages.map((stage) => {
      const tasks = request.tasks.filter((t) => t.stageId === stage.stageId);
      return {
        stageNo: stage.stageNo,
        levelName: stage.levelName,
        status: stage.status,
        activatedAt: stage.activatedAt,
        completedAt: stage.completedAt,
        approvers: unique(tasks.map((t) => t.holderName)),
        decisions: tasks
          .filter((t) => DECISIONS.includes(t.outcome))
          .map((t) => decisionDto(t, request.actions)),
      };
    }),
  };
}

/** The level being decided: the last one that started and has not ended. */
const activeStage = (request) => request.stages.findLast((s) => s.status === 'ACTIVE');

function myTaskOf(request, userId) {
  const stage = activeStage(request);
  const task = request.tasks.find(
    (t) => t.status === 'OPEN' && t.stageId === stage?.stageId && String(t.holderUserId) === userId,
  );
  if (!task) return null;
  return {
    taskId: task.taskId,
    rowVersion: task.rowVersion,
    instanceId: request.instanceId,
    levelName: stage.levelName,
    isLast: !request.stages.some((s) => s.status === 'PENDING'),
  };
}

/**
 * The `workflow` part of a report's detail, and `waitingOn` as in the lists.
 * @param {object[]} requests the claim's requests, oldest first (workflowRuntime.timeline)
 */
export function workflowDto(requests, { live, userId }) {
  const latest = requests.at(-1);
  const running = latest?.status === 'IN_PROCESS' ? latest : null;
  const open = running ?? (latest?.status === 'RETURNED' ? latest : null);
  const stage = running && activeStage(running);
  return {
    waitingOn: stage
      ? {
          levelName: stage.levelName,
          approvers: unique(
            running.tasks
              .filter((t) => t.stageId === stage.stageId && t.status === 'OPEN')
              .map((t) => t.holderName),
          ),
          since: stage.activatedAt,
        }
      : null,
    workflow: {
      live,
      cycles: requests.map(cycleDto).reverse(),
      current: open && {
        instanceId: open.instanceId,
        status: open.status,
        rowVersion: open.rowVersion,
      },
      myTask: running && myTaskOf(running, userId),
      question: running?.openRfi
        ? {
            rfiId: running.openRfi.rfiId,
            rowVersion: running.openRfi.rowVersion,
            text: running.openRfi.question,
            askedBy: running.openRfi.askedByName,
            askedTo: running.openRfi.askedToName,
            askedAt: running.openRfi.askedAt,
            canAnswer: String(running.openRfi.askedToUserId) === userId,
          }
        : null,
    },
  };
}
