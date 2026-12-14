import assert from 'node:assert/strict';

// Dates are bound and selected as 'YYYY-MM-DD' strings (TO_DATE/TO_CHAR), so the fake stores them as is.
const storedDate = (value) => value;
const readDate = (value) => value ?? null;

// The 20 criteria of a form type (fictional texts), as saved by a legacy evaluation of that type.
export const testCriteria = (prefix = 'Criterion') =>
  Array.from({ length: 20 }, (_, index) => ({
    param: `${prefix} ${index + 1}`,
    paramAr: `معيار ${index + 1}`,
  }));

// `departments` maps employee numbers to an ORGANIZATION_ID for the same-department rule.
// `criteria` maps form types to their criteria; a type without an entry has none.
export function installProbationEvaluations(
  store,
  {
    hrEmployeeNumbers = [],
    departments = {},
    identityStart,
    criteria = { Engineers_Staff: testCriteria() },
  } = {},
) {
  store.state.probationEvaluations = { headers: [], lines: [] };
  store.state.probationHrEmployeeNumbers = [...hrEmployeeNumbers];
  store.state.probationDepartments = { ...departments };
  store.state.probationCriteria = { ...criteria };
  const table = () => store.state.probationEvaluations;
  const headerOf = (headerId) => table().headers.find((header) => header.headerId === headerId);
  const linesOf = (headerId) => table().lines.filter((line) => line.headerId === headerId);
  // The repository resolves the signed-in user by EMPLOYEE_NUMBER (XX_DIGI_EMP_MASTER.USER_ID is
  // the legacy EBS ID, not this application's user ID).
  const requestorFor = (employeeNumber) => {
    const employee = store.state.employees.find((item) => item.employeeNumber === employeeNumber);
    return employee
      ? {
          fullName: employee.fullName,
          emailAddress: employee.email,
          employeeNumber: employee.employeeNumber,
        }
      : null;
  };
  const hierarchyOf = (employeeNumber) =>
    requestorFor(employeeNumber)
      ? store.state.employees
          .filter((item) => item.employeeNumber !== employeeNumber)
          .map((item) => ({
            hierarchyLevel: 2,
            userId: null,
            employeeNumber: item.employeeNumber,
            fullName: item.fullName,
          }))
      : [];
  const matches = (header, filters) => {
    if (filters.search) {
      const haystack = [
        header.employeeName,
        header.employeeNumber,
        header.jobTitle,
        header.department,
      ]
        .join(' ')
        .toUpperCase();
      const query = filters.search.replaceAll('%', '').replaceAll('_', '').toUpperCase();
      if (!haystack.includes(query)) return false;
    }
    if (filters.requestStatus && header.requestStatus !== filters.requestStatus) return false;
    if (filters.formType && header.formType !== filters.formType) return false;
    if (filters.empNumber && header.employeeNumber !== filters.empNumber) return false;
    if (filters.department && header.department?.toUpperCase() !== filters.department.toUpperCase())
      return false;
    if (filters.dateFrom && header.createdDate < filters.dateFrom) return false;
    if (filters.dateTo && header.createdDate > filters.dateTo) return false;
    return true;
  };

  // Identity columns (GENERATED ALWAYS): values are never reused, survive rollbacks and need not
  // follow MAX(id) + 1. `identityStart` lets a test start them far above the existing rows.
  const identity = { header: identityStart, line: identityStart };
  const nextIdentity = (key, rows, idOf) => {
    identity[key] ??= rows.reduce((max, row) => Math.max(max, Number(idOf(row))), 0) + 1;
    return String(identity[key]++);
  };

  const repository = {
    async findRequestor(_connection, employeeNumber) {
      return requestorFor(employeeNumber);
    },
    async insertHeader(_connection, input) {
      const headerId = nextIdentity('header', table().headers, (header) => header.headerId);
      table().headers.push({
        ...input,
        headerId,
        createdDate: '2026-10-19',
        createdAt: '19-Oct-26',
        requestStatus: 'DRAFT',
      });
      if (store.failures.probationInsertAfterHeader) throw new Error('injected insert failure');
      return headerId;
    },
    async insertLine(_connection, input) {
      assert.equal('lineId' in input, false, 'LINE_ID is GENERATED ALWAYS and must not be sent');
      const lineId = nextIdentity('line', table().lines, (line) => line.lineId);
      table().lines.push({ ...input, lineId });
      if (store.failures.probationInsertAfterLine) throw new Error('injected line failure');
    },
    async findHeader(_connection, headerId) {
      const header = headerOf(headerId);
      if (!header) return null;
      return {
        headerId: header.headerId,
        uuid: header.uuid,
        formDate: readDate(header.formDate),
        employeeName: header.employeeName,
        employeeNumber: header.employeeNumber,
        empId: header.empId,
        grade: header.grade,
        evaluationPeriod: header.evaluationPeriod,
        formType: header.formType,
        totalRating: header.totalRating,
        comment: header.comment,
        comments: header.comments,
        jobTitle: header.jobTitle,
        department: header.department,
        fromDate: readDate(header.fromDate),
        toDate: readDate(header.toDate),
        requestStatus: header.requestStatus,
        createdAt: header.createdAt,
        preparedBy: header.userName ?? null,
      };
    },
    async listLines(_connection, headerId) {
      return linesOf(headerId)
        .slice()
        .sort((a, b) => Number(a.lineId) - Number(b.lineId))
        .map((line) => ({ ...line }));
    },
    async findAccessFacts(_connection, headerId, { forUpdate = false } = {}) {
      const header = headerOf(headerId);
      // A test may change the row here to simulate another request committing in between.
      if (header && forUpdate) store.beforeHeaderLock?.(header);
      return header
        ? {
            createdBy: header.createdBy,
            requestStatus: header.requestStatus,
            employeeNumber: header.employeeNumber,
          }
        : null;
    },
    async isSameDepartment(_connection, { actorEmployeeNumber, subjectEmployeeNumber }) {
      const departments = store.state.probationDepartments;
      return (
        departments[actorEmployeeNumber] !== undefined &&
        departments[actorEmployeeNumber] === departments[subjectEmployeeNumber]
      );
    },
    async updateHeader(_connection, input) {
      const header = headerOf(input.headerId);
      if (!header) return false;
      // Mirrors the status predicate of the UPDATE.
      if (!['DRAFT', 'REJECTED'].includes(String(header.requestStatus ?? '').toUpperCase()))
        return false;
      // Mirrors UPDATED_AT = SYSDATE.
      Object.assign(header, { ...input, updatedAt: 'SYSDATE' });
      if (store.failures.probationUpdateAfterHeader) throw new Error('injected update failure');
      return true;
    },
    async updateLine(_connection, input) {
      const line = linesOf(input.headerId).find((item) => item.lineId === input.lineId);
      if (!line) return false;
      Object.assign(line, input);
      if (store.failures.probationUpdateAfterLine) throw new Error('injected line update failure');
      return true;
    },
    async deleteEvaluation(_connection, headerId) {
      table().lines = table().lines.filter((line) => line.headerId !== headerId);
      if (store.failures.probationDeleteAfterLines) throw new Error('injected delete failure');
      const before = table().headers.length;
      table().headers = table().headers.filter(
        (header) => !(header.headerId === headerId && header.requestStatus === 'DRAFT'),
      );
      return before - table().headers.length;
    },
    async isHrUser(_connection, employeeNumber) {
      return store.state.probationHrEmployeeNumbers.includes(employeeNumber);
    },
    async listEvaluations(
      _connection,
      { limit, offset, filters, createdBy, legacyCreatedBy, sortBy, sortDir },
    ) {
      const rows = table()
        .headers.filter(
          (header) =>
            createdBy === null ||
            header.createdBy === createdBy ||
            header.createdBy === legacyCreatedBy,
        )
        .filter((header) => matches(header, filters))
        .sort((a, b) => {
          const field = {
            HEADER_ID: 'headerId',
            CREATED_AT: 'createdDate',
            EMP_NAME: 'employeeName',
            TOTAL_RATING: 'totalRating',
          }[sortBy];
          const compared = a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0;
          return (
            (sortDir === 'desc' ? -compared : compared) || Number(a.headerId) - Number(b.headerId)
          );
        });
      return {
        total: rows.length,
        items: rows.slice(offset, offset + limit).map((header) => ({
          headerId: header.headerId,
          formDate: readDate(header.formDate),
          employeeName: header.employeeName,
          employeeNumber: header.employeeNumber,
          jobTitle: header.jobTitle,
          department: header.department,
          formType: header.formType,
          totalRating: header.totalRating,
          requestStatus: header.requestStatus,
          createdAt: header.createdAt,
          createdBy: header.createdBy,
          pendingAt: header.pendingAt ?? null,
        })),
      };
    },
    // Every other employee stands in for the actor's reporting hierarchy.
    async listEmployees(_connection, { employeeNumber, search = '' }) {
      store.state.probationEmployeeQueries = [
        ...(store.state.probationEmployeeQueries ?? []),
        { employeeNumber, search },
      ];
      const term = String(search ?? '').toUpperCase();
      return hierarchyOf(employeeNumber).filter(
        (item) =>
          !term ||
          item.fullName.toUpperCase().includes(term) ||
          String(item.employeeNumber).includes(term),
      );
    },
    async findHierarchyEmployee(_connection, { employeeNumber, subjectNumber, subjectName }) {
      return (
        hierarchyOf(employeeNumber).find(
          (item) =>
            (subjectNumber && item.employeeNumber === subjectNumber) ||
            (subjectName && item.fullName === subjectName),
        ) ?? null
      );
    },
    async findCriteria(_connection, formType) {
      return (store.state.probationCriteria[formType] ?? []).map((item) => ({ ...item }));
    },
    async findEmployeeDetails(_connection, { empName, employeeNumber }) {
      const employee = store.state.employees.find((item) => item.fullName === empName);
      if (!employee) return null;
      const requestor = requestorFor(employeeNumber);
      return {
        ids: { personId: '7001', employeeNumber: employee.employeeNumber },
        hire: { startDate: new Date('2020-01-01T00:00:00Z') },
        job: { name: employee.jobTitle, jobId: '71' },
        dept: { organizationId: '32', name: employee.department },
        sup: requestor ? { fullName: requestor.fullName, personId: '7002' } : null,
        pos_year_detail: { year: 1 },
      };
    },
  };

  store.probationEvaluationRepository = repository;
  store.seedProbationEvaluation = (header = {}, lines = []) => {
    const headerId = String(header.headerId ?? table().headers.length + 1);
    table().headers.push({
      uuid: `test-${headerId}`,
      formDate: storedDate('2026-10-01'),
      employeeName: 'Test Employee',
      employeeNumber: 'T-1001',
      empId: 'P-1001',
      grade: 1,
      evaluationPeriod: 'Test period',
      formType: 'Engineers_Staff',
      totalRating: 4,
      comment: '-',
      comments: '-',
      jobTitle: 'Engineer',
      department: 'Engineering',
      fromDate: storedDate('2026-01-01'),
      toDate: storedDate('2026-09-30'),
      requestStatus: 'DRAFT',
      createdBy: '100',
      createdDate: '2026-10-19',
      createdAt: '19-Oct-26',
      ...header,
      headerId,
    });
    for (const [index, line] of lines.entries()) {
      table().lines.push({
        headerId,
        lineId: String(index + 1),
        rating: 4,
        param: 'Quality',
        paramAr: '-',
        ...line,
      });
    }
    return headerId;
  };
}
