import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { searchPattern } from '../../../../database/queryHelpers.js';
import { cachedCounts } from '../../../../shared/cache/cachedCounts.js';
import { cachedLookup } from '../../../../shared/cache/cachedLookup.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import {
  discardUploads,
  promoteUploads,
  stageUploads,
} from '../../../../shared/storage/stagedUploads.js';
import { validateUploadFile } from '../../../../shared/storage/uploadValidation.js';
import { toLegacyDate as formatLegacyDate } from '../../../../shared/utils/date.js';
import * as defaultRepository from './requisition.repository.js';
import { recordRecruitmentChange } from '../../shared/recruitmentAudit.js';
import { isApprovalParticipant, REQUISITION_FORM_CODE } from './requisition.workflow.js';

// Joi's isoDate normalises date-only values to full ISO instants; the repository binds the
// date-only form (Oracle TO_DATE(..., 'YYYY-MM-DD')), as `list` does.
const dateOnly = (filters) => ({
  ...filters,
  ...(filters.dateFrom && { dateFrom: filters.dateFrom.slice(0, 10) }),
  ...(filters.dateTo && { dateTo: filters.dateTo.slice(0, 10) }),
});

const deriveRequisitionType = (body) =>
  body.requisitionType ||
  (body.reasonOfReq === 'Replacement'
    ? 'Replacement'
    : body.reasonOfReq === 'Addition'
      ? 'New Headcount'
      : null);

/*
 * Personal Requisition Form rules (README_personal_requisition_form.md). `authorize` has already
 * checked the actor's HR.REQUISITIONS action; these rules apply on top:
 *   - REQUISITION_STATUS is 'Draft' on insert. Submit for approval hands the request to
 *     Workflow Manager V2, whose handler (requisition.workflow.js) moves it to Inprocess,
 *     Approved, Rejected, or back to Draft when returned; Inprocess/Approved requests cannot
 *     be edited by anyone, HR included (409, §5.0): a change goes through the workflow
 *     (return for revision / withdraw) so approvers never sign off content edited under them.
 *   - Recruitment status (ATTRIBUTE1) is Open on insert and read-only in form updates.
 *     Dedicated HR actions require Approved status and audit atomically with the change.
 *     First offer acceptance and its actual date are owned by the offer module.
 *   - Listing/read scope (§7.4) is decided from the actor: HR users see every record and may
 *     narrow by createdBy; other users see their own rows plus those of recursively supervised
 *     employees, and by id also requisitions whose approval they take part in (Workflow
 *     Manager V2) — on every by-id route an out-of-scope row is a 404.
 *   - Attachments (§9): legacy extension allowlist, 10 MB per file, 10 files per request; the DB
 *     row and the physical file are written in the transaction and compensated on failure.
 *   - Business dates travel as ISO 'YYYY-MM-DD' and are stored as legacy 'DD-Mon-YY' (§3.1);
 *     empty text binds NULL, never the literal 'null' (§9 quirk explicitly not reproduced).
 */
export function createRequisitionService({
  repository = defaultRepository,
  auditService,
  storage,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  countsCache,
  // Organization lookups (job titles, grades, departments, sections) shared by every user.
  lookupCache = null,
  // Workflow Manager V2 runtime (isLive, submit, sendQueued, timeline); composed in api.routes.
  workflowRuntime = null,
}) {
  const read = (fn) => withConnection(POOLS.LOW, fn);
  const lookup = (key, fn) => cachedLookup(lookupCache, `requisition:${key}`, () => read(fn));

  const notFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Requisition not found');

  const rejectFormStatus = (body) => {
    if (body.ticketStatus !== undefined) {
      throw new AppError(
        400,
        'USE_RECRUITMENT_ACTION',
        'Recruitment status cannot be changed through the form',
      );
    }
  };
  const validateOrganization = async (connection, body) => {
    const valid =
      body.deptId &&
      body.sectionId &&
      body.jobId &&
      (await repository.requisitionOrganizationMatch(connection, {
        departmentId: body.deptId,
        departmentName: body.deptName,
        sectionId: body.sectionId,
        sectionName: body.sectionName,
        jobId: body.jobId,
        jobName: body.jobName,
      }));
    if (!valid) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        {
          field: 'jobId',
          message: 'Job title is not mapped to the selected department and section',
        },
      ]);
    }
  };
  const actionsFor = (header) => {
    const status = header.ticketStatus || 'Open';
    if (status === 'Open') return ['hold', 'cancel'];
    if (status === 'Accepted')
      return header.acceptedDate ? ['fill', 'hold', 'cancel'] : ['hold', 'cancel'];
    if (status === 'On Hold' || status === 'Cancelled')
      return ['reopen', ...(status === 'On Hold' ? ['cancel'] : [])];
    return [];
  };

  /** Loads a header and enforces §7.4 scope: out-of-scope rows are indistinguishable from 404. */
  const loadForActor = async (actor, requisitionId) => {
    const loaded = await read(async (connection) => {
      const header = await repository.findHeader(connection, requisitionId);
      if (!header) return null;
      const isHr = await repository.isHrUser(connection, actor.userId);
      if (isHr) return { header, isHr };
      const inScope =
        (await repository.createdByInScope(connection, {
          scopeUserId: actor.userId,
          createdBy: header.createdBy,
        })) ||
        // Approvers open what they decide on, even outside the supervisor-name chain.
        (await isApprovalParticipant(workflowRuntime, connection, {
          userId: actor.userId,
          requisitionId,
        }));
      return inScope ? { header, isHr: false } : null;
    });
    if (!loaded) throw notFound();
    return loaded;
  };

  // §5.0 gate: nobody (HR included) saves an Inprocess/Approved request. The legacy app let HR
  // edit under an open approval; changes now go back through the workflow instead.
  const assertUpdatable = (header) => {
    if (header.requisitionStatus === 'Inprocess' || header.requisitionStatus === 'Approved') {
      throw new AppError(
        409,
        'CANNOT_UPDATE_STATUS',
        'Request is InProcess/Approved — cannot update data',
      );
    }
  };
  // §6 guard 1: only Draft requests may be deleted (approved ones feed the interview form).
  const assertDeletable = (header) => {
    if (header.requisitionStatus !== 'Draft') {
      throw new AppError(409, 'CANNOT_DELETE_STATUS', 'Only Draft requisitions can be deleted');
    }
  };

  /*
   * Attachment files are never written inside a transaction (that held a pool connection, and
   * on update the header's row lock, during up to 10 file writes). `withUploads` stages the files
   * on disk first (a failure saves nothing), runs `work` — whose transaction only inserts the
   * attachment rows through `attach(connection, requisitionId)` — and gives the staged files their
   * final names after it committed. Anything failing before that deletes the staged files.
   */
  const withUploads = async (uploaded, work) => {
    const staged = await stageUploads(storage, uploaded);
    const pending = [];
    const attach = async (connection, requisitionId) => {
      for (const [index, file] of uploaded.entries()) {
        const attachmentId = await repository.insertAttachment(connection, {
          requisitionId,
          fileName: file.fileName,
        });
        pending.push({ staged: staged[index], attachmentId, fileName: file.fileName });
      }
    };
    let result;
    try {
      result = await work(attach);
    } catch (error) {
      await discardUploads(storage, staged);
      throw error;
    }
    await promoteUploads(storage, pending);
    return result;
  };

  const recordKey = (requisitionId) => ({ REQUISITION_ID: String(requisitionId) });
  /** The running approval cycle of a requisition (in approval or returned), if any. */
  const runningCycle = async (connection, requisitionId) => {
    if (!workflowRuntime) return null;
    const cycles = await workflowRuntime.timeline(connection, {
      formCode: REQUISITION_FORM_CODE,
      recordKey: recordKey(requisitionId),
    });
    return cycles.find((cycle) => ['IN_PROCESS', 'RETURNED'].includes(cycle.status)) ?? null;
  };

  return {
    /**
     * Submits a Draft (or a returned) requisition for approval, or resubmits a Rejected one,
     * through Workflow Manager V2. Only the requester or HR may submit. E-mails go out after
     * the commit.
     */
    async submit(actor, requisitionId) {
      const { header, isHr } = await loadForActor(actor, requisitionId);
      // CREATED_BY holds the creator's employee number (or user id when they had none).
      const own = [actor.employeeNumber, actor.userId]
        .filter((value) => value !== null && value !== undefined)
        .some((value) => String(value) === String(header.createdBy));
      if (!own && !isHr) {
        throw new AppError(
          403,
          'NOT_REQUESTER',
          'Only the requester or HR can submit this requisition',
        );
      }
      if (!['Draft', 'Rejected'].includes(header.requisitionStatus)) {
        throw new AppError(
          409,
          'CANNOT_SUBMIT_STATUS',
          header.requisitionStatus === 'Approved'
            ? 'This requisition is already approved'
            : 'This requisition is already in approval',
        );
      }
      if (!workflowRuntime) {
        throw new AppError(
          409,
          'APPROVAL_NOT_LIVE',
          'Approvals for requisitions are not set up yet',
        );
      }
      const eventCode = header.requisitionStatus === 'Rejected' ? 'RESUBMIT' : 'SUBMIT';
      const result = await withTransaction(POOLS.LOW, async (connection) => {
        if (!(await workflowRuntime.isLive(connection, REQUISITION_FORM_CODE))) {
          throw new AppError(
            409,
            'APPROVAL_NOT_LIVE',
            'Approvals for personnel requisitions are not switched on yet. Ask the workflow administrator to go live.',
          );
        }
        return workflowRuntime.submit(connection, {
          formCode: REQUISITION_FORM_CODE,
          eventCode,
          recordKey: recordKey(requisitionId),
          actorUserId: actor.userId,
        });
      });
      await workflowRuntime.sendQueued(result);
      return {
        requisitionId: String(requisitionId),
        requisitionStatus: 'Inprocess',
        eventCode,
        cycleNo: result.cycleNo ?? null,
        resumed: Boolean(result.resumed),
        alreadySubmitted: Boolean(result.alreadySubmitted),
      };
    },

    /** The approval cycles of a requisition (Workflow Manager V2 timeline), oldest first. */
    async approval(actor, requisitionId) {
      await loadForActor(actor, requisitionId);
      if (!workflowRuntime) return { live: false, cycles: [] };
      return read(async (connection) => ({
        live: await workflowRuntime.isLive(connection, REQUISITION_FORM_CODE),
        cycles: (
          await workflowRuntime.timeline(connection, {
            formCode: REQUISITION_FORM_CODE,
            recordKey: recordKey(requisitionId),
          })
        ).map(approvalCycle),
      }));
    },

    async list(actor, query) {
      const { page, pageSize, sortBy, sortDir, createdBy, ...filters } = query;
      // Joi's isoDate normalises date-only query values to full ISO instants; the repository
      // expects the date-only form (Oracle TO_DATE(..., 'YYYY-MM-DD')).
      if (filters.dateFrom) filters.dateFrom = filters.dateFrom.slice(0, 10);
      if (filters.dateTo) filters.dateTo = filters.dateTo.slice(0, 10);
      const { total, items } = await read(async (connection) => {
        const isHr = await repository.isHrUser(connection, actor.userId);
        return repository.listRequisitions(connection, {
          limit: pageSize,
          offset: (page - 1) * pageSize,
          filters: { ...filters, search: likePattern(filters.search) },
          // The scope wins over whatever a non-HR caller passed (README §7.4).
          createdBy: isHr ? (createdBy ?? null) : null,
          scopeUserId: isHr ? null : actor.userId,
          sortBy,
          sortDir,
        });
      });
      return { total, items };
    },

    async duplicates(actor, query) {
      return read(async (connection) => {
        const isHr = await repository.isHrUser(connection, actor.userId);
        const rows = await repository.findDuplicateRequisitions(connection, {
          ...query,
          limit: 5,
          scopeUserId: isHr ? null : actor.userId,
        });
        return rows.map((row) => ({
          requisitionId: row.REQUISITION_ID,
          requisitionNumber: row.REQUISITION_NUMBER,
          jobName: row.JOB_NAME,
          deptName: row.DEPT_NAME,
          workLocation: row.WORK_LOCATION,
          requestDate: row.REQUEST_DATE,
          requisitionStatus: row.REQUISITION_STATUS,
        }));
      });
    },

    /**
     * The list total of each filter set for the recruitment dashboard, in the list's scope
     * (HR: every record; others: their own and their supervised employees'), one statement.
     */
    async counts(actor, { queries, fresh }) {
      return cachedCounts(
        countsCache,
        { module: 'requisitions', userId: actor.userId, queries, fresh },
        (missing) =>
          read(async (connection) => {
            const isHr = await repository.isHrUser(connection, actor.userId);
            return repository.countRequisitions(connection, {
              queries: missing.map(dateOnly),
              scopeUserId: isHr ? null : actor.userId,
            });
          }),
      );
    },

    async get(actor, requisitionId) {
      return read(async (connection) => {
        const header = await repository.findHeader(connection, requisitionId);
        if (!header) throw notFound();
        const isHr = await repository.isHrUser(connection, actor.userId);
        if (!isHr) {
          const inScope =
            (await repository.createdByInScope(connection, {
              scopeUserId: actor.userId,
              createdBy: header.createdBy,
            })) ||
            (await isApprovalParticipant(workflowRuntime, connection, {
              userId: actor.userId,
              requisitionId,
            }));
          if (!inScope) throw notFound();
        }
        const attachments = await repository.listAttachments(connection, requisitionId);
        const section =
          header.deptId && header.jobId
            ? await repository.findRequisitionSection(connection, {
                departmentId: header.deptId,
                jobId: header.jobId,
              })
            : null;
        return {
          ...header,
          ...(section ?? { sectionId: '', sectionName: '' }),
          attachments,
          recruitmentActions:
            isHr && header.requisitionStatus === 'Approved' ? actionsFor(header) : [],
        };
      });
    },

    async changeRecruitmentStatus(actor, requisitionId, { action, expectedStatus, reason }) {
      return withTransaction(POOLS.LOW, async (connection) => {
        if (!(await repository.isHrUser(connection, actor.userId))) {
          throw new AppError(403, 'HR_ONLY', 'Only HR users may manage recruitment status');
        }
        const header = await repository.findHeader(connection, requisitionId, { forUpdate: true });
        if (!header) throw notFound();
        if (header.requisitionStatus !== 'Approved') {
          throw new AppError(
            409,
            'REQUISITION_NOT_APPROVED',
            'Recruitment actions require an approved requisition',
          );
        }
        const oldValue = header.ticketStatus || 'Open';
        if (oldValue !== expectedStatus) {
          throw new AppError(
            409,
            'STATUS_CHANGED',
            'Recruitment status has changed. Refresh the details before acting',
          );
        }
        if (!actionsFor(header).includes(action)) {
          throw new AppError(
            409,
            'INVALID_RECRUITMENT_ACTION',
            'This action is not available for the current recruitment status',
          );
        }
        const newValue = {
          hold: 'On Hold',
          cancel: 'Cancelled',
          reopen: header.acceptedDate ? 'Accepted' : 'Open',
          fill: 'Close',
        }[action];
        const updated = await repository.updateHeader(connection, {
          requisitionId,
          values: {},
          ticket: { ticketStatus: newValue },
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        if (!updated) throw notFound();
        await recordRecruitmentChange(auditService, connection, {
          actor,
          requisitionId,
          oldValue,
          newValue,
          reason: reason || null,
          source: 'REQUISITION_ACTION',
        });
        return { requisitionId };
      });
    },

    async create(actor, body, files) {
      const uploaded = await normalizeFiles(files);
      rejectFormStatus(body);

      const { requisitionId } = await withUploads(uploaded, (attach) =>
        withTransaction(POOLS.LOW, async (connection) => {
          await validateOrganization(connection, body);
          // REQUESTED_BY/REQUESTER_NAME are server-set from the employee master (§3.2), never body.
          const requestor = await repository.findRequestor(connection, actor.employeeNumber);
          if (!requestor) {
            throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
              { field: 'employeeNumber', message: 'No employee record exists for your account' },
            ]);
          }
          const id = await repository.insertHeader(connection, {
            requestedBy: requestor.employeeNumber,
            requesterName: requestor.fullName,
            requestDate: toLegacyDate(body.requestDate),
            jobId: emptyToNull(body.jobId),
            jobName: body.jobName,
            deptId: emptyToNull(body.deptId),
            deptName: body.deptName,
            dateNeeded: toLegacyDate(body.dateNeeded),
            reasonOfReq: body.reasonOfReq,
            replacementFor: emptyToNull(body.replacementFor),
            reason: emptyToNull(body.reason),
            budgeted: body.budgeted,
            budgetedSal: body.budgetedSal,
            highSchool: body.highSchool,
            diploma: body.diploma,
            higherDiploma: body.higherDiploma,
            degree: body.degree,
            masterDegree: body.masterDegree,
            gccExp: body.gccExp,
            workExp: body.workExp,
            skills: emptyToNull(body.skills),
            other: emptyToNull(body.other),
            remark: emptyToNull(body.remark),
            totalPackage: body.totalPackage ?? null,
            requisitionType: deriveRequisitionType(body),
            headcount: body.headcount ?? 1,
            employmentType: body.employmentType || 'Full-time',
            jobGrade: emptyToNull(body.jobGrade),
            workLocation: emptyToNull(body.workLocation),
            salaryMin: body.salaryMin ?? null,
            salaryMax: body.salaryMax ?? null,
            saudizationRequired: emptyToNull(body.saudizationRequired),
            saudizationJustification: emptyToNull(body.saudizationJustification),
            ticketStatus: 'Open',
            createdBy: actor.employeeNumber ?? actor.userId,
          });
          await repository.setRequisitionNumber(connection, id);
          await attach(connection, id);
          await recordRecruitmentChange(auditService, connection, {
            actor,
            requisitionId: id,
            oldValue: null,
            newValue: 'Open',
            source: 'REQUISITION_CREATE',
          });
          return { requisitionId: id };
        }),
      );

      return { requisitionId, requisitionNumber: requisitionId };
    },

    async update(actor, requisitionId, body, files) {
      const { header } = await loadForActor(actor, requisitionId);
      assertUpdatable(header);
      rejectFormStatus(body);
      const uploaded = await normalizeFiles(files);

      await withUploads(uploaded, (attach) =>
        withTransaction(POOLS.LOW, async (connection) => {
          // Re-read under a row lock: a submit committed since the check above must not be
          // overwritten (the status is checked again here and in the UPDATE itself).
          const locked = await repository.findHeader(connection, requisitionId, {
            forUpdate: true,
          });
          if (!locked) throw notFound();
          assertUpdatable(locked);
          await validateOrganization(connection, body);
          const values = {
            jobId: emptyToNull(body.jobId),
            jobName: body.jobName,
            deptId: emptyToNull(body.deptId),
            deptName: body.deptName,
            dateNeeded: toLegacyDate(body.dateNeeded),
            reasonOfReq: body.reasonOfReq,
            replacementFor: emptyToNull(body.replacementFor),
            reason: emptyToNull(body.reason),
            budgeted: body.budgeted,
            budgetedSal: body.budgetedSal,
            highSchool: body.highSchool,
            diploma: body.diploma,
            higherDiploma: body.higherDiploma,
            degree: body.degree,
            masterDegree: body.masterDegree,
            gccExp: body.gccExp,
            workExp: body.workExp,
            skills: emptyToNull(body.skills),
            other: emptyToNull(body.other),
            remark: emptyToNull(body.remark),
            totalPackage: body.totalPackage ?? null,
            ...(body.requisitionType !== undefined && {
              requisitionType: deriveRequisitionType(body),
            }),
            ...(body.headcount !== undefined && { headcount: body.headcount }),
            ...(body.employmentType !== undefined && {
              employmentType: emptyToNull(body.employmentType),
            }),
            ...(body.jobGrade !== undefined && { jobGrade: emptyToNull(body.jobGrade) }),
            ...(body.workLocation !== undefined && {
              workLocation: emptyToNull(body.workLocation),
            }),
            ...(body.salaryMin !== undefined && { salaryMin: body.salaryMin }),
            ...(body.salaryMax !== undefined && { salaryMax: body.salaryMax }),
            ...(body.saudizationRequired !== undefined && {
              saudizationRequired: emptyToNull(body.saudizationRequired),
            }),
            ...(body.saudizationJustification !== undefined && {
              saudizationJustification: emptyToNull(body.saudizationJustification),
            }),
          };
          // Absent ticketStatus (any caller) leaves ATTRIBUTE1/14/15 untouched (D6).
          const updated = await repository.updateHeader(connection, {
            requisitionId,
            values,
            ticket: null,
            updatedBy: actor.employeeNumber ?? actor.userId,
            formEdit: true,
          });
          if (!updated) throw notFound();
          await attach(connection, requisitionId);
        }),
      );

      return { requisitionId };
    },

    async remove(actor, requisitionId) {
      const { header } = await loadForActor(actor, requisitionId);
      assertDeletable(header);

      const attachments = await withTransaction(POOLS.LOW, async (connection) => {
        // Re-read under a row lock so a submit committed since the check above is seen.
        const locked = await repository.findHeader(connection, requisitionId, { forUpdate: true });
        if (!locked) throw notFound();
        assertDeletable(locked);
        // A returned request is Draft again but its approval cycle is still open.
        if (await runningCycle(connection, requisitionId)) {
          throw new AppError(
            409,
            'REQUISITION_IN_APPROVAL',
            'This requisition was returned for correction and is still in approval. Correct it and submit it again',
          );
        }
        // §6 guard 2: refuse when an interview assessment references this requisition.
        const references = await repository.countInterviewReferences(
          connection,
          locked.requisitionNumber,
        );
        if (references > 0) {
          throw new AppError(
            409,
            'REQUISITION_IN_USE',
            'This requisition is referenced by an interview assessment and cannot be deleted',
          );
        }
        const files = await repository.listAttachments(connection, requisitionId);
        await repository.deleteAttachmentsByHeader(connection, requisitionId);
        const removed = await repository.deleteHeader(connection, requisitionId);
        if (!removed) throw notFound();
        return files;
      });

      await Promise.allSettled(attachments.map((file) => storage.remove(file)));
      return { requisitionId, deleted: true };
    },

    async uploadAttachments(actor, requisitionId, files) {
      await loadForActor(actor, requisitionId);
      const uploaded = await normalizeFiles(files);
      if (uploaded.length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
          { field: 'files', message: 'At least one file is required' },
        ]);
      }
      await withUploads(uploaded, (attach) =>
        withTransaction(POOLS.LOW, (connection) => attach(connection, requisitionId)),
      );
      const attachments = await read((connection) =>
        repository.listAttachments(connection, requisitionId),
      );
      return { requisitionId, attachments };
    },

    async removeAttachment(actor, requisitionId, attachmentId) {
      await loadForActor(actor, requisitionId);
      const attachment = await read((connection) =>
        repository.findAttachment(connection, { requisitionId, attachmentId }),
      );
      if (!attachment) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Attachment not found');

      await withTransaction(POOLS.LOW, async (connection) => {
        const removed = await repository.deleteAttachment(connection, {
          requisitionId,
          attachmentId,
        });
        if (!removed) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Attachment not found');
      });

      // The DB row is authoritative; a failed physical removal only orphans a file on disk.
      await Promise.allSettled([storage.remove(attachment)]);
      return { requisitionId, attachmentId, deleted: true };
    },

    async downloadAttachment(actor, requisitionId, attachmentId) {
      await loadForActor(actor, requisitionId);
      const attachment = await read((connection) =>
        repository.findAttachment(connection, { requisitionId, attachmentId }),
      );
      if (!attachment) throw new AppError(404, 'NOT_FOUND', 'Attachment not found');
      const buffer = await storage.read(attachment);
      return {
        attachmentId: attachment.attachmentId,
        fileName: attachment.fileName,
        buffer,
      };
    },

    // --- Lookups (README §8) --------------------------------------------------------------------

    async jobTitles({ departmentId, sectionId } = {}) {
      const organization =
        departmentId && sectionId
          ? `${departmentId}|${String(sectionId).trim().toUpperCase()}`
          : 'all';
      const rows = await lookup(`job-titles:${organization}`, (connection) =>
        departmentId && sectionId
          ? repository.listJobTitlesForOrganization(connection, departmentId, sectionId)
          : repository.listJobTitles(connection),
      );
      let grades = [];
      try {
        grades = await lookup('job-grades', (connection) => repository.listJobGrades(connection));
      } catch {
        // Grade is optional enrichment; a missing job-master grant must not hide job titles.
      }
      const gradeByName = new Map(
        grades.map((row) => [String(row.NAME).trim().toUpperCase(), String(row.JOB_GRADE).trim()]),
      );
      return rows.map((row) => ({
        jobId: String(row.JOB_ID),
        name: row.NAME,
        jobGrade: gradeByName.get(String(row.NAME).trim().toUpperCase()) ?? '',
        departmentId: String(row.DEPARTMENT_ID),
        departmentName: row.DEPARTMENT_NAME,
        sectionId: row.SECTION_ID,
        sectionName: row.SECTION_NAME,
      }));
    },

    async requestor(actor) {
      const requestor = await read((connection) =>
        repository.findRequestor(connection, actor.employeeNumber),
      );
      if (!requestor) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Employee record not found');
      return requestor;
    },

    async departments() {
      const rows = await lookup('departments', (connection) =>
        repository.listDepartments(connection),
      );
      return rows.map((row) => ({ deptId: row.ORGANIZATION_ID, name: row.NAME }));
    },

    async sections(departmentId) {
      const rows = await lookup(`sections:${departmentId}`, async (connection) => {
        const departments = await repository.listDepartments(connection);
        const selected = departments.find(
          (row) => String(row.ORGANIZATION_ID) === String(departmentId),
        );
        return selected ? repository.listSections(connection, departmentId, selected.NAME) : [];
      });
      return rows.map((row) => ({ sectionId: row.SECTION, name: row.SECTION }));
    },

    async replacementFor(actor, search = '') {
      const requestor = await read((connection) =>
        repository.findRequestor(connection, actor.employeeNumber),
      );
      if (!requestor?.employeeNumber) {
        // The legacy lookup returned an empty result when the signed-in user
        // had no employee-master match. Keep the optional replacement list
        // usable without turning that case into a failed form lookup.
        return [];
      }
      return read((connection) =>
        repository.listReplacementCandidates(connection, requestor.employeeNumber, search),
      );
    },

    // A salary is personal data: HR may look up anyone; a requestor only their own replacement
    // candidates (direct reports). Anyone else gets the same answer as an unknown name.
    async budget(actor, fullName) {
      const totalPackage = await read(async (connection) => {
        if (await repository.isHrUser(connection, actor.userId))
          return repository.findBudget(connection, fullName);
        if (!actor.employeeNumber) return null;
        return repository.findBudget(connection, fullName, {
          supervisorEmployeeNumber: String(actor.employeeNumber),
        });
      });
      if (totalPackage === null)
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Employee not found');
      return { fullName, totalPackage };
    },

    /** What the caller may do beyond the route permission; the same probe enforces it on save. */
    async capabilities(actor) {
      const isHr = await read((connection) => repository.isHrUser(connection, actor.userId));
      return { canManageTicket: isHr };
    },

    async filterOptions(actor) {
      const isHr = await read((connection) => repository.isHrUser(connection, actor.userId));
      return read((connection) =>
        repository.listFilterOptions(connection, {
          scopeUserId: isHr ? null : actor.userId,
        }),
      );
    },
  };
}

/** One approval cycle as the requisition page shows it (no internal ids or snapshots). */
function approvalCycle(cycle) {
  const stageNoById = new Map((cycle.stages ?? []).map((stage) => [stage.stageId, stage.stageNo]));
  return {
    cycleNo: cycle.cycleNo,
    eventCode: cycle.eventCode,
    status: cycle.status,
    currentStageNo: cycle.currentStageNo ?? null,
    submittedAt: cycle.submittedAt ?? null,
    submittedByName: cycle.submittedByName ?? null,
    completedAt: cycle.completedAt ?? null,
    stages: (cycle.stages ?? []).map((stage) => ({
      stageNo: stage.stageNo,
      levelName: stage.levelName,
      status: stage.status,
      completedAt: stage.completedAt ?? null,
    })),
    tasks: (cycle.tasks ?? []).map((task) => ({
      stageNo: stageNoById.get(task.stageId) ?? null,
      holderName: task.holderName ?? null,
      originalName: task.originalName ?? null,
      status: task.status,
      outcome: task.outcome ?? null,
      dueAt: task.dueAt ?? null,
      completedAt: task.completedAt ?? null,
    })),
    actions: (cycle.actions ?? []).map((action) => ({
      actionCode: action.actionCode,
      actorName: action.actorName ?? null,
      toName: action.toName ?? null,
      comment: action.comment ?? null,
      actedAt: action.actedAt ?? null,
    })),
  };
}

/** 'YYYY-MM-DD' (or a full ISO string) → the stored legacy 'DD-Mon-YY' form (README §3.1). */
function toLegacyDate(value) {
  return formatLegacyDate(value, { twoDigitYear: true });
}

/** Empty/absent optional text and ids bind NULL — the legacy literal 'null' quirk is not reproduced. */
function emptyToNull(value) {
  return value === '' || value === undefined ? null : value;
}

/** Escapes a free-text term into the upper-case LIKE pattern the fixed filters bind. */
function likePattern(term) {
  return searchPattern(term, { emptyValue: null });
}

/** Validates multer uploads against the §9 extension allowlist and magic-byte signatures. */
async function normalizeFiles(files) {
  const list = Array.isArray(files) ? files : [];
  for (const file of list) {
    const check = await validateUploadFile(file);
    if (!check.ok) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        {
          field: 'files',
          message:
            check.reason === 'SIGNATURE'
              ? `File content does not match its extension: ${String(file?.originalname ?? '').slice(0, 100)}`
              : `Unsupported file extension: ${String(file?.originalname ?? '').slice(0, 100)}`,
        },
      ]);
    }
  }
  // Uploads arrive as temporary files (multer disk storage) or, from callers in code, buffers.
  return list.map((file) => ({
    fileName: file.originalname,
    buffer: file.buffer,
    path: file.path,
  }));
}
