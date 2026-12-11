import { readFile } from 'node:fs/promises';
/*
 * In-memory double of requisition.repository.js over an auth store's `state` (so transactions
 * snapshot/rollback it too). It mirrors the SQL semantics the service relies on: identity-column
 * header and attachment keys (never reused, untouched by rollbacks, no explicit ID accepted),
 * REQUISITION_NUMBER set from the ID, 'Draft' insert with the corrected ATTRIBUTE14/15 ticket dates,
 * the §7.1 filters/sort/pagination, the §7.4 HR + recursive-supervisor scope, the corrected
 * non-wiping update, the attachment rows keyed by FORM_HEADER_ID, the §6 delete guards and the
 * §8 lookups. It does NOT prove the SQL; it proves the wiring of routes/controllers/service and
 * the transaction boundaries.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Parses the stored 'DD-Mon-YY' date; mirrors TO_DATE semantics (no timezone involved). */
const legacyToTime = (value) => {
  if (!value) return null;
  const [, day, month, year] = /^(\d{2})-([A-Za-z]{3})-(\d{2,4})$/.exec(value);
  const fullYear = year.length === 2 ? Number(year) + 2000 : Number(year);
  return Date.UTC(fullYear, MONTHS.indexOf(month), Number(day));
};
const isoToTime = (value) => (value ? Date.parse(`${value}T00:00:00Z`) : null);

/** The stored legacy date form of an instant ('25-Oct-26'), like TO_CHAR(SYSDATE,'DD-Mon-YY'). */
const legacyDay = (date) =>
  `${String(date.getUTCDate()).padStart(2, '0')}-${MONTHS[date.getUTCMonth()]}-${String(
    date.getUTCFullYear(),
  ).slice(2)}`;

const likeTerm = (pattern) =>
  pattern
    .slice(1, -1)
    .replace(/\\([\\%_])/g, '$1')
    .toUpperCase();

export function installRequisitions(
  store,
  { hrUserIds = [], empMaster = [], deptMaster = [], interviewReferenceNumbers = [] } = {},
) {
  store.state.requisitionForm = { headers: [], attachments: [] };
  // Identity sequences live outside `state`: a rolled-back insert still consumes its value.
  const identity = { requisition: 100000, attachment: 1 };
  store.state.hrUserIds = [...hrUserIds];
  store.state.empMaster = empMaster.map((employee) => ({ ...employee }));
  store.state.deptMaster = deptMaster.map((dept) => ({ ...dept }));
  store.state.interviewReferenceNumbers = [...interviewReferenceNumbers];

  const table = () => store.state.requisitionForm; // re-read: a rollback replaces the object
  const headerOf = (requisitionId) =>
    table().headers.find((h) => h.requisitionId === requisitionId);

  // §7.4: the actor plus everyone reachable through SUPERVISOR_NAME chains (recursive CTE).
  const supervisedIds = (scopeUserId) => {
    const employees = store.state.empMaster;
    const self = employees.find((employee) => String(employee.userId) === String(scopeUserId));
    const names = new Set(self ? [self.fullName] : []);
    let grew = true;
    while (grew) {
      grew = false;
      for (const employee of employees) {
        if (
          employee.supervisorName &&
          names.has(employee.supervisorName) &&
          !names.has(employee.fullName)
        ) {
          names.add(employee.fullName);
          grew = true;
        }
      }
    }
    const ids = employees
      .filter((employee) => names.has(employee.fullName))
      .flatMap((e) => [String(e.userId), String(e.employeeNumber)]);
    if (self) return ids;
    return [...ids, String(scopeUserId)]; // no employee-master row: only their own CREATED_BY
  };

  const toReadHeader = (h) => ({
    requisitionId: h.requisitionId,
    requisitionNumber: h.requisitionNumber,
    requisitionStatus: h.requisitionStatus,
    requestedBy: h.requestedBy,
    requesterName: h.requesterName,
    requestDate: h.requestDate,
    jobId: h.jobId,
    jobName: h.jobName,
    deptId: h.deptId,
    deptName: h.deptName,
    dateNeeded: h.dateNeeded,
    reasonOfReq: h.reasonOfReq,
    replacementFor: h.replacementFor,
    reason: h.reason,
    budgeted: h.budgeted,
    budgetedSal: h.budgetedSal,
    highSchool: h.highSchool,
    diploma: h.diploma,
    higherDiploma: h.higherDiploma,
    degree: h.degree,
    masterDegree: h.masterDegree,
    gccExp: h.gccExp,
    workExp: h.workExp,
    skills: h.skills,
    other: h.other,
    remark: h.remark,
    totalPackage: h.totalPackage,
    ticketStatus: h.ticketStatus ?? 'Open',
    acceptedDate: h.acceptedDate,
    closedDate: h.closedDate,
    createdBy: h.createdBy,
    createdAt: h.createdAt,
    updatedBy: h.updatedBy,
    updatedAt: h.updatedAt,
  });

  const attachmentRows = (requisitionId) =>
    table()
      .attachments.filter((a) => a.requisitionId === requisitionId)
      .sort((a, b) => Number(a.attachmentId) - Number(b.attachmentId))
      .map((a) => ({ ...a }));

  const requisitionRepository = {
    async insertHeader(_c, h) {
      if ('reqId' in h) throw new Error('REQUISITION_ID is an identity column: no explicit ID');
      const id = String(identity.requisition++);
      const ticket = h.ticketStatus || 'Open';
      table().headers.push({
        ...h,
        requisitionId: id,
        requisitionNumber: null,
        requisitionStatus: 'Draft', // README §11: the only status this API ever writes
        ticketStatus: ticket,
        acceptedDate: null,
        closedDate: null,
        createdBy: h.createdBy,
        createdAt: store.now(),
        updatedBy: null,
        updatedAt: null,
      });
      return id;
    },
    async setRequisitionNumber(_c, requisitionId) {
      const header = table().headers.find((h) => h.requisitionId === requisitionId);
      header.requisitionNumber = header.requisitionId;
    },

    async findHeader(_c, requisitionId, { forUpdate = false } = {}) {
      const h = headerOf(requisitionId);
      // A test may change the row here to simulate a commit by another request (e.g. a submit)
      // between the service's first check and its locked re-read.
      if (h && forUpdate) store.beforeHeaderLock?.(h);
      return h ? toReadHeader(h) : null;
    },

    async updateHeader(_c, { requisitionId, values, ticket, updatedBy, formEdit = false }) {
      const h = headerOf(requisitionId);
      if (!h) return false;
      if (formEdit && ['Inprocess', 'Approved'].includes(h.requisitionStatus)) return false;
      Object.assign(h, values);
      if (ticket) {
        const today = legacyDay(store.now());
        h.ticketStatus = ticket.ticketStatus || null;
        // Corrected §5.1 behaviour: the other stored date survives while its status stands.
        if (ticket.ticketStatus === 'Close') h.closedDate ??= today;
      }
      Object.assign(h, { updatedBy, updatedAt: store.now() });
      return true;
    },

    async insertAttachment(_c, args) {
      if ('attachmentId' in args) throw new Error('attachment HEADER_ID is an identity column');
      const { requisitionId, fileName } = args;
      const attachmentId = String(identity.attachment++);
      table().attachments.push({
        attachmentId,
        requisitionId,
        fileName,
        attachedOn: legacyDay(store.now()),
      });
      return attachmentId;
    },
    async listAttachments(_c, requisitionId) {
      return attachmentRows(requisitionId);
    },
    async findAttachment(_c, { requisitionId, attachmentId }) {
      const row = attachmentRows(requisitionId).find((a) => a.attachmentId === attachmentId);
      return row ?? null;
    },
    async deleteAttachment(_c, { requisitionId, attachmentId }) {
      const t = table();
      const before = t.attachments.length;
      t.attachments = t.attachments.filter(
        (a) => !(a.requisitionId === requisitionId && a.attachmentId === attachmentId),
      );
      return before - t.attachments.length > 0;
    },
    async deleteAttachmentsByHeader(_c, requisitionId) {
      const t = table();
      const before = t.attachments.length;
      t.attachments = t.attachments.filter((a) => a.requisitionId !== requisitionId);
      return before - t.attachments.length;
    },
    async deleteHeader(_c, requisitionId) {
      const t = table();
      const before = t.headers.length;
      t.headers = t.headers.filter(
        (h) => !(h.requisitionId === requisitionId && h.requisitionStatus === 'Draft'),
      );
      if (before === t.headers.length) return false;
      if (store.failures.requisitionDelete) throw new Error('simulated header delete failure');
      return true;
    },
    async countInterviewReferences(_c, requisitionNumber) {
      return store.state.interviewReferenceNumbers.includes(requisitionNumber) ? 1 : 0;
    },

    async listRequisitions(
      _c,
      { limit, offset, filters = {}, createdBy, scopeUserId, sortBy, sortDir },
    ) {
      const key = {
        requisitionId: (h) => Number(h.requisitionId),
        requestDate: (h) => legacyToTime(h.requestDate),
        dateNeeded: (h) => legacyToTime(h.dateNeeded),
        requesterName: (h) => h.requesterName,
        creationDate: (h) => h.createdAt.getTime(),
      }[sortBy];
      if (!key) throw new Error(`Unsupported sort ${sortBy}`);
      const inScope = scopeUserId ? new Set(supervisedIds(scopeUserId)) : null;
      const items = table()
        .headers.filter((h) => {
          const f = filters;
          if (f.requisitionStatus && h.requisitionStatus !== f.requisitionStatus) return false;
          if (f.ticketStatus && (h.ticketStatus ?? 'Open') !== f.ticketStatus) return false;
          if (f.requisitionId && h.requisitionId !== f.requisitionId) return false;
          if (
            f.requesterName &&
            !h.requesterName.toUpperCase().includes(f.requesterName.toUpperCase())
          )
            return false;
          if (f.jobName && !h.jobName.toUpperCase().includes(f.jobName.toUpperCase())) return false;
          if (f.deptName && !h.deptName.toUpperCase().includes(f.deptName.toUpperCase()))
            return false;
          if (f.reasonOfReq && h.reasonOfReq !== f.reasonOfReq) return false;
          if (f.dateFrom && legacyToTime(h.requestDate) < isoToTime(f.dateFrom)) return false;
          if (f.dateTo && legacyToTime(h.requestDate) >= isoToTime(f.dateTo) + 86_400_000)
            return false;
          if (f.search) {
            const term = likeTerm(f.search);
            if (
              ![h.requesterName, h.jobName, h.deptName, h.requisitionNumber].some((v) =>
                v.toUpperCase().includes(term),
              )
            ) {
              return false;
            }
          }
          if (
            createdBy !== null &&
            createdBy !== undefined &&
            String(h.createdBy) !== String(createdBy)
          )
            return false;
          if (inScope && !inScope.has(String(h.createdBy))) return false;
          return true;
        })
        .sort((a, b) => {
          const [x, y] = [key(a), key(b)];
          if (x === y) return Number(a.requisitionId) - Number(b.requisitionId);
          if (x === null) return 1;
          if (y === null) return -1;
          return (x < y ? -1 : 1) * (sortDir === 'desc' ? -1 : 1);
        });
      return {
        total: items.length,
        items: items.slice(offset, offset + limit).map((h) => ({
          requisitionId: h.requisitionId,
          requisitionNumber: h.requisitionNumber,
          requisitionStatus: h.requisitionStatus,
          requesterName: h.requesterName,
          requestedBy: h.requestedBy,
          requestDate: h.requestDate,
          dateNeeded: h.dateNeeded,
          jobName: h.jobName,
          deptName: h.deptName,
          reasonOfReq: h.reasonOfReq,
          replacementFor: h.replacementFor,
          budgeted: h.budgeted,
          totalPackage: h.totalPackage,
          ticketStatus: h.ticketStatus ?? 'Open', // NVL(ATTRIBUTE1,'Open') in the listing
          acceptedDate: h.acceptedDate,
          closedDate: h.closedDate,
          createdBy: h.createdBy,
          creationDate: legacyDay(h.createdAt),
          lastUpdateDate: h.updatedAt,
        })),
      };
    },

    async isHrUser(_c, userId) {
      return store.state.hrUserIds.includes(userId);
    },
    async createdByInScope(_c, { scopeUserId, createdBy }) {
      return supervisedIds(scopeUserId).includes(String(createdBy));
    },

    // --- Lookups (README §8) ------------------------------------------------------------------

    async listJobTitles() {
      const seen = new Map();
      for (const employee of store.state.empMaster) {
        if (
          employee.jobId &&
          employee.organizationId &&
          employee.department &&
          employee.costCenter
        ) {
          const key = [employee.jobId, employee.organizationId, employee.costCenter].join('|');
          if (seen.has(key)) continue;
          seen.set(key, {
            JOB_ID: String(employee.jobId),
            NAME: employee.jobTitle,
            DEPARTMENT_ID: String(employee.organizationId),
            DEPARTMENT_NAME: employee.department,
            SECTION_ID: employee.costCenter,
            SECTION_NAME: employee.costCenter,
          });
        }
      }
      return [...seen.values()].sort((a, b) => a.NAME.localeCompare(b.NAME));
    },
    async findRequestor(_c, employeeNumber) {
      const employee = store.state.empMaster.find((e) => e.employeeNumber === employeeNumber);
      return employee
        ? {
            fullName: employee.fullName,
            emailAddress: employee.emailAddress,
            employeeNumber: employee.employeeNumber,
          }
        : null;
    },
    async listDepartments() {
      return [...store.state.deptMaster]
        .sort((a, b) => Number(a.orgId) - Number(b.orgId))
        .map((dept) => ({ ORGANIZATION_ID: String(dept.orgId), NAME: dept.name }));
    },
    async listSections(_c, departmentId, departmentName) {
      return [
        ...new Map(
          store.state.empMaster
            .filter(
              (employee) =>
                String(employee.organizationId) === String(departmentId) &&
                String(employee.department).toUpperCase() ===
                  String(departmentName).toUpperCase() &&
                employee.costCenter,
            )
            .map((employee) => [String(employee.costCenter), { SECTION: employee.costCenter }]),
        ).values(),
      ];
    },
    async listJobTitlesForOrganization(_c, departmentId, sectionId) {
      const department = store.state.deptMaster.find(
        (item) => String(item.orgId) === String(departmentId),
      );
      return store.state.empMaster
        .filter(
          (employee) =>
            String(employee.organizationId) === String(departmentId) &&
            String(employee.costCenter).toUpperCase() === String(sectionId).toUpperCase() &&
            department &&
            String(employee.department).toUpperCase() === department.name.toUpperCase(),
        )
        .map((employee) => ({
          JOB_ID: String(employee.jobId),
          NAME: employee.jobTitle,
          DEPARTMENT_ID: String(employee.organizationId),
          DEPARTMENT_NAME: employee.department,
          SECTION_ID: employee.costCenter,
          SECTION_NAME: employee.costCenter,
        }))
        .sort((a, b) => a.NAME.localeCompare(b.NAME));
    },
    async requisitionOrganizationMatch(
      _c,
      { departmentId, departmentName, sectionId, sectionName, jobId, jobName },
    ) {
      const department = store.state.deptMaster.find(
        (item) => String(item.orgId) === String(departmentId),
      );
      return store.state.empMaster.some(
        (employee) =>
          String(employee.organizationId) === String(departmentId) &&
          String(department.name).toUpperCase() === String(departmentName).toUpperCase() &&
          String(employee.department).toUpperCase() === String(departmentName).toUpperCase() &&
          String(employee.costCenter).toUpperCase() === String(sectionId).toUpperCase() &&
          String(sectionName).toUpperCase() === String(sectionId).toUpperCase() &&
          String(employee.jobId) === String(jobId) &&
          String(employee.jobTitle).toUpperCase() === String(jobName).toUpperCase() &&
          department,
      );
    },
    async findRequisitionSection(_c, { departmentId, jobId }) {
      const matches = [
        ...new Map(
          store.state.empMaster
            .filter(
              (employee) =>
                String(employee.organizationId) === String(departmentId) &&
                String(employee.jobId) === String(jobId),
            )
            .map((employee) => [String(employee.costCenter), employee]),
        ).values(),
      ];
      return matches.length === 1
        ? { sectionId: String(matches[0].costCenter), sectionName: matches[0].costCenter }
        : null;
    },
    async listReplacementCandidates(_c, employeeNumber) {
      const requestor = store.state.empMaster.find((e) => e.employeeNumber === employeeNumber);
      if (!requestor) return [];
      return store.state.empMaster
        .filter((e) => e.supervisorName === requestor.fullName)
        .map((e) => e.fullName);
    },
    async findBudget(_c, fullName, { supervisorEmployeeNumber = null } = {}) {
      const supervisor =
        supervisorEmployeeNumber === null
          ? null
          : store.state.empMaster.find((e) => e.employeeNumber === supervisorEmployeeNumber);
      if (supervisorEmployeeNumber !== null && !supervisor) return null;
      const employee = store.state.empMaster.find(
        (e) => e.fullName === fullName && (!supervisor || e.supervisorName === supervisor.fullName),
      );
      return employee ? (employee.basicSalary ?? null) : null;
    },
    async listFilterOptions(_c, { scopeUserId }) {
      const inScope = scopeUserId ? new Set(supervisedIds(scopeUserId)) : null;
      const headers = table().headers.filter((h) => !inScope || inScope.has(String(h.createdBy)));
      const distinct = (values) =>
        [...new Set(values.filter((v) => v !== null && v !== undefined && v !== ''))].slice(0, 500);
      return {
        requisitionIds: distinct(headers.map((h) => h.requisitionId)),
        requesterNames: distinct(headers.map((h) => h.requesterName)),
        jobNames: distinct(headers.map((h) => h.jobName)),
        deptNames: distinct(headers.map((h) => h.deptName)),
        reasons: distinct(headers.map((h) => h.reasonOfReq)),
      };
    },
  };

  // Physical-file double with the disk adapter's staging API: files are staged (written) before
  // the transaction and promoted (given their final name) after it committed. `inventory` holds
  // the promoted files; `staged` the ones still waiting; `events` records stage/promote/discard in
  // order. `failures.save` is the 1-based file write (stage) to fail at (0 = never): a disk
  // failure then happens before any row is written, so nothing is saved.
  const saved = [];
  const staged = new Map();
  const events = [];
  let saveCount = 0;
  let stageSeq = 0;
  const storage = {
    inventory: saved,
    staged,
    events,
    failures: { save: 0 },
    async stage({ buffer, path }) {
      saveCount += 1;
      if (storage.failures.save && saveCount >= storage.failures.save) {
        throw new Error('simulated storage failure');
      }
      const size = buffer ? buffer.length : (await readFile(path)).length;
      stageSeq += 1;
      const handle = { id: stageSeq, size };
      staged.set(handle.id, handle);
      events.push(`stage ${handle.id}`);
      return handle;
    },
    async promote(handle, { attachmentId, fileName }) {
      staged.delete(handle.id);
      saved.push({ attachmentId, fileName, size: handle.size });
      events.push(`promote ${attachmentId}`);
    },
    async discard(handle) {
      staged.delete(handle.id);
      events.push(`discard ${handle.id}`);
    },
    async save({ attachmentId, fileName, buffer }) {
      saved.push({ attachmentId, fileName, size: buffer.length });
    },
    async remove({ attachmentId, fileName }) {
      const index = saved.findIndex(
        (f) => f.attachmentId === attachmentId && f.fileName === fileName,
      );
      if (index >= 0) saved.splice(index, 1);
      events.push(`remove ${attachmentId}`);
    },
  };

  /**
   * Seeds a requisition header in its stored shape; `attachments` is a list of file names.
   * Dates use the stored 'DD-Mon-YY' form.
   */
  function seedRequisition({
    createdBy = store.state.users[0]?.userId ?? '100',
    requestedBy = '1001',
    requesterName = 'Seeded Requester',
    requisitionStatus = 'Draft',
    ticketStatus = null,
    acceptedDate = null,
    closedDate = null,
    requestDate = '19-Oct-26',
    dateNeeded = '01-Nov-26',
    jobName = 'Machine Operator',
    deptName = 'Production',
    reasonOfReq = 'Addition',
    replacementFor = null,
    reason = 'New headcount',
    requisitionId,
    attachments = [],
  } = {}) {
    const t = table();
    const id = requisitionId ?? String(identity.requisition++);
    t.headers.push({
      requisitionId: id,
      requisitionNumber: id,
      requisitionStatus,
      requestedBy,
      requesterName,
      requestDate,
      jobId: null,
      jobName,
      deptId: null,
      deptName,
      dateNeeded,
      reasonOfReq,
      replacementFor,
      reason,
      budgeted: 'N',
      budgetedSal: 0,
      highSchool: 'N',
      diploma: 'N',
      higherDiploma: 'N',
      degree: 'N',
      masterDegree: 'N',
      gccExp: '0 - 2',
      workExp: '0 - 2',
      skills: null,
      other: null,
      remark: null,
      totalPackage: null,
      ticketStatus,
      acceptedDate,
      closedDate,
      createdBy,
      createdAt: store.now(),
      updatedBy: null,
      updatedAt: null,
    });
    for (const fileName of attachments) {
      t.attachments.push({
        attachmentId: String(identity.attachment++),
        requisitionId: id,
        fileName,
        attachedOn: legacyDay(store.now()),
      });
    }
    return id;
  }

  store.requisitionRepository = requisitionRepository;
  store.requisitionStorage = storage;
  store.seedRequisition = seedRequisition;
  return requisitionRepository;
}
