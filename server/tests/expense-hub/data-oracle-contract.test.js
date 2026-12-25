// The Oracle repositories under the same contract as the memory store, on SQLite; see
// support/sqlite-oracle.js for what that does and does not show.
import { describeRepositoryContract } from './support/repository.contract.js';
import { createSqliteOracle } from './support/sqlite-oracle.js';
import { describeTriggerContract } from './support/triggers.contract.js';

const NAME = 'oracle (SQL on SQLite)';
let store;
const makeDataLayer = async () => {
  store = createSqliteOracle();
  return store.data;
};

describeRepositoryContract(NAME, makeDataLayer);
describeTriggerContract(NAME, makeDataLayer, async (_data, sql) =>
  store.db.exec(sql.replace('{owner}', '')),
);
