import { randomUUID } from 'node:crypto';

import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { createEmployeeDirectoryService } from '../../../employee-directory/employeeDirectory.service.js';

import { AppError } from '../../../../shared/errors/AppError.js';

import * as repository from './idea.repository.js';

const DEPRECIATION_YEARS = Object.freeze({
  computer: 4,
  machine: 10,
  robot: 10,
  tools: 5,
  mold: 5,
  auxiliary: 5,
  building: 30,
  material: 0,
  exchange_rate: 0,
});

const DIVISIONS = Object.freeze([
  Object.freeze({
    id: '300000003618177',
    name: 'IPP BU',
  }),
  Object.freeze({
    id: '300000003618190',
    name: 'FPP BU',
  }),
]);

const PROJECT_TYPES = Object.freeze(['innovation', 'development', 'environmental', 'automation']);

const validationError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', message, [{ field, message }]);

const notFoundError = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Idea not found');

const lockedError = (status) =>
  new AppError(409, 'IDEA_LOCKED', `Idea is ${status} and cannot be modified`);

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const parseAmount = (value) => {
  if (value === undefined || value === null || value === '') {
    return 0;
  }

  const parsed = Number(String(value).replaceAll(',', '').replaceAll("'", ''));

  return Number.isFinite(parsed) ? parsed : NaN;
};

const calculateIrr = (investmentValue, annualCashFlow, yearsCount) => {
  let rate = 0.1;

  for (let iteration = 0; iteration < 100; iteration++) {
    let npvAtRate = -investmentValue;
    let derivative = 0;

    for (let year = 1; year <= yearsCount; year++) {
      npvAtRate += annualCashFlow / (1 + rate) ** year;
      derivative -= (year * annualCashFlow) / (1 + rate) ** (year + 1);
    }

    if (Math.abs(npvAtRate) < 0.00001) {
      return round(rate * 100);
    }

    if (!Number.isFinite(derivative) || Math.abs(derivative) < 1e-12 || rate <= -0.999999) {
      return 0;
    }

    rate -= npvAtRate / derivative;
  }

  return 0;
};

// Server-side feasibility calculations
export function calculate(payload) {
  const investmentValue = payload.hasInvestment === 'no' ? 0 : parseAmount(payload.investmentValue);

  const saving = parseAmount(payload.saving);
  const depreciationYears = DEPRECIATION_YEARS[payload.investmentCategory];

  if (
    !Number.isFinite(investmentValue) ||
    investmentValue < 0 ||
    !Number.isFinite(saving) ||
    saving < 0
  ) {
    throw validationError(
      'investmentValue',
      'Investment value and saving must be nonnegative numbers',
    );
  }

  if (payload.hasInvestment === 'yes' && investmentValue <= 0) {
    throw validationError('investmentValue', 'Investment value must be positive');
  }

  // Confirmed legacy zero-year behavior.
  if (!depreciationYears) {
    return {
      investmentValue,
      saving,
      depreciation: 0,
      irr: 0,
      npv: 0,
      roi: 0,
    };
  }

  const depreciation = investmentValue / depreciationYears;
  const annualCashFlow = saving + depreciation;

  // Corrected NPV formula with 8% discount.
  let npv = -investmentValue;

  for (let year = 1; year <= depreciationYears; year++) {
    npv += annualCashFlow / 1.08 ** year;
  }

  const irr = calculateIrr(investmentValue, annualCashFlow, depreciationYears);

  // Confirmed standard ROI formula.
  return {
    investmentValue,
    saving,
    depreciation: round(depreciation),
    irr,
    npv: round(npv),
    roi:
      investmentValue > 0
        ? round((saving * depreciationYears - investmentValue) / investmentValue)
        : 0,
  };
}

export function createIdeaService({
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  repo = repository,
  employeeDirectory,
} = {}) {
  const read = (callback) => withConnection(POOLS.LOW, callback);
  const sharedEmployeeDirectory =
    employeeDirectory ?? createEmployeeDirectoryService({ withConnection });

  const write = (callback) => withTransaction(POOLS.LOW, callback);

  const ensureEditableStatus = (status) => {
    if (!['DRAFT', 'REJECTED'].includes(status)) {
      throw lockedError(status);
    }
  };

  async function requireEmployee(connection, empNo) {
    const employeeRecord = await repo.employee(connection, empNo);

    if (!employeeRecord) {
      throw validationError('empNo', 'Current employee not found');
    }

    return employeeRecord;
  }

  async function buildIdeaPayload(connection, payload) {
    const employeeRecord = await requireEmployee(connection, payload.empNo);

    return {
      ...payload,
      empName: employeeRecord.empName,
      department: employeeRecord.department,
      ...calculate(payload),
    };
  }

  async function getOwnedIdea(connection, id, userId, lock = false) {
    const row = await repo.get(connection, id, lock);

    if (!row) {
      throw notFoundError();
    }

    if (!(await repo.isHr(connection, userId)) && String(row.createdBy) !== String(userId)) {
      throw notFoundError();
    }

    return row;
  }

  return {
    list: (auth, filters) => read((connection) => repo.list(connection, auth.userId, filters)),

    get: (auth, id) =>
      read(async (connection) => ({
        ...(await getOwnedIdea(connection, id, auth.userId)),
        attachments: await repo.attachments(connection, id),
      })),

    create: (auth, payload) =>
      write(async (connection) => {
        const data = await buildIdeaPayload(connection, payload);

        const id = await repo.create(connection, data, auth.userId, randomUUID());

        return {
          ...(await repo.get(connection, id)),
          attachments: [],
        };
      }),

    update: (auth, id, payload) =>
      write(async (connection) => {
        const existing = await getOwnedIdea(connection, id, auth.userId, true);

        ensureEditableStatus(existing.status);

        const data = await buildIdeaPayload(connection, payload);

        if (!(await repo.update(connection, id, data))) {
          throw lockedError(existing.status);
        }

        return repo.get(connection, id);
      }),

    feasibility: (auth, id) =>
      write(async (connection) => {
        const existing = await getOwnedIdea(connection, id, auth.userId, true);

        ensureEditableStatus(existing.status);

        const calculated = calculate({
          hasInvestment: existing.hasInvestment,
          investmentValue: existing.investmentValue,
          saving: existing.saving,
          investmentCategory: existing.investmentCategory,
        });

        await repo.feasibility(connection, id, calculated);

        return repo.get(connection, id);
      }),

    remove: async (auth, id) =>
      read(async (connection) => {
        const existing = await getOwnedIdea(connection, id, auth.userId);

        ensureEditableStatus(existing.status);

        throw new AppError(
          409,
          'SOFT_DELETE_SCHEMA_UNDEFINED',
          'Soft delete cannot be executed: the documented Idea table has no deletion marker or existing deletion mechanism',
        );
      }),

    employees: async (search) => {
      const employees = await sharedEmployeeDirectory.searchCurrentAssignees({
        search,
        limit: 100,
      });
      return employees.map(({ employeeNumber, fullName, department }) => ({
        empNo: employeeNumber,
        empName: fullName,
        department,
      }));
    },

    employee: (empNo) =>
      read(async (connection) => {
        const employeeRecord = await requireEmployee(connection, empNo);

        const division =
          employeeRecord.sourceDivision === '300000003618177'
            ? DIVISIONS[0]
            : ['300000002689307', '300000003618190'].includes(String(employeeRecord.sourceDivision))
              ? DIVISIONS[1]
              : null;

        return {
          empNo: employeeRecord.empNo,
          empName: employeeRecord.empName,
          department: employeeRecord.department,
          divisionId: division?.id ?? null,
          divisionName: division?.name ?? null,
        };
      }),

    divisions: () => DIVISIONS,

    categories: () => ({
      projectTypes: PROJECT_TYPES.map((value) => ({
        value,
        label: value[0].toUpperCase() + value.slice(1),
      })),

      investmentCategories: Object.entries(DEPRECIATION_YEARS).map(([value, yearsCount]) => ({
        value,
        label: value
          .split('_')
          .map((word) => word[0].toUpperCase() + word.slice(1))
          .join(' '),
        depreciationYears: yearsCount,
      })),
    }),

    attachments: (auth, id) =>
      read(async (connection) => {
        await getOwnedIdea(connection, id, auth.userId);

        return repo.attachments(connection, id);
      }),

    upload: async () => {
      throw new AppError(
        409,
        'ATTACHMENT_KEY_UNDEFINED',
        'Attachment upload requires a verified database-generated attachment HEADER_ID mechanism',
      );
    },

    deleteAttachment: async () => {
      throw new AppError(
        409,
        'ATTACHMENT_KEY_UNDEFINED',
        'Attachment deletion requires verified file storage and attachment key behavior',
      );
    },
  };
}
