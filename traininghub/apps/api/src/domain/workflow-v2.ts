import { PERMISSIONS, requestCreateInput } from '@traininghub/shared';
import type { Connection } from 'oracledb';
import { OracleStore } from '../db/oracle';
import { forbidden, invalid, notFound, validation } from '../lib/errors';
import { audit, can, notify, nowIso, today, type RequestContext } from './ctx';
import { canViewRequest, createTrainingRequest, finalizeApprovedRequest } from './requests';

// `permissions` are the caller's TRAINING_HUB keys, computed by the main server from Security
// Administration (the same keys the hub's own session carries).
async function withActor<T>(
  connection: Connection,
  employeeNumber: string,
  permissions: readonly string[],
  work: (store: OracleStore, ctx: RequestContext) => Promise<T>,
) {
  return OracleStore.onConnection(connection, async (store) => {
    const person = await store.one('employees', { personNumber: employeeNumber, activeFlag: true });
    if (!person) throw forbidden('This Zamil account is not linked to an active Training Hub employee.');
    return work(store, { store, actor: person.personId, clock: () => new Date(), permissions });
  });
}

export async function submitV2TrainingRequest(
  connection: Connection,
  employeeNumber: string,
  body: unknown,
  startApproval: (requestId: number) => Promise<void>,
  permissions: readonly string[] = [],
) {
  const input = requestCreateInput.safeParse(body);
  if (!input.success) throw validation('Check the training request fields.', input.error.flatten().fieldErrors);
  return withActor(connection, employeeNumber, permissions, async (store, ctx) => {
    await store.exec('SELECT id FROM th_sessions WHERE id = :id FOR UPDATE WAIT 5', { id: input.data.sessionId });
    return createTrainingRequest(ctx, input.data, async (id, dir) => {
      const nominee = dir.people.get(input.data.personId);
      const managerId = nominee?.managerId;
      if (!managerId || managerId === input.data.personId || !dir.people.get(managerId)?.active) {
        throw invalid('Correct the trainee’s direct manager in the employee directory before submitting.');
      }
      await startApproval(id);
    });
  });
}

export async function canViewV2TrainingRequest(
  connection: Connection,
  employeeNumber: string,
  requestId: number,
  permissions: readonly string[] = [],
) {
  return withActor(connection, employeeNumber, permissions, async (store, ctx) => {
    const request = await store.one('requests', { id: requestId });
    return request ? canViewRequest(ctx, request) : false;
  });
}

export async function applyV2TrainingOutcome(
  connection: Connection,
  employeeNumber: string,
  requestId: number,
  status: string,
  permissions: readonly string[] = [],
) {
  return withActor(connection, employeeNumber, permissions, async (store, ctx) => {
    await store.exec('SELECT id FROM th_requests WHERE id = :id FOR UPDATE WAIT 5', { id: requestId });
    const request = await store.one('requests', { id: requestId });
    if (!request) throw notFound('Request');
    if (request.statusCode !== 'PENDING' || request.currentStepNo !== null) {
      throw invalid('The request is unavailable for Workflow Manager V2.');
    }
    if (status === 'IN_PROCESS') return;
    if (status === 'APPROVED' || status === 'REJECTED') {
      if (request.personId === ctx.actor) throw forbidden('The trainee cannot approve or reject this request.');
    }
    if (status === 'APPROVED') {
      await store.exec('SELECT id FROM th_sessions WHERE id = :id FOR UPDATE WAIT 5', { id: request.sessionId });
      const session = await store.one('sessions', { id: request.sessionId });
      if (!session || session.statusCode !== 'SCHEDULED' || session.attendanceLockedAt) {
        throw invalid('This session can no longer accept approvals.');
      }
      return finalizeApprovedRequest(ctx, request, session);
    }
    if (status !== 'REJECTED' && status !== 'CANCELLED' && status !== 'WITHDRAWN') {
      throw invalid('Training requests do not support this decision.');
    }
    if (status === 'CANCELLED' || status === 'WITHDRAWN') {
      const session = await store.one('sessions', { id: request.sessionId });
      if (!session || session.startDate <= today(ctx)) throw invalid('The training session has started.');
      if (
        ![request.personId, request.createdBy].includes(ctx.actor!) &&
        !can(ctx, PERMISSIONS.REQUESTS_MANAGE)
      ) {
        throw forbidden('You cannot withdraw this training request.');
      }
    }
    const at = nowIso(ctx);
    const rejected = status === 'REJECTED';
    await store.update('requests', { id: requestId }, {
      statusCode: rejected ? 'REJECTED' : 'WITHDRAWN',
      currentStepNo: null,
      ...(rejected ? { decidedAt: at } : {}),
      updatedAt: at,
    });
    const message = rejected ? 'Training request rejected' : 'Training request withdrawn';
    await audit(ctx, message, 'REQUEST', request.requestNo ?? String(requestId));
    await notify(ctx, request.personId, message, `/requests/${requestId}`);
    if (request.createdBy !== request.personId) {
      await notify(ctx, request.createdBy, message, `/requests/${requestId}`);
    }
  });
}
