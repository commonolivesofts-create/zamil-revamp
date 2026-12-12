import assert from 'node:assert/strict';
import { statusLabel } from '../../src/modules/hr/recruitment/orientation-training/orientationTraining.rules.js';

const copy = (value) => structuredClone(value);

// `departments` maps employee numbers to an ORGANIZATION_ID for the same-department rule.
// `identityStart` starts the identity columns above the existing rows (they need not follow
// MAX(id) + 1, as on TEST where the shared-service header identity is far above its maximum).
export function installOrientationTrainings(
  store,
  { hrUserIds = [], departments = {}, identityStart } = {},
) {
  store.state.orientationDepartments = { ...departments };
  // Identity values are never reused and survive rollbacks, so they live outside `state`.
  const identity = {};
  const nextIdentity = (key, rows, field) => {
    identity[key] ??=
      identityStart ?? rows.reduce((max, row) => Math.max(max, Number(row[field])), 0) + 1;
    return String(identity[key]++);
  };
  store.state.orientationTrainings = {
    headers: { Y: [], N: [] },
    lines: { Y: [], N: [] },
    flags: [],
  };
  store.state.orientationHrUserIds = [...hrUserIds];
  store.failures.orientation = {};
  const state = () => store.state.orientationTrainings;
  const flagFor = (headerId) => state().flags.find((item) => item.headerId === headerId);
  const headerFor = (variant, headerId) =>
    state().headers[variant].find((item) => item.headerId === headerId);

  const repository = {
    TABLES: {
      Y: { tableName: 'SHARED' },
      N: { tableName: 'PRODUCTION' },
    },
    async resolveFlag(_connection, empNo) {
      // Legacy saves every new request in the PRODUCTION tables.
      return empNo === 'MISSING' ? null : 'N';
    },
    async findEmployee(_connection, empNo) {
      if (empNo === 'MISSING') return null;
      return {
        empNo,
        section: 'Manufacturing',
        division: 'Production',
        empname: `Employee ${empNo}`,
        personId: '7001',
        empType: 'Employee',
        position: 'Technician',
        startDate: '2026-01-01',
      };
    },
    async findActorName(_connection, employeeNumber) {
      return (
        store.state.users.find((user) => user.employeeNumber === employeeNumber)?.fullName ??
        'Test Actor'
      );
    },
    async insertHeader(_connection, table, input) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      const headerId = nextIdentity(`header${variant}`, state().headers[variant], 'headerId');
      state().headers[variant].push({ ...input, headerId, status: 'Draft', reference: null });
      if (store.failures.orientation.insertHeader) throw new Error('injected header failure');
      return headerId;
    },
    async setReference(_connection, table, headerId, division) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      const header = headerFor(variant, headerId);
      header.reference = `${division}/26/${String(headerId).padStart(3, '0')}`;
      return header.reference;
    },
    async registerFlag(_connection, headerId, tableName) {
      state().flags.push({ headerId, tableName });
      if (store.failures.orientation.insertFlag) throw new Error('injected flag failure');
    },
    async insertLine(_connection, table, input) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      assert.equal('lineId' in input, false, 'DEP_LINE_ID comes from the identity column');
      const lineId = nextIdentity(`line${variant}`, state().lines[variant], 'lineId');
      state().lines[variant].push({ ...input, lineId });
      if (store.failures.orientation.insertLine) throw new Error('injected line failure');
    },
    async findTableName(_connection, headerId) {
      return flagFor(headerId)?.tableName ?? null;
    },
    async findHeader(_connection, table, headerId, { forUpdate = false } = {}) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      const header = headerFor(variant, headerId);
      // A test may change the row here to simulate another request committing in between.
      if (header && forUpdate) store.beforeHeaderLock?.(header);
      return header
        ? { ...copy(header), rawStatus: header.status, status: statusLabel(header.status) }
        : null;
    },
    async headerExists(_connection, table, headerId) {
      return Boolean(headerFor(table.tableName === 'SHARED' ? 'Y' : 'N', headerId));
    },
    async listLines(_connection, table, headerId) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      // The real repository reads HEAD_EMP_NUMBER back as departmentHeadEmpNo.
      return copy(state().lines[variant].filter((line) => line.headerId === headerId)).map(
        ({ headEmpNo, ...line }) => ({
          ...line,
          departmentHeadEmpNo: line.departmentHeadEmpNo ?? headEmpNo ?? null,
        }),
      );
    },
    async isSameDepartment(_connection, { actorEmployeeNumber, subjectEmployeeNumber }) {
      const departments = store.state.orientationDepartments;
      return (
        departments[actorEmployeeNumber] !== undefined &&
        departments[actorEmployeeNumber] === departments[subjectEmployeeNumber]
      );
    },
    async updateHeader(_connection, table, input) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      const header = headerFor(variant, input.headerId);
      if (!header) return false;
      // Mirrors the status predicate of the UPDATE.
      if (['Inprocess', 'Approved'].includes(statusLabel(header.status))) return false;
      Object.assign(header, input, { status: 'Draft' });
      if (store.failures.orientation.updateHeader) throw new Error('injected update failure');
      return true;
    },
    async deleteLines(_connection, table, headerId) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      state().lines[variant] = state().lines[variant].filter((line) => line.headerId !== headerId);
      if (store.failures.orientation.deleteLines) throw new Error('injected line delete failure');
    },
    async deleteFlag(_connection, headerId) {
      state().flags = state().flags.filter((item) => item.headerId !== headerId);
    },
    async deleteHeader(_connection, table, headerId) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      const previous = state().headers[variant].length;
      state().headers[variant] = state().headers[variant].filter(
        (item) => !(item.headerId === headerId && statusLabel(item.status) === 'Draft'),
      );
      if (store.failures.orientation.deleteHeader)
        throw new Error('injected header delete failure');
      return previous !== state().headers[variant].length;
    },
    async deleteLine(_connection, table, headerId, lineId) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      const previous = state().lines[variant].length;
      state().lines[variant] = state().lines[variant].filter(
        (line) => line.headerId !== headerId || line.lineId !== lineId,
      );
      return previous !== state().lines[variant].length;
    },
    async isHrUser(_connection, userId) {
      return store.state.orientationHrUserIds.includes(userId);
    },
    async listTrainings(_connection, table, query) {
      const variant = table.tableName === 'SHARED' ? 'Y' : 'N';
      const matches = state().headers[variant].filter((header) => {
        if (
          query.createdBy !== null &&
          header.createdBy !== query.createdBy &&
          header.createdBy !== query.createdByEmployeeNumber
        )
          return false;
        if (
          query.filters.status &&
          statusLabel(header.status) !== statusLabel(query.filters.status)
        )
          return false;
        if (query.filters.empNo && header.empNo !== query.filters.empNo) return false;
        if (query.filters.empType && header.empType !== query.filters.empType) return false;
        if (
          query.filters.search &&
          !`${header.empname} ${header.section} ${header.division}`
            .toUpperCase()
            .includes(query.filters.search.replaceAll('%', '').toUpperCase())
        )
          return false;
        return true;
      });
      return {
        total: matches.length,
        items: copy(matches.slice(query.offset, query.offset + query.limit)).map((header) => ({
          ...header,
          rawStatus: header.status,
          status: statusLabel(header.status),
          pendingAt: header.pendingAt ?? null,
        })),
      };
    },
    async listEmployees(_connection, { employeeNumber }) {
      const all = ['E-100Y', 'E-STAFF'].map((empNo) => ({
        empNo,
        fullName: `Employee ${empNo}`,
        personId: '7001',
      }));
      return employeeNumber === null ? all : all.filter((item) => item.empNo === employeeNumber);
    },
    async listManagers() {
      return [{ empNo: '1153', fullName: 'Manager Example' }];
    },

    // --- New-hire journey -----------------------------------------------------------------
    async findOfferStatus(_connection, offerId) {
      return store.state.orientationOffers[offerId] ?? null;
    },
    async findOrientationForOffer(_connection, offerId) {
      return (
        state().headers.N.find(
          (header) => header.offerId === offerId && header.status !== 'Cancelled',
        )?.headerId ?? null
      );
    },
    async setOfferLink(_connection, headerId, offerId) {
      headerFor('N', headerId).offerId = offerId;
    },
    async startActivities(_connection, headerId) {
      let count = 0;
      for (const line of state().lines.N) {
        if (line.headerId === headerId && !line.activityStatus) {
          line.activityStatus = 'PENDING';
          count += 1;
        }
      }
      return count;
    },
    async findHeadUsers() {
      return [];
    },
    async findActiveUserIdByEmployeeNumber(_connection, empNo) {
      return (
        store.state.users.find(
          (user) => String(user.employeeNumber) === String(empNo) && user.status !== 'DISABLED',
        )?.userId ?? null
      );
    },
    async findEmployeeEmail(_connection, empNo) {
      return (
        store.state.orientationEmails?.[empNo] ??
        store.state.users.find((user) => String(user.employeeNumber) === String(empNo))?.email ??
        null
      );
    },
    async findUserEmail(_connection, userId) {
      const user = store.state.users.find((item) => String(item.userId) === String(userId));
      if (!user) return null;
      return user.email ?? store.state.orientationEmails?.[user.employeeNumber] ?? null;
    },
    async lockScheduleHeader(_connection, headerId) {
      return Boolean(headerFor('N', headerId));
    },
    async listHeadActivities(_connection, { headEmpNo, state: wanted }) {
      return state()
        .lines.N.filter((line) => String(line.departmentHeadEmpNo) === String(headEmpNo))
        .filter((line) => statusLabel(headerFor('N', line.headerId)?.status) === 'Approved')
        .filter((line) =>
          wanted === 'DONE'
            ? ['COMPLETED', 'NOT_COMPLETED'].includes(line.activityStatus)
            : line.activityStatus === 'PENDING',
        )
        .map((line) => ({ ...copy(line), activity: line.department }));
    },
    async findActivity(_connection, headerId, lineId) {
      const line = state().lines.N.find(
        (item) => item.headerId === headerId && item.lineId === lineId,
      );
      if (!line) return null;
      const header = headerFor('N', headerId);
      return {
        ...copy(line),
        activity: line.department,
        empNo: header?.empNo ?? null,
        empname: header?.empname ?? null,
        reference: header?.reference ?? null,
        createdBy: header?.createdBy ?? null,
        headerStatus: header?.status,
      };
    },
    async setActivityOutcome(_connection, { headerId, lineId, outcome, remarks, actedBy }) {
      const line = state().lines.N.find(
        (item) => item.headerId === headerId && item.lineId === lineId,
      );
      Object.assign(line, { activityStatus: outcome, activityRemarks: remarks, actedBy });
      return true;
    },
    async rescheduleActivity(
      _connection,
      { headerId, lineId, fromDate, toDate, orientationDays: days, remarks, actedBy },
    ) {
      const line = state().lines.N.find(
        (item) => item.headerId === headerId && item.lineId === lineId,
      );
      Object.assign(line, { fromDate, toDate, orientationDays: days, remarks, actedBy });
      return true;
    },
    async delegateActivity(
      _connection,
      { headerId, lineId, trainerEmpNo, trainerName, remarks, actedBy },
    ) {
      const line = state().lines.N.find(
        (item) => item.headerId === headerId && item.lineId === lineId,
      );
      Object.assign(line, {
        departmentHeadEmpNo: trainerEmpNo,
        headEmpNo: trainerEmpNo,
        departmentHead: trainerName,
        remarks,
        actedBy,
      });
      return true;
    },
    async activityProgress(_connection, headerId) {
      const lines = state().lines.N.filter((line) => line.headerId === headerId);
      const count = (status) => lines.filter((line) => line.activityStatus === status).length;
      return {
        total: lines.length,
        completed: count('COMPLETED'),
        notCompleted: count('NOT_COMPLETED'),
        pending: count('PENDING'),
      };
    },
    async findLatestScheduleForEmployee(_connection, empNo) {
      return (
        state()
          .headers.N.filter((header) => header.empNo === empNo)
          .at(-1)?.headerId ?? null
      );
    },
  };
  store.state.orientationOffers = {};

  store.orientationTrainingRepository = repository;
  store.seedOrientationTraining = ({ header = {}, lines = [], flag = 'Y' } = {}) => {
    const headerId = String(header.headerId ?? state().headers[flag].length + 1);
    const tableName = flag === 'Y' ? 'SHARED' : 'PRODUCTION';
    state().headers[flag].push({
      headerId,
      empNo: 'E-100Y',
      section: 'Manufacturing',
      empname: 'Employee E-100Y',
      fromOrient: '25-Oct-2026',
      toOrient: '30-Oct-2026',
      startDate: '01-Oct-2026',
      orientationBy: 'Test Actor',
      createdBy: '100',
      status: 'Draft',
      reference: `Production/26/${headerId.padStart(3, '0')}`,
      ...header,
    });
    state().flags.push({ headerId, tableName });
    for (const [index, line] of lines.entries()) {
      state().lines[flag].push({
        headerId,
        lineId: String(index + 1),
        department: 'Safety',
        ...line,
      });
    }
    return headerId;
  };
}
