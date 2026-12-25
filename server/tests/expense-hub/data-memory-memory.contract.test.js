import { describeRepositoryContract } from './support/repository.contract.js';
import { MemoryDataLayer } from '../../src/modules/expense-hub/data/memory/store.js';

describeRepositoryContract('memory', async () => new MemoryDataLayer());
