import { randomUUID } from 'node:crypto';

import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';

import { AppError } from '../../../../shared/errors/AppError.js';
import { utcTodayIso } from '../../../../shared/utils/date.js';
import { resolveHrActorId } from '../../shared/hrActor.js';
import { businessUnitDisplay } from '../../shared/businessUnitDisplay.js';
import { assertRecordAccess } from '../letterOwnership.js';
import {
  assertDraftCertificate,
  calculateSalaryBreakdown,
  formatCertificateReference,
  formatSalaryCertificateView,
  selectEmployeeIdentity,
} from '../../shared/salaryCertificate.helpers.js';

import { repository as defaultRepository } from './salaryCertificateEnglish.repository.js';
import { renderSalaryCertificatePrint } from './salaryCertificatePrintTemplate.js';

const createAppError = (status, code, message) => new AppError(status, code, message);

const today = utcTodayIso;

const view = (record) => {
  const formatted = formatSalaryCertificateView(record);
  return formatted
    ? { ...formatted, division: businessUnitDisplay(formatted.division) }
    : formatted;
};

const snapshot = (employee) => {
  if (
    !employee.FULL_NAME?.trim() ||
    !employee.POSITION_NAME?.trim() ||
    !employee.NATIONALITY?.trim() ||
    !employee.JOINING_DATE
  ) {
    throw createAppError(
      400,
      'EMPLOYEE_DATA_REQUIRED',
      'Employee requires complete name, nationality, position and joining date',
    );
  }

  // Legacy prints a blank ID / Passport No. when the master has none; do not
  // block the certificate (TEST employee data has no identity for most people).
  const nationalIdentifier = selectEmployeeIdentity(employee, employee.NATIONALITY);

  return {
    employeeNo: String(employee.EMPLOYEE_NUMBER),

    employeeName: employee.FULL_NAME,

    nationality: employee.NATIONALITY,

    nationalIdentifier: nationalIdentifier ? String(nationalIdentifier) : '',

    jobTitle: employee.POSITION_NAME,

    joiningDate: employee.JOINING_DATE,

    division: employee.DIVISION,

    ...calculateSalaryBreakdown(employee),
  };
};

const actor = (auth) => resolveHrActorId(auth);

export function createSalaryCertificateEnglishService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  hrCheck = async () => false,
} = {}) {
  const read = async (id, auth) => {
    const isHr = Boolean(auth && (await hrCheck(auth)));
    return withConnection(POOLS.LOW, async (connection) => {
      const record = await repository.read(connection, id);

      if (!record) {
        throw createAppError(404, 'RESOURCE_NOT_FOUND', 'Salary certificate not found');
      }

      assertRecordAccess(auth, [record.CREATED_BY, record.EMPLOYEE_NO], isHr);
      return view(record);
    });
  };

  const prepare = async (connection, body) => {
    const employeeNo = body.employeeNo;

    const matches = await repository.employee(connection, employeeNo);

    if (matches.length !== 1) {
      throw createAppError(
        matches.length ? 409 : 404,
        matches.length ? 'AMBIGUOUS_EMPLOYEE' : 'EMPLOYEE_NOT_FOUND',
        matches.length ? 'Employee master record is ambiguous' : 'Employee not found',
      );
    }

    const data = snapshot(matches[0]);

    if (body.joiningDate !== data.joiningDate) {
      throw createAppError(
        400,
        'JOINING_DATE_MISMATCH',
        'joiningDate must match the employee master',
      );
    }

    if (body.allowanceFlag !== data.allowanceFlag) {
      throw createAppError(
        400,
        'ALLOWANCE_MISMATCH',
        'allowanceFlag must match the employee master',
      );
    }

    const eligible = await repository.signers(connection);

    const matched = eligible.filter((signer) => signer.FULL_NAME === body.approvalName);

    if (matched.length !== 1 || !matched[0].POSITION_NAME) {
      throw createAppError(400, 'INVALID_APPROVER', 'Select an eligible approver with a position');
    }

    const certDate = Object.hasOwn(body, 'certDate') ? body.certDate : today();

    return {
      ...data,

      certDate,

      toEmpName: body.toEmpName,

      approvalName: matched[0].FULL_NAME,

      approvalPosition: matched[0].POSITION_NAME,
    };
  };

  return {
    read,

    list: async (q, auth) => {
      const isHr = Boolean(auth && (await hrCheck(auth)));
      if (!isHr && !auth?.employeeNumber) {
        return { items: [], page: q.page, pageSize: q.pageSize, total: 0 };
      }
      const scopedEmployeeNo = isHr ? q.employeeNo || undefined : auth.employeeNumber;
      return withConnection(POOLS.LOW, async (connection) => {
        const { items, total } = await repository.list(connection, {
          ...q,
          employeeNo: scopedEmployeeNo,
        });

        return {
          items: items.map(view),

          page: q.page,
          pageSize: q.pageSize,
          total,
        };
      });
    },

    create: (body, auth) =>
      withTransaction(POOLS.LOW, async (connection) => {
        const data = await prepare(connection, body);

        const id = await repository.create(connection, data, actor(auth), randomUUID());

        const refNo = formatCertificateReference(id);

        const result = await repository.setReference(connection, id, refNo);

        if (result.rowsAffected !== 1) {
          throw createAppError(409, 'REFERENCE_FAILED', 'Cannot assign unique reference number');
        }

        return {
          id,
          refNo,
        };
      }),

    update: async (id, body, auth) => {
      const isHr = Boolean(auth && (await hrCheck(auth)));
      return withTransaction(POOLS.LOW, async (connection) => {
        const existing = await repository.read(connection, id, true);
        if (existing) {
          assertRecordAccess(auth, [existing.CREATED_BY, existing.EMPLOYEE_NO], isHr);
        }
        assertDraftCertificate(existing, 'Only DRAFT certificates may be modified');

        const data = await prepare(connection, body);

        const result = await repository.update(connection, id, data, actor(auth));

        if (result.rowsAffected !== 1) {
          throw createAppError(409, 'STATE_CONFLICT', 'Certificate update was not applied');
        }

        return { id };
      });
    },

    remove: async (id, auth) => {
      const isHr = Boolean(auth && (await hrCheck(auth)));
      return withTransaction(POOLS.LOW, async (connection) => {
        const existing = await repository.read(connection, id, true);
        if (existing) {
          assertRecordAccess(auth, [existing.CREATED_BY, existing.EMPLOYEE_NO], isHr);
        }
        assertDraftCertificate(existing, 'Only DRAFT certificates may be deleted');

        const result = await repository.delete(connection, id);

        if (result.rowsAffected !== 1) {
          throw createAppError(409, 'STATE_CONFLICT', 'Certificate deletion was not applied');
        }

        return {
          id,
          deleted: true,
        };
      });
    },

    employee: (empNo) =>
      withConnection(POOLS.LOW, async (connection) => {
        const matches = await repository.employee(connection, empNo);

        if (!matches.length) {
          throw createAppError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
        }

        if (matches.length !== 1) {
          throw createAppError(409, 'AMBIGUOUS_EMPLOYEE', 'Employee master record is ambiguous');
        }

        const employee = matches[0];
        const employeeSnapshot = snapshot(employee);

        return {
          ...employeeSnapshot,
          division: businessUnitDisplay(employeeSnapshot.division),

          name: employee.FULL_NAME,

          nationality: employee.NATIONALITY,

          position: employee.POSITION_NAME,
        };
      }),

    employees: (q) =>
      withConnection(POOLS.LOW, async (connection) =>
        (
          await repository.picker(connection, {
            ...q,
            q: q.q || '',
          })
        ).map((row) => ({
          employeeNo: String(row.EMPLOYEE_NUMBER),
          name: row.FULL_NAME,
        })),
      ),

    approvers: () =>
      withConnection(POOLS.LOW, async (connection) =>
        (await repository.signers(connection)).map((row) => ({
          employeeNo: String(row.EMPLOYEE_NUMBER),

          name: row.FULL_NAME,

          position: row.POSITION_NAME,
        })),
      ),

    print: async (id, auth) => renderSalaryCertificatePrint(await read(id, auth), 'en'),
  };
}
