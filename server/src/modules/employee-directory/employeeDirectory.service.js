import { POOLS, withConnection as defaultWithConnection } from '../../database/oracle.js';
import * as defaultRepository from './employeeDirectory.repository.js';

const MAX_RESULTS = 100;

const boundedLimit = (limit, fallback) =>
  Number.isInteger(limit) ? Math.min(MAX_RESULTS, Math.max(1, limit)) : fallback;

/** Shared, read-only employee lookups. Feature routes remain responsible for authorization. */
export function createEmployeeDirectoryService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
} = {}) {
  const read = (work) => withConnection(POOLS.LOW, work);

  return {
    searchCurrentEmployees: ({ search, limit = 20 }) => {
      const term = String(search ?? '').trim();
      if (!term) return Promise.resolve([]);
      return read((connection) =>
        repository.searchCurrentEmployees(connection, {
          search: term,
          limit: boundedLimit(limit, 20),
        }),
      );
    },

    searchCurrentAssignees: ({ search = '', limit = MAX_RESULTS } = {}) =>
      read((connection) =>
        repository.searchCurrentAssignees(connection, {
          // Share an Idea's existing lookup treats the supplied query literally, including spaces.
          search: String(search ?? ''),
          limit: boundedLimit(limit, MAX_RESULTS),
        }),
      ),
  };
}
