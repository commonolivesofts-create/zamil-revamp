import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import { DELEGATION_ACTIONS, MAX_DURATION_DAYS, SCOPE_TYPES } from './delegationModel.js';
import {
  adminCreateBodySchema,
  adminListQuerySchema,
  delegationIdParams,
  myCreateBodySchema,
  myListQuerySchema,
  peopleQuerySchema,
  revokeBodySchema,
  updateBodySchema,
} from './delegations.validation.js';

/**
 * Delegation routes (A08, M5).
 *   /my/delegations/*  MY_DELEGATIONS — the signed-in user's own rules (and rules naming them).
 *   /delegations/*     DELEGATION_ADMIN — anyone's rules; changes need a reason.
 * Both sets expose the same options (actions, scopes) and an eligible-people search.
 */
export function registerDelegationRoutes(router, { read, write, P, service }) {
  const ok = (work, status) => async (req, res) => sendSuccess(res, await work(req), status);
  const paginated = (work) => async (req, res) => {
    const { total, items } = await work(req);
    sendPaginated(res, items, { page: req.query.page, limit: req.query.pageSize, total });
  };
  const options = async () => ({
    actions: DELEGATION_ACTIONS,
    scopeTypes: SCOPE_TYPES,
    maxDurationDays: MAX_DURATION_DAYS,
    ...(await service.options()),
  });

  for (const [base, resource, mine] of [
    ['/my/delegations', P.MY_DELEGATIONS, true],
    ['/delegations', P.DELEGATION_ADMIN, false],
  ]) {
    const VIEW = [resource, 'VIEW'];
    const CREATE = [VIEW, [resource, 'CREATE']];
    const REVOKE = [VIEW, [resource, 'REVOKE']];
    const one = (req) =>
      (mine ? service.getMine : service.getAny)(req.auth, req.params.delegationId);

    router.get(`${base}/options`, ...read(VIEW), ok(options));
    router.get(
      `${base}/people`,
      ...read(CREATE, { query: peopleQuerySchema }),
      ok((req) => service.searchPeople(req.auth, { search: req.query.search, excludeSelf: mine })),
    );
    router.get(
      base,
      ...read(VIEW, { query: mine ? myListQuerySchema : adminListQuerySchema }),
      paginated((req) =>
        mine ? service.listMine(req.auth, req.query) : service.listAll(req.query),
      ),
    );
    router.post(
      base,
      ...write(CREATE, { body: mine ? myCreateBodySchema : adminCreateBodySchema }),
      ok((req) => (mine ? service.createMine : service.createAny)(req.auth, req.body), 201),
    );
    router.get(`${base}/:delegationId`, ...read(VIEW, { params: delegationIdParams }), ok(one));
    // Changing a rule is part of setting it up, so it needs CREATE.
    router.put(
      `${base}/:delegationId`,
      ...write(CREATE, { params: delegationIdParams, body: updateBodySchema }),
      ok((req) =>
        (mine ? service.updateMine : service.updateAny)(
          req.auth,
          req.params.delegationId,
          req.body,
        ),
      ),
    );
    router.post(
      `${base}/:delegationId/revoke`,
      ...write(REVOKE, { params: delegationIdParams, body: revokeBodySchema }),
      ok((req) =>
        (mine ? service.revokeMine : service.revokeAny)(
          req.auth,
          req.params.delegationId,
          req.body,
        ),
      ),
    );
  }
}
