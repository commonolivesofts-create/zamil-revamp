import { randomUUID } from 'node:crypto';

import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';

import { AppError } from '../../../../shared/errors/AppError.js';
import { utcTodayIso } from '../../../../shared/utils/date.js';
import { escapeHtml } from '../../../../shared/utils/html.js';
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

const safe = escapeHtml;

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

    print: async (id, auth) => {
      const r = await read(id, auth);

      const cell = (label, val) => `<tr><th>${safe(label)}</th><td>${safe(val)}</td></tr>`;

      return `<!doctype html>
      <html lang="en">
      <head>
      <meta charset="utf-8">
      <title>Salary Certificate</title>
      <style>
        @page { size: A4; margin: 10mm; }

        body {
          font: 14px Arial, sans-serif;
          color: #222;
          max-width: 180mm;
          margin: 20mm auto;
        }

        h1 { text-align: center; }

        table {
          width: 100%;
          border-collapse: collapse;
          margin: 12px 0;
        }

        th, td {
          border: 1px solid #bbb;
          padding: 9px;
          text-align: left;
        }

        th { width: 43%; }

        .note {
          color: #ae2020;
          margin-top: 24px;
        }

        @media print {
          body { margin: 0; }
        }
      </style>
      </head>

      <body>
        <h1>Salary Certificate</h1>

        <p>
          Date: ${safe(r.certDate)}
          &nbsp;
          Ref No: ${safe(r.refNo)}
        </p>

        <p>To: ${safe(r.toEmpName)}</p>

        <p>
          This is to certify that the employee named
          below is employed with our company.
        </p>

        <h2>Personal Information</h2>
        <table>
          ${cell('Name', r.employeeName)}
          ${cell('Nationality', r.nationality)}
          ${cell('ID / Passport No.', r.nationalIdentifier)}
        </table>

        <h2>Job Information</h2>
        <table>
          ${cell('Employee No.', r.employeeNo)}
          ${cell('Job Title', r.jobTitle)}
          ${cell('Joining Date', r.joiningDate)}
          ${cell('Division', r.division)}
        </table>

        <h2>Salary Details (SAR)</h2>
        <table>
          ${cell('Basic Salary', r.basicSalary)}
          ${cell('Housing Allowance', r.housingAllowance)}
          ${cell('Transport Allowance', r.transportAllowance)}
          ${cell('Communication Allowance', r.commAllowance)}
          ${cell('Car Allowance', r.carAllowance)}
          ${cell('Total Salary', r.totalSalary)}
        </table>

        <p>
          Issued on employee request without liability
          to third parties.
        </p>

        <p>
          Authorized Signatory:
          ${safe(r.approvalName)}
          ${safe(r.positionName)}
        </p>

        <p class="note">
          Valid for one month from the date of issue.
          Any alterations invalidate this certificate.
        </p>
      </body>
      </html>`;
    },
  };
}
