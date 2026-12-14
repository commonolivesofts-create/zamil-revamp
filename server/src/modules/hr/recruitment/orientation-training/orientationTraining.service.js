import { randomUUID } from 'node:crypto';
import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { searchPattern } from '../../../../database/queryHelpers.js';
import { cachedCounts } from '../../../../shared/cache/cachedCounts.js';
import { cachedLookup } from '../../../../shared/cache/cachedLookup.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import { parsePermission } from '../../../access-control/authorization.service.js';
import { riyadhTodayIso } from '../../../../shared/utils/date.js';
import { logger as defaultLogger } from '../../../../shared/logger/index.js';
import * as defaultRepository from './orientationTraining.repository.js';
import {
  ACTIVITY_EVENTS,
  isOrientationApprovalParticipant,
  notifyOrientationUser,
  ORIENTATION_FORM_CODE,
} from './orientationTraining.workflow.js';
import { SKILLS_BY_TYPE } from './orientationTraining.validation.js';
import { createUnconfiguredDelivery } from '../../../notifications/delivery.js';
import { composePostponeEmail } from './orientationTraining.email.js';
import { ORIENTATION_OFFER_STATUSES } from '../employment-offer/employmentOffer.service.js';
import {
  activitiesWithoutHead,
  employeeType,
  isEditable,
  legacyTime,
  orientationDays,
  orientationPeriod,
  statusLabel,
} from './orientationTraining.rules.js';

const blankToNull = (value) =>
  value === undefined || value === null || value === '' ? null : value;
const notFound = (what = 'Orientation training') =>
  new AppError(404, 'RESOURCE_NOT_FOUND', `${what} was not found`);
const conflict = (action = 'deleted') =>
  new AppError(
    409,
    'ORIENTATION_TRAINING_NOT_DRAFT',
    action === 'deleted'
      ? 'Only draft orientation trainings can be deleted'
      : `Only draft or rejected orientation trainings can be ${action}`,
  );
const forbidden = () =>
  new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.');
const VIEW = parsePermission('HR.ORIENTATION_TRAININGS', 'VIEW');
const notLive = () =>
  new AppError(
    409,
    'APPROVAL_NOT_LIVE',
    'Approvals for orientation training are not switched on yet. Ask the workflow administrator to go live.',
  );
const insertionFailed = () =>
  new AppError(500, 'ORIENTATION_TRAINING_INSERT_FAILED', 'Orientation training was not created');

export function createOrientationTrainingService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  workflowRuntime = null,
  // `authorizationService.holds`; denies by default so a missing wiring never widens access.
  holds = async () => false,
  countsCache,
  // Shared reference-lookup cache (only HR's unfiltered employee list uses it).
  lookupCache = null,
  logger = defaultLogger,
  // Mail channel (SMTP when configured); postpone notices go to affected participants.
  delivery = createUnconfiguredDelivery(),
  // WF2 notification store (tests); defaults to the runtime repository.
  notificationStore,
}) {
  const read = (work) => withConnection(POOLS.LOW, work);

  /**
   * The record's tables. The two variants number their headers independently, so legacy opens a
   * record as form/{id}/{Y|N}: an explicit flag wins. Otherwise the registry
   * (XXZP_NHT_MASTER_FLAG), and for legacy shared rows that were never registered, the table that
   * holds the ID (PRODUCTION when both or neither do, as legacy checkFlagStatus).
   */
  async function selectedTable(connection, headerId, flag) {
    if (flag) return repository.TABLES[flag];
    const tableName = await repository.findTableName(connection, headerId);
    if (tableName) return tableName === 'SHARED' ? repository.TABLES.Y : repository.TABLES.N;
    const shared = await repository.headerExists(connection, repository.TABLES.Y, headerId);
    const production = await repository.headerExists(connection, repository.TABLES.N, headerId);
    return shared && !production ? repository.TABLES.Y : repository.TABLES.N;
  }

  /**
   * Record-level access by ID: the creator, an HR user (XXZP_HR lookup, as for list scoping), or
   * a user in the trained employee's department who holds HR.ORIENTATION_TRAININGS:VIEW.
   * Returns the record's table and header; unknown IDs are 404 and other records 403.
   */
  // `viewHeld` (the actor holds HR.ORIENTATION_TRAININGS:VIEW) is resolved before the caller opens
  // its connection: `holds` takes a pool connection of its own, and asking for one while holding
  // a connection (and row locks) can exhaust the pool under load.
  async function authorizeRecord(
    connection,
    actor,
    headerId,
    flag,
    { forUpdate = false, viewHeld } = {},
  ) {
    const table = await selectedTable(connection, headerId, flag);
    const header = await repository.findHeader(connection, table, headerId, { forUpdate });
    if (!header) throw notFound();
    if (
      String(header.createdBy) === String(actor.employeeNumber) ||
      String(header.createdBy) === String(actor.userId)
    )
      return { table, header };
    if (await repository.isHrUser(connection, actor.userId)) return { table, header };
    if (
      header.empNo &&
      (await repository.isSameDepartment(connection, {
        actorEmployeeNumber: actor.employeeNumber,
        subjectEmployeeNumber: header.empNo,
      })) &&
      viewHeld
    ) {
      return { table, header };
    }
    if (
      table === repository.TABLES.N &&
      (await isOrientationApprovalParticipant(workflowRuntime, connection, {
        userId: actor.userId,
        headerId,
      }))
    ) {
      return { table, header };
    }
    throw forbidden();
  }

  function approvalCycle(cycle) {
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
  }

  async function approvalState(connection, table, headerId) {
    if (table !== repository.TABLES.N || !workflowRuntime) return { live: false, cycles: [] };
    const live = await workflowRuntime.isLive(connection, ORIENTATION_FORM_CODE);
    const cycles = await workflowRuntime.timeline(connection, {
      formCode: ORIENTATION_FORM_CODE,
      recordKey: { HEADER_ID: String(headerId) },
    });
    return { live, cycles: cycles.map(approvalCycle) };
  }

  /**
   * The employee of a request (legacy getEmpNum): HR may choose any current employee, any other
   * user only themselves. Name, section, division, position, type, start date and person ID are
   * read from the employee master, never from the body (legacy fills them read only).
   */
  async function requestEmployee(connection, actor, empNo) {
    if (
      String(empNo) !== String(actor.employeeNumber) &&
      !(await repository.isHrUser(connection, actor.userId))
    ) {
      throw forbidden();
    }
    const employee = await repository.findEmployee(connection, empNo);
    if (!employee) throw notFound('Current employee');
    return employee;
  }

  const employeeColumns = (employee) => ({
    empNo: employee.empNo,
    section: employee.section,
    empname: employee.empname,
    personId: employee.personId,
    division: employee.division,
    position: employee.position,
    empType: employeeType(employee.empType),
    startDate: employee.startDate || null,
  });

  // Legacy row: Training, Department Head, From/To Date, Time From/To and Remark as entered (all
  // optional); Orientation Days and Orientation Time computed as the legacy script does.
  function lineBinds(headerId, actorId, item) {
    const fromDate = blankToNull(item.fromDate);
    const toDate = blankToNull(item.toDate);
    const timeFrom = legacyTime(blankToNull(item.timeFrom));
    const timeTo = legacyTime(blankToNull(item.timeTo));
    const days = orientationDays(fromDate, toDate);
    return {
      headerId,
      department: item.department,
      departmentHead: blankToNull(item.departmentHead),
      headEmpNo: blankToNull(item.departmentHeadEmpNo),
      orientationPeriod: orientationPeriod(timeFrom, timeTo),
      timeFrom,
      timeTo,
      remarks: blankToNull(item.remarks),
      createdBy: actorId,
      fromDate,
      toDate,
      orientationDays: days === null ? null : String(days),
    };
  }

  /**
   * A schedule may be started from an employment offer (HR only) when the offer is Completed (HR
   * recorded the in-person acceptance date) and no other open schedule exists for it. The offer
   * row is locked meanwhile. Same rule as the offer's onboarding check.
   */
  async function assertOfferCanStartOrientation(connection, actor, table, offerId) {
    if (!(await repository.isHrUser(connection, actor.userId))) throw forbidden();
    if (table !== repository.TABLES.N) {
      throw new AppError(
        422,
        'OFFER_LINK_UNSUPPORTED',
        'Only Production schedules can be linked to an employment offer.',
      );
    }
    const status = await repository.findOfferStatus(connection, offerId);
    if (!status) throw notFound('Employment offer');
    if (!ORIENTATION_OFFER_STATUSES.includes(status)) {
      throw new AppError(
        422,
        'OFFER_NOT_READY',
        'Orientation can be scheduled only from a completed employment offer (acceptance date recorded).',
      );
    }
    const existing = await repository.findOrientationForOffer(connection, offerId);
    if (existing) {
      throw new AppError(
        409,
        'ORIENTATION_EXISTS',
        'An orientation training already exists for this employment offer.',
        { headerId: existing },
      );
    }
  }

  /** Tells the schedule's creator (HR) on its workflow request that every activity has an outcome. */
  // The recipient is the approved request's requester (an app USER_ID). CREATED_BY is not used:
  // it holds an employee number or a user ID depending on the creator, so it cannot be mapped
  // reliably. Never undoes the outcome: any failure here is logged and the outcome still saves.
  async function notifyActivitiesDone(connection, headerId) {
    if (!workflowRuntime) return;
    try {
      const cycles = await workflowRuntime.timeline(connection, {
        formCode: ORIENTATION_FORM_CODE,
        recordKey: { HEADER_ID: String(headerId) },
      });
      const cycle = cycles.at(-1);
      await notifyOrientationUser(
        connection,
        { logger, ...(notificationStore ? { notificationStore } : {}) },
        {
          recipientUserId: cycle?.requesterUserId,
          instanceId: cycle?.instanceId,
          eventCode: ACTIVITY_EVENTS.DONE,
          dedupeKey: `orient:${headerId}:done`,
        },
      );
    } catch (error) {
      logger.error({ err: error, headerId }, 'Orientation "activities finished" notice not sent');
    }
  }

  async function notifyActivityDelegated(connection, headerId, lineId, targetEmpNo) {
    if (!workflowRuntime || !repository.findActiveUserIdByEmployeeNumber) return;
    try {
      const recipientUserId = await repository.findActiveUserIdByEmployeeNumber(
        connection,
        targetEmpNo,
      );
      if (!recipientUserId) return;
      const cycles = await workflowRuntime.timeline(connection, {
        formCode: ORIENTATION_FORM_CODE,
        recordKey: { HEADER_ID: String(headerId) },
      });
      const cycle = cycles.at(-1);
      await notifyOrientationUser(
        connection,
        { logger, ...(notificationStore ? { notificationStore } : {}) },
        {
          recipientUserId,
          instanceId: cycle?.instanceId,
          eventCode: ACTIVITY_EVENTS.ASSIGNED,
          dedupeKey: `orient:${headerId}:delegated:${lineId}:${targetEmpNo}`,
        },
      );
    } catch (error) {
      logger.error({ err: error, headerId, lineId }, 'Orientation delegation notice not sent');
    }
  }

  async function resolvePostponeEmailTargets(connection, activity, actor) {
    if (!delivery?.configured) return { recipients: [], actedByName: null };
    const candidates = [
      activity.empNo ? () => repository.findEmployeeEmail?.(connection, activity.empNo) : null,
      activity.departmentHeadEmpNo &&
      String(activity.departmentHeadEmpNo) !== String(actor.employeeNumber ?? '')
        ? () => repository.findEmployeeEmail?.(connection, activity.departmentHeadEmpNo)
        : null,
      activity.createdBy &&
      ![actor.userId, actor.employeeNumber]
        .filter((v) => v !== null && v !== undefined)
        .some((v) => String(v) === String(activity.createdBy))
        ? async () =>
            (await repository.findEmployeeEmail?.(connection, activity.createdBy)) ||
            (await repository.findUserEmail?.(connection, activity.createdBy))
        : null,
    ].filter(Boolean);
    const seen = new Set();
    const recipients = [];
    for (const lookup of candidates) {
      const address = String((await lookup()) ?? '')
        .trim()
        .toLowerCase();
      if (/^[^\s@]+@[^\s@]+$/.test(address) && !seen.has(address)) {
        seen.add(address);
        recipients.push(address);
      }
    }
    const actedByName = actor.employeeNumber
      ? ((await repository.findActorName?.(connection, actor.employeeNumber)) ?? null)
      : null;
    return { recipients, actedByName };
  }

  async function sendPostponeEmails({ recipients, ...context }) {
    if (!delivery?.configured || !recipients?.length) return;
    const message = composePostponeEmail(context);
    for (const to of recipients) {
      try {
        await delivery.deliverWorkflowMessage({ to, ...message });
      } catch (error) {
        logger.error(
          { err: error, headerId: context.activity.headerId, lineId: context.activity.lineId },
          'Orientation postpone e-mail not sent',
        );
      }
    }
  }

  /**
   * The head employee number decides who signs off an activity, so it must be one of the managers
   * the head picker offers and belong to the head name saved on the same line.
   */
  async function assertDepartmentHeads(connection, lines) {
    const picked = lines.filter((item) => blankToNull(item.departmentHeadEmpNo));
    if (picked.length === 0) return;
    const managers = new Map(
      (await repository.listManagers(connection)).map((m) => [String(m.empNo), m.fullName]),
    );
    const normalize = (value) =>
      String(value ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .toUpperCase();
    for (const item of picked) {
      const name = managers.get(String(item.departmentHeadEmpNo).trim());
      if (name === undefined || normalize(name) !== normalize(item.departmentHead)) {
        throw new AppError(
          422,
          'INVALID_DEPARTMENT_HEAD',
          'Choose the department head from the list for every activity.',
          { department: item.department },
        );
      }
    }
  }

  async function replaceLines(connection, table, headerId, actorId, lines) {
    await assertDepartmentHeads(connection, lines);
    await repository.deleteLines(connection, table, headerId);
    for (const item of lines) {
      await repository.insertLine(connection, table, lineBinds(headerId, actorId, item));
    }
  }

  async function loadOpenActivity(
    connection,
    actor,
    headerId,
    lineId,
    notOpenMessage,
    pendingMessage = null,
  ) {
    // Serialise updates per schedule: with the header row locked, sign-off, rescheduling, and
    // delegation always observe consistent status and progress (pending === 0 -> notify once).
    if (!(await repository.lockScheduleHeader(connection, headerId))) {
      throw notFound('Orientation activity');
    }
    const activity = await repository.findActivity(connection, headerId, lineId);
    if (!activity) throw notFound('Orientation activity');
    const isHead =
      actor.employeeNumber && String(activity.departmentHeadEmpNo) === String(actor.employeeNumber);
    if (!isHead && !(await repository.isHrUser(connection, actor.userId))) throw forbidden();
    if (statusLabel(activity.headerStatus) !== 'Approved' || !activity.activityStatus) {
      throw new AppError(409, 'ACTIVITY_NOT_OPEN', notOpenMessage);
    }
    if (pendingMessage && activity.activityStatus !== 'PENDING') {
      throw new AppError(409, 'ACTIVITY_ALREADY_DECIDED', pendingMessage);
    }
    return activity;
  }

  return {
    async create(actor, body) {
      return withTransaction(POOLS.LOW, async (connection) => {
        const employee = await requestEmployee(connection, actor, body.empNo);
        const flag = await repository.resolveFlag(connection, body.empNo);
        if (!flag) throw notFound('Current employee assignment');
        const table = repository.TABLES[flag];
        const offerId = blankToNull(body.offerId);
        if (offerId) await assertOfferCanStartOrientation(connection, actor, table, offerId);
        await assertDepartmentHeads(connection, body.lines);
        const uuid = randomUUID();
        // Scheduled By: the signed-in user's name (legacy returnRec; "IT" when none is found).
        const actorName =
          (await repository.findActorName(connection, actor.employeeNumber)) || 'IT';
        // HEADER_ID comes from the header table's identity column (RETURNING INTO).
        const headerId = await repository.insertHeader(connection, table, {
          uuid,
          ...employeeColumns(employee),
          // Legacy copies From into the read-only To.
          fromOrient: body.fromOrient,
          toOrient: body.fromOrient,
          orientationBy: actorName,
          createdBy: actor.employeeNumber ?? actor.userId,
        });
        if (!headerId) throw insertionFailed();
        const reference = await repository.setReference(
          connection,
          table,
          headerId,
          employee.division,
        );
        await repository.registerFlag(connection, headerId, table.tableName);
        if (offerId) await repository.setOfferLink(connection, headerId, offerId);
        for (const item of body.lines) {
          await repository.insertLine(
            connection,
            table,
            lineBinds(headerId, actor.employeeNumber ?? actor.userId, item),
          );
        }
        return { headerId, flag, reference };
      });
    },

    /**
     * The list total of each filter set for the dashboard, in the list's scope (HR: every
     * request of the variant; others: their own); one statement per variant table (flag).
     */
    async counts(actor, { queries, fresh }) {
      return cachedCounts(
        countsCache,
        { module: 'orientations', userId: actor.userId, queries, fresh },
        (missing) =>
          read(async (connection) => {
            const isHr = await repository.isHrUser(connection, actor.userId);
            const counts = new Array(missing.length);
            for (const flag of Object.keys(repository.TABLES)) {
              const positions = missing.flatMap((query, index) =>
                query.flag === flag ? [index] : [],
              );
              if (!positions.length) continue;
              const values = await repository.countTrainings(connection, repository.TABLES[flag], {
                queries: positions.map((index) =>
                  Object.fromEntries(
                    Object.entries(missing[index]).filter(([key]) => key !== 'flag'),
                  ),
                ),
                createdBy: isHr ? null : actor.userId,
                createdByEmployeeNumber: isHr ? null : actor.employeeNumber,
              });
              positions.forEach((index, position) => {
                counts[index] = values[position];
              });
            }
            return counts;
          }),
      );
    },

    async list(
      actor,
      {
        flag,
        page,
        pageSize,
        search,
        status,
        empNo,
        empType,
        dateFrom,
        dateTo,
        activity,
        sortBy,
        sortDir,
      },
    ) {
      const table = repository.TABLES[flag];
      const filters = {
        ...(search ? { search: searchPattern(search) } : {}),
        status,
        empNo,
        empType,
        dateFrom,
        dateTo,
        activity,
      };
      // Legacy newhiretrain_list: HR sees every request of the variant, others their own.
      return read(async (connection) => {
        const isHr = await repository.isHrUser(connection, actor.userId);
        return repository.listTrainings(connection, table, {
          filters,
          createdBy: isHr ? null : actor.userId,
          createdByEmployeeNumber: isHr ? null : actor.employeeNumber,
          limit: pageSize,
          offset: (page - 1) * pageSize,
          sortBy,
          sortDir,
        });
      });
    },

    async get(actor, headerId, flag) {
      const viewHeld = await holds(actor.userId, VIEW);
      return read(async (connection) => {
        const { table, header } = await authorizeRecord(connection, actor, headerId, flag, {
          viewHeld,
        });
        const lines = await repository.listLines(connection, table, headerId);
        const approval = await approvalState(connection, table, headerId);
        return { ...header, flag: table === repository.TABLES.Y ? 'Y' : 'N', lines, approval };
      });
    },

    /** The signed-in department head's activities on approved schedules (PENDING or DONE). */
    async myActivities(actor, { state = 'PENDING' } = {}) {
      if (!actor.employeeNumber) return [];
      return read((connection) =>
        repository.listHeadActivities(connection, { headEmpNo: actor.employeeNumber, state }),
      );
    },

    /**
     * A department head (or HR) records Completed / Not completed on one activity of an approved
     * schedule, from its first day on. The outcome can be corrected until every activity has one;
     * the last outcome tells the schedule's creator that the orientation is finished.
     */
    async recordActivityOutcome(actor, headerId, lineId, { outcome, remarks }) {
      return withTransaction(POOLS.LOW, async (connection) => {
        const activity = await loadOpenActivity(
          connection,
          actor,
          headerId,
          lineId,
          'Activities can be signed off only after the orientation schedule is approved.',
        );
        if (activity.fromDate && activity.fromDate > riyadhTodayIso()) {
          throw new AppError(
            409,
            'ACTIVITY_NOT_STARTED',
            `This activity starts on ${activity.fromDate}; record its outcome from that day.`,
          );
        }
        const before = await repository.activityProgress(connection, headerId);
        if (before.pending === 0) {
          throw new AppError(
            409,
            'ACTIVITIES_CLOSED',
            'Every scheduled activity of this orientation already has an outcome.',
          );
        }
        await repository.setActivityOutcome(connection, {
          headerId,
          lineId,
          outcome,
          remarks: blankToNull(remarks),
          // Always the app USER_ID, so the column holds one kind of identifier.
          actedBy: actor.userId,
        });
        const progress = await repository.activityProgress(connection, headerId);
        if (progress.pending === 0) await notifyActivitiesDone(connection, headerId);
        return { headerId, lineId, outcome, progress };
      });
    },

    /**
     * Postpones or reschedules a pending activity on an approved schedule to today or a future
     * date. Allowed both before and after the originally planned date until an outcome is recorded.
     */
    async rescheduleActivity(actor, headerId, lineId, { fromDate, toDate, remarks }) {
      const outcome = await withTransaction(POOLS.LOW, async (connection) => {
        const activity = await loadOpenActivity(
          connection,
          actor,
          headerId,
          lineId,
          'Activities can be postponed only after the orientation schedule is approved.',
          'Completed or missed activities cannot be postponed.',
        );
        const nextToDate = blankToNull(toDate) ?? fromDate;
        const days = orientationDays(fromDate, nextToDate);
        const nextRemarks = blankToNull(remarks) ?? blankToNull(activity.remarks);
        await repository.rescheduleActivity(connection, {
          headerId,
          lineId,
          fromDate,
          toDate: nextToDate,
          orientationDays: days === null ? null : String(days),
          remarks: nextRemarks,
          actedBy: actor.userId,
        });
        const emailMeta = await resolvePostponeEmailTargets(connection, activity, actor);
        return {
          result: { headerId, lineId, fromDate, toDate: nextToDate, remarks: nextRemarks },
          emailContext: {
            activity,
            previousFromDate: activity.fromDate,
            previousToDate: activity.toDate,
            fromDate,
            toDate: nextToDate,
            remarks: nextRemarks,
            ...emailMeta,
          },
        };
      });
      await sendPostponeEmails(outcome.emailContext);
      return outcome.result;
    },

    /** Lists candidate trainers for activity delegation (available to HR and heads with pending work). */
    async activityTrainers(actor) {
      return read(async (connection) => {
        const isHr = await repository.isHrUser(connection, actor.userId);
        if (!isHr) {
          if (!actor.employeeNumber) throw forbidden();
          const pending = await repository.listHeadActivities(connection, {
            headEmpNo: actor.employeeNumber,
            state: 'PENDING',
          });
          if (!pending.length) throw forbidden();
        }
        const managers = await repository.listManagers(connection);
        return [...managers].sort((a, b) => String(a.fullName).localeCompare(String(b.fullName)));
      });
    },

    /**
     * Reassigns a pending activity on an approved schedule to another trainer when the assigned
     * trainer is unavailable.
     */
    async delegateActivity(actor, headerId, lineId, { trainerEmpNo, remarks }) {
      return withTransaction(POOLS.LOW, async (connection) => {
        const activity = await loadOpenActivity(
          connection,
          actor,
          headerId,
          lineId,
          'Activities can be delegated only after the orientation schedule is approved.',
          'Completed or missed activities cannot be delegated.',
        );
        const targetEmpNo = String(trainerEmpNo).trim();
        if (activity.departmentHeadEmpNo && String(activity.departmentHeadEmpNo) === targetEmpNo) {
          throw new AppError(
            409,
            'SAME_ACTIVITY_TRAINER',
            'Choose a different trainer to delegate this activity to.',
          );
        }
        const managers = await repository.listManagers(connection);
        const target = managers.find((item) => String(item.empNo).trim() === targetEmpNo);
        if (!target) {
          throw new AppError(
            422,
            'INVALID_DEPARTMENT_HEAD',
            'Choose a valid trainer from the directory.',
          );
        }
        const nextRemarks = blankToNull(remarks) ?? blankToNull(activity.remarks);
        await repository.delegateActivity(connection, {
          headerId,
          lineId,
          trainerEmpNo: target.empNo,
          trainerName: target.fullName,
          remarks: nextRemarks,
          actedBy: actor.userId,
        });
        await notifyActivityDelegated(connection, headerId, lineId, target.empNo);
        return {
          headerId,
          lineId,
          trainerEmpNo: target.empNo,
          trainerName: target.fullName,
          remarks: nextRemarks,
        };
      });
    },

    async submit(actor, headerId, flag) {
      if (!workflowRuntime) throw notLive();
      const viewHeld = await holds(actor.userId, VIEW);
      const result = await withTransaction(POOLS.LOW, async (connection) => {
        const { table, header } = await authorizeRecord(connection, actor, headerId, flag, {
          forUpdate: true,
          viewHeld,
        });
        if (table !== repository.TABLES.N) {
          throw new AppError(
            409,
            'ORIENTATION_VARIANT_NOT_SUPPORTED',
            'Only Production orientation schedules can be submitted to Workflow Manager V2.',
          );
        }
        const own = [actor.employeeNumber, actor.userId]
          .filter((value) => value !== null && value !== undefined)
          .some((value) => String(value) === String(header.createdBy));
        const isHr = await repository.isHrUser(connection, actor.userId);
        if (!own && !isHr) {
          throw new AppError(
            403,
            'NOT_REQUESTER',
            'Only the requester or HR can submit this schedule.',
          );
        }
        const status = statusLabel(header.rawStatus);
        if (!['Draft', 'Rejected'].includes(status)) {
          throw new AppError(
            409,
            'CANNOT_SUBMIT_STATUS',
            status === 'Approved'
              ? 'This orientation training is already approved.'
              : 'This orientation training is already in approval.',
          );
        }
        const missingHeads = activitiesWithoutHead(
          await repository.listLines(connection, table, headerId),
          header.fromOrient,
        );
        if (missingHeads.length) {
          throw new AppError(
            422,
            'DEPARTMENT_HEAD_REQUIRED',
            `Choose a department head from the list for every scheduled activity before submitting: ${missingHeads.join(', ')}.`,
            { activities: missingHeads },
          );
        }
        if (!(await workflowRuntime.isLive(connection, ORIENTATION_FORM_CODE))) throw notLive();
        const cycles = await workflowRuntime.timeline(connection, {
          formCode: ORIENTATION_FORM_CODE,
          recordKey: { HEADER_ID: String(headerId) },
        });
        const rejected = cycles.at(-1)?.status === 'REJECTED';
        const eventCode = rejected ? 'RESUBMIT' : 'SUBMIT';
        const submitted = await workflowRuntime.submit(connection, {
          formCode: ORIENTATION_FORM_CODE,
          eventCode,
          recordKey: { HEADER_ID: String(headerId) },
          actorUserId: actor.userId,
        });
        return { ...submitted, eventCode };
      });
      await workflowRuntime.sendQueued(result);
      return {
        headerId: String(headerId),
        status: 'Inprocess',
        eventCode: result.eventCode,
        cycleNo: result.cycleNo ?? null,
        resumed: Boolean(result.resumed),
        alreadySubmitted: Boolean(result.alreadySubmitted),
      };
    },

    async update(actor, headerId, body, flag) {
      const viewHeld = await holds(actor.userId, VIEW);
      return withTransaction(POOLS.LOW, async (connection) => {
        // Locked: a submit committed meanwhile is seen before anything is written.
        const { table, header } = await authorizeRecord(connection, actor, headerId, flag, {
          forUpdate: true,
          viewHeld,
        });
        if (!isEditable(header.rawStatus)) throw conflict('updated');
        const employee = await requestEmployee(connection, actor, body.empNo);
        // Saving sets the status back to Draft (legacy), so a rejected request can be re-submitted.
        const changed = await repository.updateHeader(connection, table, {
          headerId,
          ...employeeColumns(employee),
          fromOrient: body.fromOrient,
          toOrient: body.fromOrient,
          // Scheduled By keeps its saved value.
          orientationBy: header.orientationBy || 'IT',
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        if (!changed) throw notFound();
        await replaceLines(
          connection,
          table,
          headerId,
          actor.employeeNumber ?? actor.userId,
          body.lines,
        );
        return { headerId, flag: table === repository.TABLES.Y ? 'Y' : 'N' };
      });
    },

    async remove(actor, headerId, flag) {
      const viewHeld = await holds(actor.userId, VIEW);
      return withTransaction(POOLS.LOW, async (connection) => {
        const { table, header } = await authorizeRecord(connection, actor, headerId, flag, {
          forUpdate: true,
          viewHeld,
        });
        if (header.status !== 'Draft') throw conflict();
        await repository.deleteLines(connection, table, headerId);
        if (!(await repository.deleteHeader(connection, table, headerId))) throw notFound();
        await repository.deleteFlag(connection, headerId);
        return { headerId, deleted: true };
      });
    },

    async removeLine(actor, headerId, lineId, flag) {
      const viewHeld = await holds(actor.userId, VIEW);
      return withTransaction(POOLS.LOW, async (connection) => {
        const { table, header } = await authorizeRecord(connection, actor, headerId, flag, {
          forUpdate: true,
          viewHeld,
        });
        if (!isEditable(header.rawStatus)) throw conflict('changed');
        if (!(await repository.deleteLine(connection, table, headerId, lineId))) {
          throw notFound('Orientation training line');
        }
        return { headerId, lineId, deleted: true };
      });
    },

    async flag(empNo) {
      const flag = await read((connection) => repository.resolveFlag(connection, empNo));
      if (!flag) throw notFound('Current employee assignment');
      return { flag, tableName: repository.TABLES[flag].tableName };
    },

    async employees(actor, search = '') {
      // A one-character search would match most of the master; the form filters its loaded
      // list locally until two characters are typed.
      if (String(search ?? '').trim().length === 1) return [];
      return read(async (connection) => {
        const isHr = await repository.isHrUser(connection, actor.userId);
        const list = () =>
          repository.listEmployees(connection, {
            search,
            employeeNumber: isHr ? null : String(actor.employeeNumber ?? ''),
          });
        // HR's unfiltered list is every current employee, the same for every HR user; anyone
        // else's list (their own record) and any search are read fresh.
        if (!isHr || String(search ?? '').trim()) return list();
        return [...(await cachedLookup(lookupCache, 'orientation:employees:hr', list))];
      });
    },

    managers() {
      return read((connection) => repository.listManagers(connection));
    },

    async employeeDetails(actor, empNo) {
      const employee = await read((connection) => requestEmployee(connection, actor, empNo));
      return { ...employee, empType: employeeType(employee.empType) };
    },

    // Legacy generateSkillTable: the training rows of the employee's type.
    skills(empType) {
      const type = employeeType(empType);
      return { empType: type, skills: [...SKILLS_BY_TYPE[type]] };
    },
  };
}
