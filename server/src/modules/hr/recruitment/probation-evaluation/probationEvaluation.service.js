import { randomUUID } from 'node:crypto';
import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { searchPattern } from '../../../../database/queryHelpers.js';
import { cachedCounts } from '../../../../shared/cache/cachedCounts.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import { parsePermission } from '../../../access-control/authorization.service.js';
import * as defaultRepository from './probationEvaluation.repository.js';
import * as defaultOrientationRepository from '../orientation-training/orientationTraining.repository.js';
import { riyadhTodayIso } from '../../../../shared/utils/date.js';
import {
  isProbationApprovalParticipant,
  PROBATION_FORM_CODE,
} from './probationEvaluation.workflow.js';
import {
  evaluationResult,
  fromStoredDate,
  isEditable,
  probationDueDate,
  ratingTotal,
  submitProblems,
  toStoredDate,
} from './probationEvaluation.rules.js';
import { FORM_TYPES } from './probationEvaluation.validation.js';

const VIEW = parsePermission('HR.PROBATION_EVALUATIONS', 'VIEW');

const text = (value) => (value === undefined || value === null || value === '' ? '-' : value);
const notFound = (what = 'Probation evaluation') =>
  new AppError(404, 'RESOURCE_NOT_FOUND', `${what} was not found`);
const forbidden = () =>
  new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.');
const notDraft = (action) =>
  new AppError(
    409,
    'PROBATION_EVALUATION_NOT_DRAFT',
    `Only draft probation evaluations can be ${action}`,
  );
const notEditable = () =>
  new AppError(
    409,
    'PROBATION_EVALUATION_NOT_DRAFT',
    'Only draft or rejected probation evaluations can be updated',
  );
const invalid = (details) =>
  new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details);
const notInHierarchy = () =>
  new AppError(403, 'FORBIDDEN', 'The employee is not in your reporting hierarchy.');
const notLive = () =>
  new AppError(
    409,
    'APPROVAL_NOT_LIVE',
    'Approvals for probation evaluations are not switched on yet. Ask the workflow administrator to go live.',
  );

export { searchPattern };

const toDateTime = (value) => {
  if (value instanceof Date) return value.getTime();
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
};

export function createProbationEvaluationService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  workflowRuntime = null,
  // `authorizationService.holds`; denies by default so a missing wiring never widens access.
  holds = async () => false,
  countsCache,
  orientationRepository = defaultOrientationRepository,
  today = riyadhTodayIso,
}) {
  const read = (work) => withConnection(POOLS.LOW, work);

  /** The latest orientation of an employee with each activity's outcome, or null. */
  async function orientationSummary(connection, empNo) {
    const headerId = await orientationRepository.findLatestScheduleForEmployee(connection, empNo);
    if (!headerId) return null;
    const table = orientationRepository.TABLES.N;
    const header = await orientationRepository.findHeader(connection, table, headerId);
    const lines = await orientationRepository.listLines(connection, table, headerId);
    return {
      headerId,
      reference: header?.reference ?? null,
      status: header?.status ?? null,
      activities: lines.map((line) => ({
        activity: line.department,
        departmentHead: line.departmentHead,
        fromDate: line.fromDate,
        activityStatus: line.activityStatus ?? null,
        activityRemarks: line.activityRemarks ?? null,
      })),
    };
  }

  /**
   * Record-level access by ID: the creator, HR, same-department VIEW, and (for GET only) a V2
   * approval participant. Returns the record's facts; unknown IDs are 404 and other records 403.
   */
  // `viewHeld` (whether the actor holds the module VIEW permission) is resolved before the caller
  // opens its connection: `holds` takes a pool connection of its own, and asking for it while
  // holding one (and row locks) can exhaust the pool under load.
  async function authorizeRecord(
    connection,
    actor,
    headerId,
    { approvalParticipant = false, forUpdate = false, viewHeld } = {},
  ) {
    const facts = await repository.findAccessFacts(connection, headerId, { forUpdate });
    if (!facts) throw notFound();
    if (
      String(facts.createdBy) === String(actor.userId) ||
      String(facts.createdBy) === String(actor.employeeNumber)
    )
      return facts;
    if (await repository.isHrUser(connection, actor.employeeNumber)) return facts;
    if (
      facts.employeeNumber &&
      (await repository.isSameDepartment(connection, {
        actorEmployeeNumber: actor.employeeNumber,
        subjectEmployeeNumber: facts.employeeNumber,
      })) &&
      viewHeld
    ) {
      return facts;
    }
    if (
      approvalParticipant &&
      (await isProbationApprovalParticipant(workflowRuntime, connection, {
        userId: actor.userId,
        headerId,
      }))
    ) {
      return facts;
    }
    throw forbidden();
  }

  /**
   * The lines of a new evaluation: the criteria of its form type, in order, each with the rating
   * sent at the same position (blank = 0, as legacy). Criterion texts never come from the client.
   */
  async function criteriaLines(connection, formType, ratings) {
    const criteria = await repository.findCriteria(connection, formType);
    if (!criteria.length) {
      throw new AppError(
        422,
        'PROBATION_CRITERIA_UNAVAILABLE',
        'The criteria of this form type are not available.',
      );
    }
    if (ratings.length > criteria.length) {
      throw invalid([{ field: 'lines', message: 'More ratings than criteria' }]);
    }
    return criteria.map((criterion, index) => ({
      ...criterion,
      rating: ratings[index]?.rating ?? 0,
    }));
  }

  async function loadDetail(connection, headerId) {
    const header = await repository.findHeader(connection, headerId);
    if (!header) throw notFound();
    const lines = await repository.listLines(connection, headerId);
    const totalRating = ratingTotal(lines);
    return {
      ...header,
      formDate: fromStoredDate(header.formDate),
      totalRating,
      evaluationResult: evaluationResult(totalRating),
      lines,
      approval: await approvalState(connection, headerId),
    };
  }

  const approvalCycle = (cycle) => {
    const stageNoById = new Map(
      (cycle.stages ?? []).map((stage) => [stage.stageId, stage.stageNo]),
    );
    return {
      cycleNo: cycle.cycleNo,
      eventCode: cycle.eventCode,
      status: cycle.status,
      currentStageNo:
        cycle.currentStageNo === null || cycle.currentStageNo === undefined
          ? null
          : Number(cycle.currentStageNo),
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
  };

  async function approvalState(connection, headerId) {
    if (!workflowRuntime) return { live: false, cycles: [] };
    const live = await workflowRuntime.isLive(connection, PROBATION_FORM_CODE);
    const cycles = await workflowRuntime.timeline(connection, {
      formCode: PROBATION_FORM_CODE,
      recordKey: { HEADER_ID: String(headerId) },
    });
    return { live, cycles: cycles.map(approvalCycle) };
  }

  return {
    formTypes: () => ({ formTypes: [...FORM_TYPES] }),

    criteria: (formType) =>
      read(async (connection) => ({
        formType,
        criteria: await repository.findCriteria(connection, formType),
      })),

    /**
     * The legacy save of a new evaluation (Probation_Model::add_form_data): DRAFT, the form type's
     * criteria, Comments / Suggestion / evaluation period / person ID stored as '-' and the grade
     * as 0 (none of them is filled by the legacy create form). The employee must be one the legacy
     * select offers (the actor's hierarchy); number, name, job title and department are read from
     * the employee master. Prepared by is the signed-in user; the total is computed.
     */
    async create(actor, body) {
      return withTransaction(POOLS.LOW, async (connection) => {
        const subject = await repository.findHierarchyEmployee(connection, {
          employeeNumber: actor.employeeNumber,
          subjectNumber: body.employeeNumber,
        });
        if (!subject) throw notInHierarchy();
        const details = await repository.findEmployeeDetails(connection, {
          empName: subject.fullName,
          employeeNumber: actor.employeeNumber,
        });
        const lines = await criteriaLines(connection, body.formType, body.lines);
        const uuid = randomUUID();
        const requestor = await repository.findRequestor(connection, actor.employeeNumber);
        // HEADER_ID and LINE_ID come from the tables' identity columns (RETURNING INTO).
        const headerId = await repository.insertHeader(connection, {
          // FORM_DATE: the joining date, as entered (legacy prf_date); blank is NULL.
          formDate: toStoredDate(body.formDate),
          empId: '-',
          grade: 0,
          evaluationPeriod: '-',
          formType: body.formType,
          totalRating: ratingTotal(lines),
          comment: '-',
          comments: '-',
          employeeName: subject.fullName,
          jobTitle: text(details?.job?.name),
          department: text(details?.dept?.name),
          employeeNumber: subject.employeeNumber,
          fromDate: body.fromDate,
          toDate: body.toDate,
          uuid,
          userName: text(requestor?.fullName),
          userMail: text(requestor?.emailAddress),
          createdBy: actor.employeeNumber ?? actor.userId,
        });
        if (!headerId) {
          throw new AppError(
            500,
            'PROBATION_EVALUATION_INSERT_FAILED',
            'Probation evaluation was not created',
          );
        }
        for (const line of lines) {
          await repository.insertLine(connection, {
            headerId,
            rating: line.rating,
            param: line.param,
            paramAr: text(line.paramAr),
          });
        }
        return { headerId, uuid };
      });
    },

    /** The list total of each filter set for the dashboard, in the list's scope, one statement. */
    async counts(actor, { queries, fresh }) {
      return cachedCounts(
        countsCache,
        { module: 'probations', userId: actor.userId, queries, fresh },
        (missing) =>
          read(async (c) => {
            const isHr = await repository.isHrUser(c, actor.employeeNumber);
            return repository.countEvaluations(c, {
              queries: missing,
              createdBy: isHr ? null : (actor.employeeNumber ?? actor.userId),
              legacyCreatedBy: isHr ? null : actor.userId,
            });
          }),
      );
    },

    async list(actor, { page, pageSize, sortBy, sortDir, search, ...filters }) {
      const { total, items } = await read(async (connection) => {
        const isHr = await repository.isHrUser(connection, actor.employeeNumber);
        const createdBy = isHr ? null : (actor.employeeNumber ?? actor.userId);
        return repository.listEvaluations(connection, {
          limit: pageSize,
          offset: (page - 1) * pageSize,
          filters: { ...filters, search: searchPattern(search) },
          createdBy,
          legacyCreatedBy: isHr ? null : actor.userId,
          sortBy,
          sortDir,
        });
      });
      return {
        total,
        items: items.map((item) => ({
          ...item,
          formDate: fromStoredDate(item.formDate),
          evaluationResult: evaluationResult(item.totalRating),
        })),
      };
    },

    async get(actor, headerId) {
      const viewHeld = await holds(actor.userId, VIEW);
      return read(async (connection) => {
        await authorizeRecord(connection, actor, headerId, { approvalParticipant: true, viewHeld });
        return loadDetail(connection, headerId);
      });
    },

    async submit(actor, headerId) {
      if (!workflowRuntime) throw notLive();
      const viewHeld = await holds(actor.userId, VIEW);
      const result = await withTransaction(POOLS.LOW, async (connection) => {
        const facts = await authorizeRecord(connection, actor, headerId, {
          forUpdate: true,
          viewHeld,
        });
        const own = [actor.employeeNumber, actor.userId]
          .filter((value) => value !== null && value !== undefined)
          .some((value) => String(value) === String(facts.createdBy));
        const isHr = await repository.isHrUser(connection, actor.employeeNumber);
        if (!own && !isHr) {
          throw new AppError(
            403,
            'NOT_REQUESTER',
            'Only the preparer or HR can submit this probation evaluation.',
          );
        }
        const requestStatus = String(facts.requestStatus ?? '').toUpperCase();
        if (!['DRAFT', 'REJECTED'].includes(requestStatus)) {
          throw new AppError(
            409,
            'CANNOT_SUBMIT_STATUS',
            requestStatus === 'APPROVED'
              ? 'This probation evaluation is already approved.'
              : 'This probation evaluation is already in approval.',
          );
        }

        const header = await repository.findHeader(connection, headerId);
        if (!header) throw notFound();
        const lines = await repository.listLines(connection, headerId);
        const problems = submitProblems({
          comment: header.comment,
          comments: header.comments,
          lines,
        });
        if (problems.length) throw invalid(problems);

        if (!(await workflowRuntime.isLive(connection, PROBATION_FORM_CODE))) throw notLive();
        const cycles = await workflowRuntime.timeline(connection, {
          formCode: PROBATION_FORM_CODE,
          recordKey: { HEADER_ID: String(headerId) },
        });
        const lastCycle = cycles.at(-1);
        if (lastCycle && ['IN_PROCESS', 'APPROVED'].includes(lastCycle.status)) {
          throw new AppError(
            409,
            'CANNOT_SUBMIT_STATUS',
            'This probation evaluation already has an active or completed approval cycle.',
          );
        }
        if (
          (requestStatus === 'REJECTED' && lastCycle && lastCycle.status !== 'REJECTED') ||
          (requestStatus === 'DRAFT' && lastCycle?.status === 'REJECTED')
        ) {
          throw new AppError(
            409,
            'APPROVAL_STATUS_MISMATCH',
            'The probation evaluation status does not match its latest approval cycle.',
          );
        }
        const eventCode = lastCycle?.status === 'REJECTED' ? 'RESUBMIT' : 'SUBMIT';
        const submitted = await workflowRuntime.submit(connection, {
          formCode: PROBATION_FORM_CODE,
          eventCode,
          recordKey: { HEADER_ID: String(headerId) },
          actorUserId: actor.userId,
        });
        return { ...submitted, eventCode };
      });
      await workflowRuntime.sendQueued(result);
      return {
        headerId: String(headerId),
        requestStatus: 'INPROCESS',
        eventCode: result.eventCode,
        cycleNo: result.cycleNo ?? null,
        resumed: Boolean(result.resumed),
        alreadySubmitted: Boolean(result.alreadySubmitted),
      };
    },

    /**
     * The legacy edit save (prf_uplines.php): Comments, Suggestion and every criterion's 1–5
     * rating are required and are all that is saved, with the computed total. The status is kept.
     * Inprocess and Approved evaluations are read only.
     */
    async update(actor, headerId, body) {
      const viewHeld = await holds(actor.userId, VIEW);
      return withTransaction(POOLS.LOW, async (connection) => {
        // Locked: a submit or decision committed meanwhile is seen before anything is written.
        const facts = await authorizeRecord(connection, actor, headerId, {
          forUpdate: true,
          viewHeld,
        });
        if (!isEditable(facts.requestStatus)) throw notEditable();
        const stored = await repository.listLines(connection, headerId);
        const ratings = new Map(body.lines.map((line) => [String(line.lineId), line.rating]));
        if (
          ratings.size !== stored.length ||
          stored.some((line) => !ratings.has(String(line.lineId)))
        ) {
          throw invalid([{ field: 'lines', message: 'Rate every criterion of the evaluation' }]);
        }
        const lines = stored.map((line) => ({ ...line, rating: ratings.get(String(line.lineId)) }));
        const problems = submitProblems({ comment: body.comment, comments: body.comments, lines });
        if (problems.length) throw invalid(problems);
        const changed = await repository.updateHeader(connection, {
          headerId,
          totalRating: ratingTotal(lines),
          comment: body.comment,
          comments: body.comments,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        if (!changed) throw notFound();
        for (const line of lines) {
          const updated = await repository.updateLine(connection, {
            headerId,
            lineId: line.lineId,
            rating: line.rating,
          });
          if (!updated) throw notFound('Probation evaluation line');
        }
        return { headerId };
      });
    },

    async remove(actor, headerId) {
      const viewHeld = await holds(actor.userId, VIEW);
      return withTransaction(POOLS.LOW, async (connection) => {
        const facts = await authorizeRecord(connection, actor, headerId, {
          forUpdate: true,
          viewHeld,
        });
        if (facts.requestStatus !== 'DRAFT') throw notDraft('deleted');
        const deleted = await repository.deleteEvaluation(connection, headerId);
        if (!deleted) throw notFound();
        return { headerId, deleted: true };
      });
    },

    // The actor is identified by employee number: XX_DIGI_EMP_MASTER.USER_ID is the legacy EBS ID.
    employees(actor, { search } = {}) {
      return read((connection) =>
        repository.listEmployees(connection, { employeeNumber: actor.employeeNumber, search }),
      );
    },

    requestor(actor) {
      return read((connection) => repository.findRequestor(connection, actor.employeeNumber));
    },

    /**
     * New hires of the actor's hierarchy whose probation ends within `withinDays` (or has ended)
     * and who have no evaluation yet. The end is the joining date plus the employment offer's
     * probationary period (3 months when unknown). Computed on read; there is no scheduler.
     */
    async dueEvaluations(actor, { withinDays = 30 } = {}) {
      if (!actor.employeeNumber) return [];
      const candidates = await read((connection) =>
        repository.listProbationCandidates(connection, { employeeNumber: actor.employeeNumber }),
      );
      const now = today();
      const horizon = new Date(`${now}T00:00:00Z`);
      horizon.setUTCDate(horizon.getUTCDate() + withinDays);
      const limit = horizon.toISOString().slice(0, 10);
      return candidates
        .map((candidate) => {
          const dueDate = probationDueDate(candidate.joiningDate, candidate.probationaryPeriod);
          return { ...candidate, dueDate, overdue: Boolean(dueDate && dueDate < now) };
        })
        .filter((candidate) => candidate.dueDate && candidate.dueDate <= limit)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    },

    /**
     * Prefill for a new evaluation of one employee of the actor's hierarchy: the employee's name
     * (the form's legacy key), joining date, probation end and their orientation outcomes.
     */
    async newHireContext(actor, empNo) {
      return read(async (connection) => {
        const subject = await repository.findHierarchyEmployee(connection, {
          employeeNumber: actor.employeeNumber,
          subjectNumber: empNo,
        });
        if (!subject) throw notInHierarchy();
        const employee = await orientationRepository.findEmployeeDetails(connection, empNo);
        const joiningDate = employee?.startDate ?? null;
        const probationaryPeriod = await repository.findProbationaryPeriod(connection, empNo);
        return {
          employeeNumber: subject.employeeNumber,
          fullName: subject.fullName,
          joiningDate,
          dueDate: probationDueDate(joiningDate, probationaryPeriod),
          probationaryPeriod,
          orientation: await orientationSummary(connection, empNo),
        };
      });
    },

    // Legacy getEmpDetails, limited to the employees the select offers (the actor's hierarchy).
    async employeeDetails(actor, empName) {
      const details = await read(async (connection) => {
        const subject = await repository.findHierarchyEmployee(connection, {
          employeeNumber: actor.employeeNumber,
          subjectName: empName,
        });
        if (!subject) throw notInHierarchy();
        return repository.findEmployeeDetails(connection, {
          empName,
          employeeNumber: actor.employeeNumber,
        });
      });
      if (!details) throw notFound('Employee');
      const start = toDateTime(details.hire?.startDate);
      const yearsInCompany =
        start === null ? null : Math.floor(Math.abs(Date.now() - start) / 31536000000);
      return { ...details, yearsInCompanay: yearsInCompany };
    },
  };
}
