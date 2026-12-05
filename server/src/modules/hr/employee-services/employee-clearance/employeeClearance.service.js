import { randomUUID } from 'node:crypto';

import {
  POOLS,
  withConnection as defaultRead,
  withTransaction as defaultWrite,
} from '../../../../database/oracle.js';

import { AppError } from '../../../../shared/errors/AppError.js';
import { toIsoDateOnly } from '../../../../shared/utils/date.js';

import * as defaultRepository from './employeeClearance.repository.js';

const fail = (status, code, message) => {
  throw new AppError(status, code, message);
};

const user = (a) => {
  const id = a?.userId ?? a?.user?.id ?? a?.id;

  if (!/^[1-9]\d{0,18}$/.test(String(id))) {
    fail(401, 'UNAUTHENTICATED', 'Authentication is required');
  }

  return String(id);
};

const flag = (v) => (v === 1 || v === '1' || String(v ?? '').toLowerCase() === 'on' ? 1 : 0);

const itemsByColumn = {
  employeeDept: {
    book_manuals: 'BOOK_MANUALS',
  },
  admin: {
    bank_loan: 'BANK_LOAN',
  },
};

const dateOut = toIsoDateOnly;

const toJsonSection = (key, row) => {
  if (!row) return null;

  const items = [];
  const flags = {};

  for (const col of defaultRepository.columns[key]) {
    flags[col] = flag(row[col]);

    if (flags[col]) {
      items.push(
        Object.entries(itemsByColumn[key] ?? {}).find(([, v]) => v === col)?.[0] ??
          col.toLowerCase(),
      );
    }
  }

  return {
    items,
    flags,
    comments: row.COMMENTS,
    cost: row.COST ?? null,
    approver: row.APPROVER,
    signature: row.APP_SIG,

    managerUserId:
      row[
        {
          employeeDept: 'EMP_MGR_USERID',
          quality: 'QLTY_MGR_USERID',
          warehouse: 'WH_MGR_USERID',
          accounts: 'ACC_MGR_USERID',
          admin: 'ADMIN_MGR_USERID',
        }[key]
      ],

    ...(key === 'employeeDept'
      ? {
          vacationFrom: dateOut(row.ATTRIBUTE1),
          vacationTo: dateOut(row.ATTRIBUTE2),
        }
      : {}),

    ...(key === 'admin'
      ? {
          appDate: dateOut(row.APP_DATE),
          visaExpiry: dateOut(row.ATTRIBUTE5),
        }
      : {}),
  };
};

const SUBJECTS = ['Email:', 'Oracle Access:', 'Tel. Extension:', 'Computer Data:', 'Domain User:'];

const state = (s) => String(s ?? '').toUpperCase();

const canEdit = (s) => ['DRAFT', 'REJECTED'].includes(state(s));

export function createEmployeeClearanceService({
  repository = defaultRepository,
  withConnection = defaultRead,
  withTransaction = defaultWrite,
  holds = async () => false,
} = {}) {
  const read = (callback) => withConnection(POOLS.LOW, callback);
  const write = (callback) => withTransaction(POOLS.LOW, callback);

  // Privileged access is separate from ordinary VIEW permission. It is resolved BEFORE a
  // connection is taken: holds() needs its own pooled connection, and acquiring it while
  // holding one deadlocks the pool when several requests arrive at once (the report's
  // overview counts timed out with 503).
  const privileged = async (auth) =>
    holds(user(auth), {
      moduleCode: 'HR',
      resourceCode: 'EMPLOYEE_CLEARANCE',
      actionCode: 'VIEW_ALL',
    });

  const assertScope = async (connection, auth, empNo, hasViewAll) => {
    if (!(await repository.isInScope(connection, user(auth), empNo, hasViewAll))) {
      fail(403, 'FORBIDDEN', 'Employee is outside your clearance scope');
    }
  };

  const assertVisible = async (connection, auth, header, hasViewAll) => {
    if (hasViewAll) return;

    if (!(await repository.isInScope(connection, user(auth), header.EMP_NO, false))) {
      fail(404, 'RESOURCE_NOT_FOUND', 'Employee clearance request not found');
    }
  };

  const normalize = async (connection, auth, body, hasViewAll) => {
    await assertScope(connection, auth, body.employee.empNo, hasViewAll);

    const employeeRecord = await repository.employee(connection, body.employee.empNo);

    if (!employeeRecord) {
      fail(404, 'RESOURCE_NOT_FOUND', 'Employee not found');
    }

    const managers = await repository.approvers(connection, 'department');

    const manager = managers.find((candidate) => candidate.NAME === body.departmentManager.name);

    if (
      !manager ||
      managers.filter((candidate) => candidate.NAME === body.departmentManager.name).length !== 1
    ) {
      fail(400, 'VALIDATION_ERROR', 'Select an unambiguous department manager from the lookup');
    }

    const destination = body.computerReceivedBy;
    let receiver;

    if (destination === 'it' || destination === 'none') {
      receiver = destination;
    } else {
      const allowed = await repository.computerDestinations(connection, user(auth), hasViewAll);

      receiver = allowed.some((option) => String(option.VALUE) === String(destination))
        ? String(destination)
        : null;
    }

    if (!receiver) {
      fail(400, 'VALIDATION_ERROR', 'Invalid computer destination');
    }

    const managerUserIds = {
      employeeDept:
        (await repository.supervisorUserId(connection, body.employee.empNo))?.USER_ID ?? null,
    };

    for (const sectionKey of ['quality', 'warehouse', 'accounts', 'admin']) {
      const options = await repository.approvers(connection, sectionKey);

      // Legacy get*Manager() reads row_array(), the first lookup row, and the
      // screen shows that same first approver: store its user id, not only for
      // a single-row lookup (which would leave the tab's manager id null).
      managerUserIds[sectionKey] = options[0]?.USER_ID ?? null;
    }

    const sections = {};

    for (const sectionKey of Object.keys(repository.columns)) {
      const sectionInput = body.sections?.[sectionKey] ?? {};
      const translations = itemsByColumn[sectionKey] ?? {};

      const selected = new Set(
        (sectionInput.items ?? []).map((item) => translations[item] ?? item.toUpperCase()),
      );

      sections[sectionKey] = {
        ...sectionInput,
        managerUserId: managerUserIds[sectionKey],
        vacationFrom: body.vacationFrom ?? null,
        vacationTo: body.vacationTo ?? null,

        flags: Object.fromEntries(
          repository.columns[sectionKey].map((col) => [col, selected.has(col) ? 1 : 0]),
        ),
      };
    }

    return {
      userId: user(auth),
      personId: employeeRecord.PERSON_ID,
      empNo: employeeRecord.EMPLOYEE_NUMBER,
      empName: employeeRecord.FULL_NAME,
      jobTitle: employeeRecord.JOB_TITLE,
      department: employeeRecord.DEPARTMENT_NAME,
      division: employeeRecord.DIVISION,

      // ATTRIBUTE2 is 0 for both "IT" and "No Computer" (comp_rec 0001/0002 in
      // legacy getComputer()) and 99 for an employee receiver.
      computerFlag: receiver === 'it' || receiver === 'none' ? 0 : 99,

      purpose: body.purpose,
      contact: body.contact,

      depMgrName: manager.NAME,
      depMgrNo: manager.EMP_NO,
      depMgrDate: body.departmentManager.date ?? null,
      depMgrSig: body.departmentManager.signature ?? '',

      compRec: receiver,
      compSig: body.computerSignature ?? '',

      itMgr: body.itManager?.name ?? '',
      itMgrDate: body.itManager?.date ?? null,
      itMgrSig: body.itManager?.signature ?? '',

      sections,

      itMatrix: body.itMatrix.map((item, index) => ({
        ...item,
        lineId: index + 1,
        subject: SUBJECTS[index],
      })),
    };
  };

  const present = (record) => {
    if (!record) return null;

    const header = record.header;

    return {
      headerId: String(header.HEADER_ID),
      referenceNo: header.REFERENCE_NO,
      empNo: header.EMP_NO,
      empName: header.EMP_NAME,
      jobTitle: header.JOB_TITLE,
      department: header.DEPARTMENT,
      division: header.ATTRIBUTE1,
      contact: header.CONTACT,
      purpose: header.ATTRIBUTE3,

      computerReturned: Number(header.ATTRIBUTE2) === 0,

      status: state(header.STATUS) === 'ACCEPTED' ? 'Approved' : header.STATUS,

      createdBy: String(header.CREATED_BY),

      vacationFrom: dateOut(record.sections.employeeDept?.ATTRIBUTE1),

      vacationTo: dateOut(record.sections.employeeDept?.ATTRIBUTE2),

      departmentManager: {
        name: header.DEP_MGR,
        empNo: header.DEPMGR_NO,
        date: dateOut(header.DEPMGR_DATE),
        signature: header.DEPMGR_SIG,
      },

      computerReceivedBy: header.COM_REC,
      computerSignature: header.COM_SIG ?? '',

      itManager: {
        name: header.IT_MGR,
        date: dateOut(header.ITMGR_DATE),
        signature: header.ITMGR_SIG,
      },

      itMatrix: record.itMatrix.map((item) => ({
        lineId: item.LINE_ID,
        subject: item.SUBJECT,
        action: item.SUBJECT_ACTION,
        accessTo: item.ACCESS_TO,
      })),

      sections: Object.fromEntries(
        Object.entries(record.sections).map(([sectionKey, sectionData]) => [
          sectionKey,
          toJsonSection(sectionKey, sectionData),
        ]),
      ),
    };
  };

  return {
    async create(auth, body) {
      const hasViewAll = await privileged(auth);

      return write(async (connection) => {
        const header = await normalize(connection, auth, body, hasViewAll);
        header.uuid = randomUUID();

        const id = await repository.insertHeader(connection, header);

        const referenceNo =
          `${header.division}/` +
          `${String(new Date().getUTCFullYear()).slice(-2)}/` +
          `${id.padStart(3, '0')}`;

        await repository.setReference(connection, id, referenceNo);

        await repository.insertWork(connection, id, header.userId, randomUUID());

        for (const line of header.itMatrix) {
          await repository.insertIT(connection, id, header, line);
        }

        for (const [sectionKey, section] of Object.entries(header.sections)) {
          await repository.writeSection(connection, sectionKey, id, header, section, false);
        }

        return {
          headerId: id,
          referenceNo,
          status: 'Draft',
        };
      });
    },

    async get(auth, id) {
      const hasViewAll = await privileged(auth);

      return read(async (connection) => {
        const record = await repository.getFull(connection, id);

        if (!record) {
          fail(404, 'RESOURCE_NOT_FOUND', 'Employee clearance request not found');
        }

        await assertVisible(connection, auth, record.header, hasViewAll);

        return present(record);
      });
    },

    async update(auth, id, body) {
      const hasViewAll = await privileged(auth);

      return write(async (connection) => {
        const row = await repository.getHeader(connection, id, true);

        if (!row) {
          fail(404, 'RESOURCE_NOT_FOUND', 'Employee clearance request not found');
        }

        await assertVisible(connection, auth, row, hasViewAll);

        if (!canEdit(row.STATUS)) {
          fail(409, 'STATE_CONFLICT', 'Request cannot be modified in its current status');
        }

        const header = await normalize(connection, auth, body, hasViewAll);
        const updated = await repository.updateHeader(connection, id, header);

        if (!updated.rowsAffected) {
          fail(409, 'STATE_CONFLICT', 'Request cannot be modified in its current status');
        }

        const existing = await repository.getFull(connection, id);

        for (const line of header.itMatrix) {
          await repository.updateIT(connection, id, header, line);
        }

        for (const [sectionKey, section] of Object.entries(header.sections)) {
          await repository.writeSection(
            connection,
            sectionKey,
            id,
            header,
            section,
            !!existing.sections[sectionKey],
          );
        }

        return {
          headerId: String(id),
          updated: true,
        };
      });
    },

    async remove(auth, id) {
      const hasViewAll = await privileged(auth);

      return write(async (connection) => {
        const header = await repository.getHeader(connection, id, true);

        if (!header) {
          fail(404, 'RESOURCE_NOT_FOUND', 'Employee clearance request not found');
        }

        await assertVisible(connection, auth, header, hasViewAll);

        if (!canEdit(header.STATUS)) {
          fail(409, 'STATE_CONFLICT', 'Request cannot be deleted in its current status');
        }

        return {
          headerId: String(id),
          deleted: await repository.remove(connection, id),
        };
      });
    },

    async list(auth, query) {
      const hasViewAll = await privileged(auth);

      return read(async (connection) => {
        const result = await repository.list(connection, user(auth), hasViewAll, query);

        return {
          page: query.page,
          pageSize: query.pageSize,
          total: result.total,

          items: result.items.map((item) => ({
            headerId: String(item.HEADER_ID),
            referenceNo: item.REFERENCE_NO,
            empNo: item.EMP_NO,
            empName: item.EMP_NAME,
            jobTitle: item.JOB_TITLE,
            department: item.DEPARTMENT,
            contact: item.CONTACT,
            division: item.DIVISION,
            purpose: item.PURPOSE,

            computerReturned: Number(item.COMPUTER_FLAG) === 0,

            status: state(item.STATUS) === 'ACCEPTED' ? 'Approved' : item.STATUS,

            vacationFrom: dateOut(item.VACATION_FROM),
            vacationTo: dateOut(item.VACATION_TO),

            pendingAt: null,
            workflowStarted: null,
            workflowEnded: null,

            createdAt: item.CREATION_DATE,
          })),
        };
      });
    },

    async employees(auth, query) {
      const hasViewAll = await privileged(auth);

      return read(async (connection) => {
        const result = await repository.employees(connection, user(auth), hasViewAll, query);

        return {
          page: query.page,
          pageSize: query.pageSize,
          total: result.total,

          items: result.items.map((item) => ({
            empNo: item.EMPLOYEE_NUMBER,
            fullName: item.FULL_NAME,
            jobTitle: item.JOB_TITLE,
            department: item.DEPARTMENT,
            division: item.DIVISION,
            userEmail: item.EMAIL_ADDRESS,
          })),
        };
      });
    },

    async employee(auth, empNo) {
      const hasViewAll = await privileged(auth);

      return read(async (connection) => {
        if (!(await repository.isInScope(connection, user(auth), empNo, hasViewAll))) {
          fail(404, 'RESOURCE_NOT_FOUND', 'Employee not found');
        }

        const employeeRecord = await repository.employee(connection, empNo);

        if (!employeeRecord) {
          fail(404, 'RESOURCE_NOT_FOUND', 'Employee not found');
        }

        return {
          empNo: employeeRecord.EMPLOYEE_NUMBER,
          fullName: employeeRecord.FULL_NAME,
          jobTitle: employeeRecord.JOB_TITLE,
          department: employeeRecord.DEPARTMENT_NAME,
          division: employeeRecord.DIVISION,
          userEmail: employeeRecord.EMAIL_ADDRESS,
          personId: employeeRecord.PERSON_ID,
          directManager: employeeRecord.SUPERVISOR_NAME,

          supervisorUserId: (await repository.supervisorUserId(connection, empNo))?.USER_ID ?? null,
        };
      });
    },

    async approvers(auth, section) {
      user(auth);

      return read(async (connection) => ({
        section,

        items: (await repository.approvers(connection, section)).map((item) => ({
          name: item.NAME,
          empNo: item.EMP_NO,
          userId: item.USER_ID,
        })),
      }));
    },

    async computerDestinations(auth) {
      const userId = user(auth);
      const canViewAll = await privileged(auth);

      return read(async (connection) =>
        [
          ...(await repository.computerDestinations(connection, userId, canViewAll)).map(
            (item) => ({
              value: String(item.VALUE),
              label: item.LABEL,
              kind: 'employee',
            }),
          ),

          {
            value: 'it',
            label: 'IT',
            kind: 'it',
          },

          {
            value: 'none',
            label: 'No Computer',
            kind: 'none',
          },
        ].sort((a, b) => a.label.localeCompare(b.label)),
      );
    },
  };
}
