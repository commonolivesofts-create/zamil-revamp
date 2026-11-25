import { POOLS, withConnection as defaultWithConnection } from '../../../database/oracle.js';
import * as defaultRepository from './overview.repository.js';

/** V2 overview: persisted configuration counts. */
export function createOverviewService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
}) {
  return {
    overview() {
      return withConnection(POOLS.LOW, async (c) => ({
        ...(await repository.configurationCounts(c)),
        pendingReviews: await repository.pendingReviewCount(c),
      }));
    },
  };
}
