// Delegations (ported from the hub's domain/workflow.ts and domain/admin.ts). The local
// approval-chain builder and Setup → Workflow are not ported: new requests go through Workflow
// Manager V2 only; delegations still route steps of requests in flight on the local engine.
import { PERMISSIONS } from '../trainingHub.constants.js';
import { forbidden, invalid, notFound, validation } from '../trainingHub.errors.js';
import { audit, can, directory, nameOf, notify, nowIso, requireCan, today } from './context.js';

export async function activeDelegation(ctx, fromPersonId, date) {
  const list = await ctx.store.find('delegations', { fromPersonId, cancelledFlag: false });
  return list.find((d) => d.startDate <= date && d.endDate >= date);
}

/** People who currently act for `personId` (delegations to them that are active today). */
// One read per request context and person: approval lists ask for every row they show.
const actingMemo = new WeakMap();

export function actingFor(ctx, personId, date) {
  let memo = actingMemo.get(ctx);
  if (!memo) actingMemo.set(ctx, (memo = new Map()));
  const key = `${personId}:${date}`;
  if (!memo.has(key)) {
    const load = ctx.store
      .find('delegations', { toPersonId: personId, cancelledFlag: false })
      .then((list) =>
        list.filter((d) => d.startDate <= date && d.endDate >= date).map((d) => d.fromPersonId),
      );
    // A failed read is not remembered, so a retry asks again.
    load.catch(() => memo.delete(key));
    memo.set(key, load);
  }
  return memo.get(key);
}

/** The actor's delegations (given or received); every delegation with `all` (DELEGATIONS:MANAGE). */
export async function listDelegations(ctx, all) {
  if (all) requireCan(ctx, PERMISSIONS.DELEGATIONS_MANAGE);
  const dir = await directory(ctx);
  const rows = (
    await ctx.store.find('delegations', { cancelledFlag: false }, { orderBy: ['-startDate'] })
  ).filter((d) => all || d.fromPersonId === ctx.actor || d.toPersonId === ctx.actor);
  const t = today(ctx);
  return rows.map((d) => ({
    id: d.id,
    fromPersonId: d.fromPersonId,
    fromName: nameOf(dir, d.fromPersonId) ?? '',
    toPersonId: d.toPersonId,
    toName: nameOf(dir, d.toPersonId) ?? '',
    startDate: d.startDate,
    endDate: d.endDate,
    reason: d.reason ?? '',
    active: d.startDate <= t && d.endDate >= t,
  }));
}

export async function createDelegation(ctx, input) {
  const dir = await directory(ctx);
  const from = input.fromPersonId ?? ctx.actor;
  if (from !== ctx.actor && !can(ctx, PERMISSIONS.DELEGATIONS_MANAGE)) {
    throw forbidden('You can only delegate your own approvals');
  }
  if (from === input.toPersonId) {
    throw validation('Choose someone else', { toPersonId: 'Choose someone else' });
  }
  if (!dir.people.get(input.toPersonId)?.active) {
    throw validation('Delegate must be active', { toPersonId: 'Not active' });
  }
  if (input.endDate < today(ctx)) {
    throw validation('End date is in the past', { endDate: 'In the past' });
  }
  const existing = (
    await ctx.store.find('delegations', { fromPersonId: from, cancelledFlag: false })
  ).find((d) => d.startDate <= input.endDate && input.startDate <= d.endDate);
  if (existing) {
    throw invalid(
      `Overlaps an existing delegation to ${nameOf(dir, existing.toPersonId)} (${existing.startDate} – ${existing.endDate})`,
    );
  }
  await ctx.store.tx(async () => {
    await ctx.store.insert('delegations', {
      fromPersonId: from,
      toPersonId: input.toPersonId,
      startDate: input.startDate,
      endDate: input.endDate,
      reason: input.reason || null,
      cancelledFlag: false,
      createdBy: ctx.actor,
      createdAt: nowIso(ctx),
    });
    await audit(
      ctx,
      `Delegated approvals to ${nameOf(dir, input.toPersonId)} (${input.startDate} – ${input.endDate})`,
      'DELEGATION',
      nameOf(dir, from) ?? '',
    );
    await notify(
      ctx,
      input.toPersonId,
      `${nameOf(dir, from)} delegated approvals to you from ${input.startDate} to ${input.endDate}`,
      '/approvals',
    );
  });
}

export async function cancelDelegation(ctx, id) {
  const dir = await directory(ctx);
  const d = await ctx.store.one('delegations', { id });
  if (!d) throw notFound('Delegation');
  if (d.fromPersonId !== ctx.actor && !can(ctx, PERMISSIONS.DELEGATIONS_MANAGE)) throw forbidden();
  await ctx.store.update('delegations', { id }, { cancelledFlag: true });
  await audit(
    ctx,
    'Cancelled delegation',
    'DELEGATION',
    `${nameOf(dir, d.fromPersonId)} → ${nameOf(dir, d.toPersonId)}`,
  );
}
