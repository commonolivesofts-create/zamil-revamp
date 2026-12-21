import { randomInt } from 'node:crypto';

import { POOLS, withConnection, withTransaction } from '../../../../database/oracle.js';

import { AppError } from '../../../../shared/errors/AppError.js';
import { resolveHrActorId } from '../../shared/hrActor.js';
import { businessUnitDisplay } from '../../shared/businessUnitDisplay.js';
import { assertRecordAccess } from '../letterOwnership.js';

import { repository as defaultRepository } from './warningLetter.repository.js';

import { normalizeBody } from './warningLetter.validation.js';

const fail = (status, code, message, details) => new AppError(status, code, message, details);

const check = (auth) =>
  resolveHrActorId(auth, {
    required: true,
    missingMessage: 'Authentication required',
  });

const displayBusinessUnit = (row) =>
  row ? { ...row, emp_div: businessUnitDisplay(row.emp_div) } : row;

const validation = (fn) => {
  try {
    return fn();
  } catch (error) {
    if (error.field) {
      throw fail(400, error.code, 'Validation failed', [
        {
          field: error.field,
          message: error.message,
        },
      ]);
    }

    throw error;
  }
};

const bilingual = {
  title: {
    en: 'Warning Letter',
    ar: 'إنذار خطي',
  },

  reference: {
    en: 'Ref. No',
    ar: 'رقم المرجع',
  },

  date: {
    en: 'Date',
    ar: 'التاريخ',
  },

  warning_no: {
    en: 'Warning No',
    ar: 'رقم الإنذار',
  },

  written: {
    en: 'Written',
    ar: 'إنذار كتابي',
  },

  employee_name: {
    en: 'Employee Name',
    ar: 'اسم الموظف',
  },

  job_title: {
    en: 'Job Title',
    ar: 'الوظيفة',
  },

  employee_no: {
    en: 'Employee No',
    ar: 'الرقم الوظيفي',
  },

  policy: {
    en: 'Due to not following company rules and regulations, this warning letter is issued as per the policy for the reason(s) ticked below:',
    ar: 'نظراً لعدم الالتزام بقوانين وأنظمة الشركة، تم إصدار هذا الإنذار حسب السياسة للأسباب الموضحة أدناه:',
  },

  reasons: {
    irregular_flag: {
      en: 'Irregular on Duty',
      ar: 'التأخير المتكرر في الحضور أو الانصراف',
    },

    absent_flag: {
      en: 'Absent without permission',
      ar: 'الغياب بدون إذن',
    },

    eating_flag: {
      en: 'Eating in prohibited place',
      ar: 'الأكل في غير المكان المحدد',
    },

    delaying_flag: {
      en: 'Delaying assigned job',
      ar: 'التأخير في أداء العمل',
    },

    make_problems_flag: {
      en: 'Creating problems at work',
      ar: 'إحداث مشاكل في مكان العمل',
    },
  },

  action: {
    en: 'Action',
    ar: 'الإجراء',
  },

  others: {
    en: 'Others',
    ar: 'أخرى',
  },
};

export function createWarningLetterService({
  repository = defaultRepository,
  withConnection: connectionRunner = withConnection,
  withTransaction: transactionRunner = withTransaction,
  hrCheck = async () => false,
} = {}) {
  const read = async (id, auth) => {
    const isHr = Boolean(auth && (await hrCheck(auth)));
    return connectionRunner(POOLS.LOW, async (connection) => {
      const row = await repository.read(connection, id);

      if (!row) {
        throw fail(404, 'RESOURCE_NOT_FOUND', 'Warning letter not found');
      }

      assertRecordAccess(auth, [row.created_by, row.emp_no], isHr);
      return displayBusinessUnit(row);
    });
  };

  return {
    read,

    print: async (id, auth) => ({
      ...(await read(id, auth)),
      labels: bilingual,
    }),

    employees: async (query) =>
      connectionRunner(POOLS.LOW, (connection) => repository.employees(connection, query)),

    employee: async (empNo) =>
      connectionRunner(POOLS.LOW, async (connection) => {
        const employee = await repository.employee(connection, empNo);

        if (!employee) {
          throw fail(404, 'EMP_NOT_FOUND', 'Employee not found');
        }

        return {
          ...displayBusinessUnit(employee),
          warning_no: await repository.nextWarning(connection, empNo),
        };
      }),

    list: async (query, auth) => {
      const isHr = Boolean(auth && (await hrCheck(auth)));
      if (!isHr && !auth?.employeeNumber) {
        return { items: [], page: query.page, pageSize: query.pageSize, total: 0 };
      }
      const scopedQuery = isHr ? query : { ...query, emp_no: auth.employeeNumber };
      return connectionRunner(POOLS.LOW, async (connection) => {
        const page = await repository.list(connection, scopedQuery);
        return { ...page, rows: page.rows.map(displayBusinessUnit) };
      });
    },

    create: async (body, auth) => {
      const currentActor = check(auth);

      const payload = validation(() => normalizeBody(body, true));

      return transactionRunner(POOLS.LOW, async (connection) => {
        const employee = await repository.employee(connection, payload.emp_no, true);

        if (!employee) {
          throw fail(400, 'EMP_NOT_FOUND', 'Employee not found', [
            {
              field: 'emp_no',
              message: 'Employee not found',
            },
          ]);
        }

        const warningNo = await repository.nextWarning(connection, payload.emp_no);

        const id = await repository.insert(connection, payload, employee, warningNo, currentActor);

        let saved = false;

        for (let attempt = 0; attempt < 2; attempt++) {
          const referenceNo = `ZPIL/${id}/${randomInt(1000, 10000)}`;

          try {
            await repository.setReference(connection, id, referenceNo);

            saved = true;
            break;
          } catch (error) {
            if (error.errorNum !== 1) {
              throw error;
            }
          }
        }

        if (!saved) {
          throw fail(409, 'REFERENCE_CONFLICT', 'Reference number collision');
        }

        return displayBusinessUnit(await repository.read(connection, id));
      });
    },

    update: async (id, body, auth) => {
      const currentActor = check(auth);
      const isHr = Boolean(auth && (await hrCheck(auth)));

      return transactionRunner(POOLS.LOW, async (connection) => {
        const before = await repository.read(connection, id);

        if (!before) {
          throw fail(404, 'RESOURCE_NOT_FOUND', 'Warning letter not found');
        }

        assertRecordAccess(auth, [before.created_by, before.emp_no], isHr);

        const payload = validation(() =>
          normalizeBody(
            {
              ...before,
              ...body,
            },
            false,
          ),
        );

        await repository.update(connection, id, payload, currentActor);

        return displayBusinessUnit(await repository.read(connection, id));
      });
    },

    remove: async (id, auth) => {
      const isHr = Boolean(auth && (await hrCheck(auth)));
      return transactionRunner(POOLS.LOW, async (connection) => {
        const before = await repository.read(connection, id);
        if (!before) {
          throw fail(404, 'RESOURCE_NOT_FOUND', 'Warning letter not found');
        }
        assertRecordAccess(auth, [before.created_by, before.emp_no], isHr);

        const result = await repository.remove(connection, id);

        if (!result.rowsAffected) {
          throw fail(404, 'RESOURCE_NOT_FOUND', 'Warning letter not found');
        }

        return {
          id: Number(id),
        };
      });
    },
  };
}
