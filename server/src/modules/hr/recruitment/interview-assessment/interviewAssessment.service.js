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
import { toLegacyDate } from '../../../../shared/utils/date.js';
import * as defaultRepository from './interviewAssessment.repository.js';
import { canonicalInterviewDivision } from './interviewDivision.js';
import { CANDIDATE_SOURCES, PAYROLL_UNITS } from './interviewAssessment.validation.js';

/*
 * Interview Assessment Form rules (README_interview_assessment_form.md). `authorize` has already
 * checked the actor's HR.INTERVIEW_ASSESSMENTS permission; these rules apply
 * on top:
 *   - STATUS is a plain data column: always written 'Incomplete' on insert, never updated.
 *   - requisitionNo must exist in XXZPI_PER_REQUISITIONS_ALL as REQUISITION_STATUS='Approved' (§9).
 *   - rate9 / cRating7 are recomputed server-side as the sum of the numeric ratings (§9).
 *   - Legacy defaults: empty text stores '-', empty numbers store 0; business dates travel as
 *     ISO 'YYYY-MM-DD' and are converted to the stored 'DD-Mon-YY' form (§3.1, §9).
 *   - Listing scope (§7.4) is decided from the actor: HR users see every record, non-HR users only
 *     rows they created — enforced server-side, never from the query string.
 *   - Delete is refused with 409 when the record is consumed downstream (STATUS 'Approved' and
 *     evaluation 'Passed'; owner decision: uniform guard, no admin bypass).
 * Insert, update and delete each run in ONE transaction covering all four tables.
 */
export { searchPattern, toLegacyDate };

// Legacy display mapping of the listing's statusLabel (README §7.3).
const STATUS_LABELS = Object.freeze({
  Inprocess: 'InProcess',
  Approved: 'Approved',
  Rejected: 'Rejected',
});

const text = (value) => (value === undefined || value === null || value === '' ? '-' : value);
const num = (value) => value ?? 0;
const sumRatings = (values) =>
  values.reduce((sum, value) => (/^[1-5]$/.test(value) ? sum + Number(value) : sum), 0);

/** Workflow Manager V2 form code (registered by the workflow administrator). */
export const INTERVIEW_FORM_CODE = 'INTERVIEW_ASSESSMENTS';
const SUBMITTABLE = Object.freeze(['Incomplete', 'Rejected']);
const notLive = () =>
  new AppError(
    409,
    'APPROVAL_NOT_LIVE',
    'Approvals for interview assessments are not switched on yet. Ask the workflow administrator to go live.',
  );

const notFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Interview assessment not found');
// An assessment in approval or approved is fixed: the approvers decided on (and the Employment
// Offer form consumes) exactly these answers.
const LOCKED_FOR_UPDATE = Object.freeze(['Inprocess', 'Approved']);

export function createInterviewAssessmentService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  countsCache,
  // Reference lookups shared by every user (nationalities).
  lookupCache = null,
  // Workflow Manager V2 runtime (isLive, submit, sendQueued, timeline); composed in api.routes.
  workflowRuntime = null,
}) {
  const read = (work) => withConnection(POOLS.LOW, work);

  /** §9: the requisition must exist as an approved requisition (checked before any write). */
  async function assertApprovedRequisition(requisitionNo) {
    const exists = await read((c) => repository.approvedRequisitionExists(c, requisitionNo));
    if (!exists) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        { field: 'requisitionNo', message: 'requisitionNo must be an approved requisition' },
      ]);
    }
  }

  /**
   * Normalizes one full payload into the bind rows of the four tables. `meta` carries the uuid on
   * insert; the identity HEADER_ID is only known after the header insert (see create). Header
   * section binds for the update statements are the same values minus the insert-only and
   * mirrored columns (README §5.1/§5.4).
   */
  function prepareSections(body, actorUserId, meta = {}) {
    const personal = body.personalSpec ?? {};
    const competency = body.jobCompetency ?? {};
    const evaluation = body.evaluation;
    const personalSpecTotal = sumRatings(
      [
        personal.rate1,
        personal.rate2,
        personal.rate3,
        personal.rate4,
        personal.rate5,
        personal.rate6,
        personal.rate7,
        personal.rate8,
      ].map(text),
    );
    const jobCompetencyTotal = sumRatings(
      [
        competency.cRating1,
        competency.cRating2,
        competency.cRating3,
        competency.cRating4,
        competency.cRating5,
        competency.cRating6,
      ].map(text),
    );
    const personalSpecResult = text(personal.remarks);
    const jobCompetencyResult = text(competency.cRemarks);

    const common = {
      candidateName: body.candidateName,
      candidateEmail: body.candidateEmail || null,
      candidateSource: body.candidateSource || null,
      positionName: body.positionName,
      nationality: text(body.nationality),
      maritalStatus: text(body.materialStatus),
      age: num(body.age),
      interviewDate: body.interviewDate ? toLegacyDate(body.interviewDate) : null,
      interviewTime: text(body.interviewTime),
      interviewType: text(body.interviewType),
      secondaryEducation: text(body.secondaryEducation),
      secondaryEducationChk: text(body.secondaryEducationChk),
      lastPositionHeld: text(body.lastPositionHeld),
      companyName: text(body.companyName),
      relevantYearsExperience: num(body.relevantYearsExperience),
      requisitionNo: body.requisitionNo,
      location: text(body.location),
      currentEmployer: text(body.currentEmployer),
      joining: body.joining ? toLegacyDate(body.joining) : null,
      major: text(body.major),
      division: canonicalInterviewDivision(text(body.division)),
      curSalBasic: body.curSalBasic ?? null,
      expSalBasic: body.expSalBasic ?? null,
      curSalTotal: body.curSalTotal ?? null,
      expSalTotal: body.expSalTotal ?? null,
    };

    const personalSpec = {
      rate1: text(personal.rate1),
      remark1: text(personal.remark1),
      rate2: text(personal.rate2),
      remark2: text(personal.remark2),
      rate3: text(personal.rate3),
      remark3: text(personal.remark3),
      rate4: text(personal.rate4),
      remark4: text(personal.remark4),
      rate5: text(personal.rate5),
      remark5: text(personal.remark5),
      rate6: text(personal.rate6),
      remark6: text(personal.remark6),
      rate7: text(personal.rate7),
      remark7: text(personal.remark7),
      rate8: text(personal.rate8),
      remark8: text(personal.remark8),
    };

    const jobCompetency = {
      cRating1: text(competency.cRating1),
      cRemark1: text(competency.cRemark1),
      cRating2: text(competency.cRating2),
      cRemark2: text(competency.cRemark2),
      cRating3: text(competency.cRating3),
      cRemark3: text(competency.cRemark3),
      cRating4: text(competency.cRating4),
      cRemark4: text(competency.cRemark4),
      cRating5: text(competency.cRating5),
      cRemark5: text(competency.cRemark5),
      cRating6: text(competency.cRating6),
      cRemark6: text(competency.cRemark6),
      sumStrength: text(competency.sumStrength),
      sumWeekness: text(competency.sumWeekness),
    };

    const evaluationBinds = {
      evalStatus: evaluation.status,
      evalInterviewedBy: text(evaluation.interviewedBy),
      adminManager: text(evaluation.adminManager),
      managningDirector: text(evaluation.managningDirector),
      hrRep: text(evaluation.hrRep),
      // COMMENT is reserved in Oracle bind names (ORA-01745).
      evalComment: text(evaluation.comment),
      deptRep: text(evaluation.deptRep),
    };

    return {
      headerSection: { ...common },
      personalSpec,
      jobCompetency,
      evaluation: evaluationBinds,
      totals: { personalSpecTotal, personalSpecResult, jobCompetencyTotal, jobCompetencyResult },
      insertHeader: {
        ...common,
        ...meta, // { uuid }
        attribute3: body.attribute3,
        interviewedBy: text(body.interviewedBy),
        interviewedBy2: text(body.interviewedBy2),
        interviewedBy3: text(body.interviewedBy3),
        personalSpecTotal,
        personalSpecResult,
        jobCompetencyTotal,
        jobCompetencyResult,
        status: 'Incomplete',
        createdBy: actorUserId,
      },
      insertPersonalSpec: { ...personalSpec, createdBy: actorUserId },
      insertJobCompetency: { ...jobCompetency, createdBy: actorUserId },
      insertEvaluation: { ...evaluationBinds, createdBy: actorUserId },
      audit: { createdBy: actorUserId, updatedBy: actorUserId },
    };
  }

  /**
   * §7.4 record scope, the same as the listing: HR users reach every assessment, everyone else
   * only the ones they created (CREATED_BY is the employee number, or the user id on legacy rows).
   * Runs on the caller's connection, so a write transaction never waits for a second connection.
   */
  async function inScope(connection, actor, header) {
    const createdBy = String(header.createdBy ?? '');
    if (
      createdBy &&
      [actor.employeeNumber, actor.userId].some((id) => String(id ?? '') === createdBy)
    )
      return true;
    return repository.isHrUser(connection, actor.userId);
  }

  /**
   * The header row locked for this transaction and in the actor's scope. An assessment outside
   * the scope answers exactly like a missing one (404), so ids cannot be probed.
   */
  async function lockInScope(connection, actor, headerId) {
    const existing = await repository.findHeaderStatus(connection, headerId, { forUpdate: true });
    if (!existing || !(await inScope(connection, actor, existing))) throw notFound();
    return existing;
  }

  async function toDetail(actor, headerId) {
    const loaded = await read(async (c) => {
      const scope = await repository.findHeaderStatus(c, headerId);
      if (!scope || !(await inScope(c, actor, scope))) return null;
      const header = await repository.findHeader(c, headerId);
      if (!header) return null;
      return {
        header,
        personalSpec: await repository.findPersonalSpec(c, headerId),
        jobCompetency: await repository.findJobCompetency(c, headerId),
        evaluation: await repository.findEvaluation(c, headerId),
      };
    });
    if (!loaded) throw notFound();
    const { header, personalSpec, jobCompetency, evaluation } = loaded;
    // Totals/results live on the header but belong to the payload sections (README §3.2, §4).
    const {
      personalSpecTotal,
      personalSpecResult,
      jobCompetencyTotal,
      jobCompetencyResult,
      ...rest
    } = header;
    return {
      ...rest,
      division: canonicalInterviewDivision(rest.division),
      personalSpec: personalSpec && {
        ...personalSpec,
        rate9: personalSpecTotal,
        remarks: personalSpecResult,
      },
      jobCompetency: jobCompetency && {
        ...jobCompetency,
        cRating7: jobCompetencyTotal,
        cRemarks: jobCompetencyResult,
      },
      evaluation,
    };
  }

  return {
    async create(actor, body) {
      await assertApprovedRequisition(body.requisitionNo);
      return withTransaction(POOLS.LOW, async (c) => {
        const uuid = randomUUID();
        const sections = prepareSections(body, actor.employeeNumber ?? actor.userId, { uuid });
        const headerId = await repository.insertHeader(c, sections.insertHeader);
        // Legacy INT_NO format, `${payroll}-${id padded to 3}`, from the identity ID (same transaction).
        const intNo = `${body.attribute3}-${String(headerId).padStart(3, '0')}`;
        await repository.setIntNo(c, { headerId, intNo });
        await repository.insertPersonalSpec(c, { ...sections.insertPersonalSpec, headerId });
        await repository.insertJobCompetency(c, { ...sections.insertJobCompetency, headerId });
        await repository.insertEvaluation(c, { ...sections.insertEvaluation, headerId });
        return { headerId, intNo, uuid };
      });
    },

    /** The list total of each filter set for the dashboard, in the list's §7.4 scope, one statement. */
    async counts(actor, { queries, fresh }) {
      return cachedCounts(
        countsCache,
        { module: 'interviews', userId: actor.userId, queries, fresh },
        (missing) =>
          read(async (c) => {
            const isHr = await repository.isHrUser(c, actor.userId);
            return repository.countAssessments(c, {
              queries: missing,
              createdBy: isHr ? null : (actor.employeeNumber ?? actor.userId),
              legacyCreatedBy: isHr ? null : actor.userId,
            });
          }),
      );
    },

    async list(actor, { page, pageSize, sortBy, sortDir, search, createdBy, ...rest }) {
      const { total, items } = await read(async (c) => {
        const isHr = await repository.isHrUser(c, actor.userId);
        // §7.4: HR users see everything (and may filter by createdBy); non-HR users only their own
        // rows — the scope wins over whatever the caller passed.
        const scope = isHr ? (createdBy ?? null) : (actor.employeeNumber ?? actor.userId);
        return repository.listAssessments(c, {
          limit: pageSize,
          offset: (page - 1) * pageSize,
          filters: { search: searchPattern(search), ...rest },
          createdBy: scope,
          legacyCreatedBy: isHr ? null : actor.userId,
          sortBy,
          sortDir,
        });
      });
      return {
        total,
        items: items.map((item) => ({
          ...item,
          division: canonicalInterviewDivision(item.division),
          statusLabel: STATUS_LABELS[item.headerStatus] ?? 'Draft',
          evaluationStatus: item.headerStatus === 'Approved' ? item.evaluationStatus : null,
          personalSpecTotal: item.personalSpecTotal ?? null,
          jobCompetencyTotal: item.jobCompetencyTotal ?? null,
          strengths: item.strengths ?? '',
          weakness: item.weakness ?? '',
        })),
      };
    },

    get: (actor, headerId) => toDetail(actor, headerId),

    async update(actor, headerId, body) {
      await assertApprovedRequisition(body.requisitionNo);
      return withTransaction(POOLS.LOW, async (c) => {
        const existing = await lockInScope(c, actor, headerId);
        if (LOCKED_FOR_UPDATE.includes(existing.status)) {
          throw new AppError(
            409,
            'CANNOT_UPDATE_STATUS',
            'Interview assessment is InProcess/Approved — cannot update data',
          );
        }
        const sections = prepareSections(body, actor.employeeNumber ?? actor.userId);
        const changed = await repository.updateHeaderSection(c, {
          ...sections.headerSection,
          headerId,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        if (!changed) throw notFound();
        await repository.mergePersonalSpec(c, {
          ...sections.personalSpec,
          headerId,
          createdBy: actor.employeeNumber ?? actor.userId,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        await repository.updateHeaderPersonalTotals(c, {
          headerId,
          personalSpecTotal: sections.totals.personalSpecTotal,
          personalSpecResult: sections.totals.personalSpecResult,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        await repository.mergeJobCompetency(c, {
          ...sections.jobCompetency,
          headerId,
          createdBy: actor.employeeNumber ?? actor.userId,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        await repository.updateHeaderCompetencyTotals(c, {
          headerId,
          jobCompetencyTotal: sections.totals.jobCompetencyTotal,
          jobCompetencyResult: sections.totals.jobCompetencyResult,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        await repository.mergeEvaluation(c, {
          ...sections.evaluation,
          headerId,
          createdBy: actor.employeeNumber ?? actor.userId,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        await repository.updateHeaderMirror(c, {
          headerId,
          evalInterviewedBy: sections.evaluation.evalInterviewedBy,
          interviewedBy2: text(body.interviewedBy2),
          interviewedBy3: text(body.interviewedBy3),
          attribute3: body.attribute3,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        return { headerId };
      });
    },

    async remove(actor, headerId) {
      return withTransaction(POOLS.LOW, async (c) => {
        const existing = await lockInScope(c, actor, headerId);
        // Deleting an assessment in approval would orphan its running approval.
        if (existing.status === 'Inprocess') {
          throw new AppError(
            409,
            'CANNOT_DELETE_STATUS',
            'An interview assessment in approval cannot be deleted',
          );
        }
        // Downstream guard (README §6): the Employment Offer form consumes Approved+Passed rows.
        if (existing.status === 'Approved') {
          const evaluationStatus = await repository.findEvaluationStatus(c, headerId);
          if (evaluationStatus === 'Passed') {
            throw new AppError(
              409,
              'CANNOT_DELETE_APPROVED',
              'Cannot delete an approved interview assessment',
            );
          }
        }
        const deleted = await repository.deleteAssessment(c, headerId);
        if (!deleted) throw notFound();
        return { headerId, deleted: true };
      });
    },

    /**
     * Hands an Incomplete assessment to its approval workflow, or resubmits a Rejected one,
     * through Workflow Manager V2 (form INTERVIEW_ASSESSMENTS, generic connection: V2 sets
     * STATUS). Refused while the form is not live. E-mails go out after the commit.
     */
    async submit(actor, headerId) {
      if (!workflowRuntime) throw notLive();
      const result = await withTransaction(POOLS.LOW, async (c) => {
        const existing = await lockInScope(c, actor, headerId);
        const status = existing.status ?? 'Incomplete';
        if (!SUBMITTABLE.includes(status)) {
          throw new AppError(
            409,
            'CANNOT_SUBMIT_STATUS',
            status === 'Approved'
              ? 'This interview assessment is already approved'
              : 'This interview assessment is already in approval',
          );
        }
        if (!(await workflowRuntime.isLive(c, INTERVIEW_FORM_CODE))) throw notLive();
        const eventCode = status === 'Rejected' ? 'RESUBMIT' : 'SUBMIT';
        const submitted = await workflowRuntime.submit(c, {
          formCode: INTERVIEW_FORM_CODE,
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

    payrollUnits: () => PAYROLL_UNITS.map((unit) => ({ ...unit })),
    candidateSources: () => CANDIDATE_SOURCES.map((source) => ({ ...source })),
    nationalities: async () => [
      ...(await cachedLookup(lookupCache, 'interview:nationalities', () =>
        read((c) => repository.listNationalities(c)),
      )),
    ],
    requisitions: () => read((c) => repository.listApprovedRequisitions(c)),
    // The whole current-employee name list (legacy datalist), the same for every caller.
    employees: async () => [
      ...(await cachedLookup(lookupCache, 'interview:employees', () =>
        read((c) => repository.listEmployeeNames(c)),
      )),
    ],
  };
}
