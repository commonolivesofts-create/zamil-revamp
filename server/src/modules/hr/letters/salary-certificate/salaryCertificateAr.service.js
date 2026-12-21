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

import { repository as defaultRepository } from './salaryCertificateAr.repository.js';

import { ascii } from './salaryCertificateAr.validation.js';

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
    !employee.FULL_NAME_AR?.trim() ||
    !employee.POSITION_ARABIC?.trim() ||
    !employee.NATIONALITY_AR?.trim() ||
    !employee.JOINING_DATE
  ) {
    throw createAppError(
      400,
      'AR_TRANSLATION_REQUIRED',
      'Employee requires complete Arabic name, nationality, position and joining date',
    );
  }

  // Legacy prints a blank ID / Passport No. when the master has none; do not
  // block the certificate (TEST employee data has no identity for most people).
  const nationalIdentifier = selectEmployeeIdentity(employee, employee.NATION_EN);

  return {
    employeeNo: ascii(String(employee.EMPLOYEE_NUMBER)),

    employeeName: employee.FULL_NAME_AR,

    nationality: employee.NATIONALITY_AR,

    nationalIdentifier: nationalIdentifier ? String(ascii(nationalIdentifier)) : '',

    jobTitle: employee.POSITION_ARABIC,

    joiningDate: employee.JOINING_DATE,

    division: employee.DIVISION,

    ...calculateSalaryBreakdown(employee, { normalize: ascii }),
  };
};

const safe = escapeHtml;

const arabic = (s) => String(s ?? '').replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

const actor = (auth) => resolveHrActorId(auth);

export function createSalaryCertificateService({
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
    const employeeNo = ascii(body.employeeNo);

    const matches = await repository.employee(connection, employeeNo);

    if (matches.length !== 1) {
      throw createAppError(
        matches.length ? 409 : 404,
        matches.length ? 'AMBIGUOUS_EMPLOYEE' : 'EMPLOYEE_NOT_FOUND',
        matches.length ? 'Employee translation is ambiguous' : 'Employee not found',
      );
    }

    const data = snapshot(matches[0]);

    if (ascii(body.joiningDate) !== data.joiningDate) {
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

    const matched = eligible.filter((signer) => signer.FULL_NAME_AR === body.approvalName);

    if (matched.length !== 1 || !matched[0].POSITION_ARABIC) {
      throw createAppError(
        400,
        'INVALID_APPROVER',
        'Select an eligible approver with an Arabic position',
      );
    }

    const certDate = Object.hasOwn(body, 'certDate') ? body.certDate : today();

    return {
      ...data,

      certDate,

      toEmpName: ascii(body.toEmpName),

      approvalName: matched[0].FULL_NAME_AR,

      approvalPosition: matched[0].POSITION_ARABIC,

      ...(Object.hasOwn(body, 'empNameList')
        ? {
            empNameList: ascii(body.empNameList),
          }
        : {}),
    };
  };

  return {
    read,

    list: async (q, auth) => {
      const isHr = Boolean(auth && (await hrCheck(auth)));
      if (!isHr && !auth?.employeeNumber) {
        return { items: [], page: q.page, pageSize: q.pageSize, total: 0 };
      }
      const scopedEmployeeNo = isHr
        ? q.employeeNo
          ? ascii(q.employeeNo)
          : undefined
        : ascii(auth.employeeNumber);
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

        // Existing database-generated identity.
        // No new sequence or table is created.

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
        const matches = await repository.employee(connection, ascii(empNo));

        if (!matches.length) {
          throw createAppError(404, 'EMPLOYEE_NOT_FOUND', 'Employee not found');
        }

        if (matches.length !== 1) {
          throw createAppError(409, 'AMBIGUOUS_EMPLOYEE', 'Employee translation is ambiguous');
        }

        const employee = matches[0];
        const employeeSnapshot = snapshot(employee);

        return {
          ...employeeSnapshot,
          division: businessUnitDisplay(employeeSnapshot.division),

          name: employee.FULL_NAME,
          nameAr: employeeSnapshot.employeeName,

          nationality: employee.NATION_EN,
          nationalityAr: employeeSnapshot.nationality,

          position: employee.POSITION_NAME,
          positionAr: employeeSnapshot.jobTitle,

          joiningDateAr: employee.JOINING_DATE_AR,
        };
      }),

    employees: (q) =>
      withConnection(POOLS.LOW, async (connection) =>
        (
          await repository.picker(connection, {
            ...q,
            q: ascii(q.q || ''),
          })
        ).map((row) => ({
          employeeNo: ascii(String(row.EMPLOYEE_NUMBER)),
          // The picker shows the certificate language's name; fall back to English.
          name: row.FULL_NAME_AR || row.FULL_NAME,
        })),
      ),

    approvers: () =>
      withConnection(POOLS.LOW, async (connection) =>
        (await repository.signers(connection)).map((row) => ({
          employeeNo: ascii(String(row.EMPLOYEE_NUMBER)),

          nameAr: row.FULL_NAME_AR,

          positionAr: row.POSITION_ARABIC,
        })),
      ),

    print: async (id, auth) => {
      const r = await read(id, auth);

      const a = (v) => safe(arabic(v));

      const tr = (label, value) =>
        `<tr>
          <th>${safe(label)}</th>
          <td>${a(value)}</td>
        </tr>`;

      return `
<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <title>شهادة الراتب</title>

  <style>
    @page {
      size: A4;
      margin: 10mm;
    }

    body {
      font-family: Arial, sans-serif;
      direction: rtl;
      margin: 25mm auto;
      max-width: 180mm;
      color: #222;
    }

    h1 {
      text-align: center;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
    }

    th, td {
      border: 1px solid #aaa;
      padding: 8px;
      text-align: right;
    }

    th {
      width: 43%;
    }

    .note {
      color: #b22;
      margin-top: 25px;
    }
  </style>
</head>

<body>
  <h1>شهادة الراتب</h1>

  <p>
    الرقم المرجعي: ${a(r.refNo)}
    التاريخ: ${a(r.certDate)}
  </p>

  <p>
    <b>إلى</b> ${safe(r.toEmpName)}
  </p>

  <h2>المعلومات الشخصية</h2>

  <table>
    ${tr('الاسم', r.employeeName)}
    ${tr('رقم الموظف', r.employeeNo)}
    ${tr('الجنسية', r.nationality)}
    ${tr('رقم الهوية', r.nationalIdentifier)}
  </table>

  <h2>معلومات الوظيفة</h2>

  <table>
    ${tr('المسمى الوظيفي', r.jobTitle)}
    ${tr('تاريخ التعيين', r.joiningDate)}
    ${tr('القسم', r.division)}
  </table>

  <h2>معلومات الراتب</h2>

  <table>
    ${tr('الراتب الأساسي', r.basicSalary)}
    ${tr('بدل السكن', r.housingAllowance)}
    ${tr('بدل المواصلات', r.transportAllowance)}
    ${tr('بدل الاتصال', r.commAllowance)}
    ${tr('بدل السيارة', r.carAllowance)}
    ${tr('إجمالي الراتب (ريال سعودي)', r.totalSalary)}
  </table>

  <p>
    ${safe(r.approvalName)}
    —
    ${safe(r.positionName)}
  </p>

  <p class="note">
    هذه الشهادة صادرة بناءً على طلب الموظف
    دون أي مسؤولية على الشركة تجاه الغير.
  </p>
</body>
</html>`;
    },
  };
}
