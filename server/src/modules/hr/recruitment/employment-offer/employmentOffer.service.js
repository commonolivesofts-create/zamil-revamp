import { createHash, randomUUID } from 'node:crypto';
import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { searchPattern } from '../../../../database/queryHelpers.js';
import { cachedCounts } from '../../../../shared/cache/cachedCounts.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import {
  isValidIsoDate,
  LEGACY_MONTHS,
  riyadhTodayIso,
  toIsoDateOnly,
  toLegacyDate,
} from '../../../../shared/utils/date.js';
import * as defaultRepository from './employmentOffer.repository.js';
import * as defaultVersionsRepository from './employmentOfferVersions.repository.js';
import { BU_VALUES } from './employmentOffer.validation.js';
import { recordRecruitmentChange } from '../../shared/recruitmentAudit.js';
import { createUnconfiguredDelivery } from '../../../notifications/delivery.js';
import { composeOfferEmail } from './employmentOffer.email.js';

/*
 * Employment Offer Form rules (README_employment_offer_form.md). `authorize` has already
 * checked the actor's HR.EMPLOYMENT_OFFERS permission; these rules apply on top:
 *   - A validated save writes Complete. The HR-only acceptance action changes it to Accepted and
 *     records the offer's actual acceptance date and updates the linked requisition when full.
 *   - Legacy insert defaults: empty applicant stores '-', empty reqNo stores 0; the line's
 *     PROBATIONARY_PERIOD(_AR) defaults are applied by the SQL's NVL when absent (§1.2, §3.3).
 *   - Basic salary accepts a comma string ("8,500") and is stored as a number (§1.2, §9).
 *   - Business dates travel as ISO 'YYYY-MM-DD' and are converted to the stored 'DD-Mon-YYYY'
 *     form (§3.1); reads format them back to ISO.
 *   - PK strategy (§1.3): generate UUID in Node, insert WITHOUT PK columns, read HEADER_ID back
 *     by UUID inside the same transaction; the stale legacy fallbacks 144/230 are never used.
 *   - Listing scope (§7.4) is decided from the actor: HR users see every record, non-HR users
 *     only rows they created — enforced server-side, never from the query string.
 *   - Requisition approval is independent of offer acceptance and recruitment fulfillment.
 * Insert, update and delete each run in ONE transaction covering header + line.
 */
export { searchPattern, toLegacyDate };

// Optional strings: absent/empty binds NULL (Oracle treats '' as NULL anyway).
const text = (value) => (value === undefined || value === null || value === '' ? null : value);
// Legacy insert defaults (README §3.3 quirk list): applicant '-', reqNo 0.
const applicant = (value) => (value === undefined || value === null || value === '' ? '-' : value);
const reqNo = (value) => (value === undefined || value === null || value === '' ? 0 : value);

const notFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Employment offer not found');
/** Offer statuses from which HR may start the new hire's orientation training. */
export const ORIENTATION_OFFER_STATUSES = Object.freeze(['Complete', 'Accepted']);
const LEGACY_DATE_PATTERN = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/;

function parseAcceptedDate(value) {
  if (value instanceof Date) return toIsoDateOnly(value);
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  if (isValidIsoDate(raw)) return raw;
  const match = LEGACY_DATE_PATTERN.exec(raw);
  if (!match) return null;
  const monthIndex = LEGACY_MONTHS.findIndex((m) => m.toLowerCase() === match[2].toLowerCase());
  if (monthIndex < 0) return null;
  const yy = Number(match[3]);
  const year = match[3].length === 2 ? String(yy >= 50 ? 1900 + yy : 2000 + yy) : match[3];
  const candidate = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return isValidIsoDate(candidate) ? candidate : null;
}

function approvedHeadcount(requisition) {
  const headcount = Number(requisition.HEADCOUNT);
  return Number.isSafeInteger(headcount) && headcount > 0 ? headcount : 1;
}

export function createEmploymentOfferService({
  repository = defaultRepository,
  versionsRepository = defaultVersionsRepository,
  auditService,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  countsCache,
  // Mail channel (SMTP when configured); the offer letter is e-mailed when it is marked as sent.
  delivery = createUnconfiguredDelivery(),
}) {
  const read = (work) => withConnection(POOLS.LOW, work);

  async function versionSource(connection, actor, headerId, { forUpdate = false } = {}) {
    const isHr = await repository.isHrUser(connection, actor.userId);
    if (forUpdate && !isHr) {
      throw new AppError(403, 'HR_ONLY', 'Only HR users may mark offers as sent');
    }
    const header = await repository.findHeader(connection, headerId, { forUpdate });
    if (
      !header ||
      (!isHr && header.createdBy !== actor.employeeNumber && header.createdBy !== actor.userId)
    ) {
      throw notFound();
    }
    return { header, isHr };
  }

  /** Header binds shared by insert (§3.3) and update (§5.1); audit ids are added by callers. */
  function headerBinds(body) {
    return {
      offerDate: toLegacyDate(body.offerDate),
      employeeName: body.employeeName,
      employeeNameAr: text(body.employeeNameAr),
      position: body.position,
      division: body.division,
      applicant: applicant(body.applicant),
      to: text(body.to),
      toArabic: text(body.toArabic),
      candidateEmail: text(body.candidateEmail),
      intNo: body.intNo,
      reqNo: reqNo(body.reqNo),
    };
  }

  /** Line binds for the §3.3 insert and the §5.2 MERGE (same bind names, README §3.3 SQL). */
  function lineBinds(line) {
    return {
      basicSalary: line.basicSalary ?? null,
      basicSalaryAr: text(line.basicSalaryAr),
      housingAllowance: text(line.housingAllowance),
      housingAllowanceAr: text(line.housingAllowanceAr),
      transportation: text(line.transportation),
      transportationAr: text(line.transportationAr),
      annualVacation: text(line.annualVacation),
      annualVacationAr: text(line.annualVacationAr),
      ticket: text(line.ticket),
      ticketAr: text(line.ticketAr),
      medical: text(line.medical),
      medicalAr: text(line.medicalAr),
      contractPeriod: text(line.contractPeriod),
      contractPeriodAr: text(line.contractPeriodAr),
      approxStartingDate: toLegacyDate(line.approximateStartingDate),
      approxStartingDateAr: text(line.approximateStartingDateAr),
      // Absent/empty → NULL → the SQL's NVL applies the hardcoded §1.2 defaults.
      probationaryPeriod: text(line.probationaryPeriod),
      probationaryPeriodAr: text(line.probationaryPeriodAr),
      comment: text(line.comment),
    };
  }

  return {
    async create(actor, body) {
      return withTransaction(POOLS.LOW, async (c) => {
        const uuid = randomUUID();
        await repository.insertHeader(c, {
          ...headerBinds(body),
          uuid,
          createdBy: actor.employeeNumber ?? actor.userId,
        });
        const headerId = await repository.findHeaderIdByUuid(c, uuid);
        if (!headerId) {
          throw new AppError(500, 'OFFER_INSERT_FAILED', 'Employment offer was not created');
        }
        await repository.insertLine(c, {
          ...lineBinds(body.line),
          headerId,
          createdBy: actor.employeeNumber ?? actor.userId,
        });
        return { headerId, uuid };
      });
    },

    /** The list total of each filter set for the dashboard, in the list's scope, one statement. */
    async counts(actor, { queries, fresh }) {
      return cachedCounts(
        countsCache,
        { module: 'offers', userId: actor.userId, queries, fresh },
        (missing) =>
          read(async (c) => {
            const isHr = await repository.isHrUser(c, actor.userId);
            return repository.countOffers(c, {
              queries: missing,
              createdBy: isHr ? null : (actor.employeeNumber ?? actor.userId),
              legacyCreatedBy: isHr ? null : actor.userId,
            });
          }),
      );
    },

    async list(actor, { page, pageSize, sortBy, sortDir, search, createdBy, ...rest }) {
      return read(async (c) => {
        const isHr = await repository.isHrUser(c, actor.userId);
        // §7.4: HR users see everything (and may filter by createdBy); non-HR users only their own
        // rows — the scope wins over whatever the caller passed.
        const scope = isHr ? (createdBy ?? null) : (actor.employeeNumber ?? actor.userId);
        return repository.listOffers(c, {
          limit: pageSize,
          offset: (page - 1) * pageSize,
          filters: { search: searchPattern(search), ...rest },
          createdBy: scope,
          legacyCreatedBy: isHr ? null : actor.userId,
          sortBy,
          sortDir,
        });
      });
    },

    async get(headerId, actor) {
      return read(async (c) => {
        const header = await repository.findHeader(c, headerId);
        if (!header) throw notFound();
        const line = await repository.findLine(c, headerId);
        // A header saved without a line (partial data) reads back as `line: null` (README §4).
        const canRecordAcceptance = actor ? await repository.isHrUser(c, actor.userId) : false;
        const hasReqNo = Boolean(header.reqNo && String(header.reqNo).trim() !== '0');
        const linked =
          hasReqNo && (canRecordAcceptance || header.status === 'Accepted')
            ? await repository.findRequisitionsForAcceptance(c, header.reqNo)
            : [];
        const requisition = linked.length === 1 ? linked[0] : null;
        const canConsiderAcceptance =
          canRecordAcceptance &&
          header.status !== 'Accepted' &&
          requisition?.APPROVAL_STATUS === 'Approved' &&
          requisition.RECRUITMENT_STATUS === 'Open';
        const headcount = requisition ? approvedHeadcount(requisition) : 1;
        const acceptedCount = canConsiderAcceptance
          ? await repository.countAcceptedOffers(c, header.reqNo)
          : 0;
        return {
          ...header,
          line,
          canRecordAcceptance:
            canConsiderAcceptance &&
            acceptedCount < headcount &&
            !(headcount === 1 && parseAcceptedDate(requisition?.ACCEPTED_DATE)),
          acceptedDate:
            header.status === 'Accepted'
              ? parseAcceptedDate(header.acceptedDate ?? requisition?.ACCEPTED_DATE)
              : null,
        };
      });
    },

    /**
     * New-hire journey for one offer (HR only): whether orientation can start, the current
     * employees that match the candidate, and the linked orientation / probation records.
     * Only an Accepted offer is eligible; a candidate EBS has not created yet has no matches.
     */
    async onboarding(actor, headerId) {
      return read(async (c) => {
        if (!(await repository.isHrUser(c, actor.userId))) {
          throw new AppError(403, 'HR_ONLY', 'Only HR can start a new hire’s onboarding.');
        }
        const header = await repository.findHeader(c, headerId);
        if (!header) throw notFound();
        // Orientation can start from a Complete (saved) or an Accepted offer.
        const accepted = ORIENTATION_OFFER_STATUSES.includes(header.status);
        const orientation = accepted ? await repository.findLinkedOrientation(c, headerId) : null;
        const employeeMatches = accepted
          ? await repository.findEmployeeMatches(c, {
              name: header.employeeName,
              offerDate: header.offerDate,
            })
          : [];
        const empNo =
          orientation?.empNo ?? (employeeMatches.length === 1 ? employeeMatches[0].empNo : null);
        const probation = empNo ? await repository.findLatestProbation(c, empNo) : null;
        let reason = null;
        if (!accepted) reason = 'OFFER_NOT_READY';
        else if (!orientation && employeeMatches.length === 0) reason = 'NOT_AN_EMPLOYEE';
        return {
          offerId: header.headerId,
          candidateName: header.employeeName,
          eligible: accepted && !orientation && employeeMatches.length > 0,
          reason,
          employeeMatches,
          orientation,
          probation,
        };
      });
    },

    async send(actor, headerId, { acceptByDate }) {
      return withTransaction(POOLS.LOW, async (c) => {
        const { header } = await versionSource(c, actor, headerId, { forUpdate: true });
        if (header.status !== 'Complete') {
          throw new AppError(
            409,
            'OFFER_NOT_SENDABLE',
            'Save this offer before marking it as sent',
          );
        }
        if (acceptByDate < header.offerDate) {
          throw new AppError(
            400,
            'INVALID_ACCEPT_BY_DATE',
            'Accept-by date must be on or after the offer date',
          );
        }
        const line = await repository.findLine(c, headerId, { requireSingle: true });
        if (!line) {
          throw new AppError(
            409,
            'OFFER_LINE_REQUIRED',
            'Save the offer with one benefits line before marking it as sent',
          );
        }
        const {
          offerDate,
          employeeName,
          employeeNameAr,
          position,
          division,
          applicant,
          to,
          toArabic,
          intNo,
          reqNo,
        } = header;
        const snapshot = {
          headerId,
          offerDate,
          employeeName,
          employeeNameAr,
          position,
          division,
          applicant,
          to,
          toArabic,
          intNo,
          reqNo,
          // The recipient is part of what was sent: a corrected address sends a new version.
          candidateEmail: header.candidateEmail,
          status: header.status,
          line,
        };
        if (!header.candidateEmail) {
          throw new AppError(
            422,
            'CANDIDATE_EMAIL_REQUIRED',
            'Add the candidate’s e-mail address to the offer before marking it as sent.',
          );
        }
        if (!delivery?.configured) {
          throw new AppError(
            503,
            'EMAIL_NOT_CONFIGURED',
            'E-mail is not configured on this server, so the offer cannot be sent to the candidate.',
          );
        }
        const sourceHash = createHash('sha256').update(JSON.stringify(snapshot)).digest();
        const previous = await versionsRepository.latestVersion(c, headerId);
        if (previous?.sourceHash.equals(sourceHash) && previous.acceptByDate === acceptByDate) {
          // Nothing changed since the last send: no new version and no duplicate e-mail.
          return {
            offerNumber: previous.offerNumber,
            versionNo: previous.versionNo,
            emailedTo: null,
            alreadySent: true,
          };
        }
        const offerNumber =
          previous?.offerNumber ?? `OFF-${header.offerDate.slice(2, 4)}-${headerId}`;
        const versionNo = (previous?.versionNo ?? 0) + 1;
        await versionsRepository.addVersion(c, {
          headerId,
          offerNumber,
          versionNo,
          acceptByDate,
          snapshot,
          sourceHash,
          actorId: actor.employeeNumber ?? actor.userId,
        });
        // E-mail inside the transaction: if the mail server refuses it, the version rolls back
        // and the offer is not recorded as sent.
        let emailedTo;
        try {
          emailedTo = await delivery.deliverWorkflowMessage({
            to: header.candidateEmail,
            ...composeOfferEmail({ header, line, offerNumber, acceptByDate }),
          });
        } catch (error) {
          throw new AppError(
            502,
            'OFFER_EMAIL_FAILED',
            'The offer e-mail could not be sent, so the offer was not marked as sent. Check the address and try again.',
            undefined,
            { cause: error },
          );
        }
        return {
          offerNumber,
          versionNo,
          emailedTo: emailedTo || header.candidateEmail,
          alreadySent: false,
        };
      });
    },

    async versions(actor, headerId) {
      return read(async (c) => {
        const { header, isHr } = await versionSource(c, actor, headerId);
        return {
          canMarkSent: isHr && header.status === 'Complete',
          items: await versionsRepository.listVersions(c, headerId),
        };
      });
    },

    async version(actor, headerId, versionNo) {
      return read(async (c) => {
        await versionSource(c, actor, headerId);
        const version = await versionsRepository.findVersion(c, headerId, versionNo);
        if (!version) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Sent offer version not found');
        return version;
      });
    },

    async accept(actor, headerId, { acceptedDate, reason }) {
      return withTransaction(POOLS.LOW, async (c) => {
        if (!(await repository.isHrUser(c, actor.userId))) {
          throw new AppError(403, 'HR_ONLY', 'Only HR users may record offer acceptance');
        }
        const offer = await repository.findHeader(c, headerId, { forUpdate: true });
        if (!offer) throw notFound();
        const today = riyadhTodayIso();
        if (acceptedDate < offer.offerDate || acceptedDate > today) {
          throw new AppError(
            400,
            'INVALID_ACCEPTANCE_DATE',
            'Acceptance date must be on or after the offer date and cannot be in the future',
          );
        }
        const linked = offer.reqNo
          ? await repository.findRequisitionsForAcceptance(c, offer.reqNo, { forUpdate: true })
          : [];
        if (linked.length !== 1) {
          throw new AppError(
            409,
            'REQUISITION_LINK_REQUIRED',
            'The saved offer must link to exactly one existing requisition',
          );
        }
        const requisition = linked[0];
        const currentAcceptedDate = parseAcceptedDate(
          offer.acceptedDate ?? requisition.ACCEPTED_DATE,
        );
        const result = { headerId, requisitionId: requisition.REQUISITION_ID, acceptedDate };
        if (offer.status === 'Accepted' && currentAcceptedDate === acceptedDate) return result;
        if (requisition.APPROVAL_STATUS !== 'Approved') {
          throw new AppError(
            409,
            'REQUISITION_NOT_APPROVED',
            'Offer acceptance requires an approved requisition',
          );
        }
        if (offer.status === 'Accepted' || requisition.RECRUITMENT_STATUS === 'Accepted') {
          throw new AppError(
            409,
            'ALREADY_ACCEPTED',
            'This offer or requisition is already marked as accepted',
          );
        }
        if (requisition.RECRUITMENT_STATUS !== 'Open') {
          throw new AppError(
            409,
            'REQUISITION_NOT_OPEN',
            'Reopen this requisition before recording offer acceptance',
          );
        }
        // Read the count after acquiring the requisition lock. All acceptances for
        // this requisition serialize here, even if they lock different offer rows.
        const headcount = approvedHeadcount(requisition);
        const acceptedCount = await repository.countAcceptedOffers(c, offer.reqNo);
        if (acceptedCount >= headcount || (headcount === 1 && currentAcceptedDate)) {
          throw new AppError(
            409,
            'HEADCOUNT_FILLED',
            'All approved positions already have an accepted offer',
          );
        }
        const requisitionStatus = acceptedCount + 1 === headcount ? 'Accepted' : 'Open';
        await repository.recordAcceptance(c, {
          ...result,
          requisitionNo: offer.reqNo,
          requisitionStatus,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        await recordRecruitmentChange(auditService, c, {
          actor,
          requisitionId: requisition.REQUISITION_ID,
          oldValue: requisition.RECRUITMENT_STATUS,
          newValue: requisitionStatus,
          reason: reason || null,
          source: 'OFFER_ACCEPTANCE',
          offerId: headerId,
          acceptedDate,
        });
        return result;
      });
    },

    async update(actor, headerId, body) {
      return withTransaction(POOLS.LOW, async (c) => {
        const existing = await repository.findHeader(c, headerId, { forUpdate: true });
        if (!existing) throw notFound();
        if (existing.status === 'Accepted') {
          throw new AppError(409, 'OFFER_ACCEPTED', 'Accepted offers cannot be edited');
        }
        const changed = await repository.updateHeader(c, {
          ...headerBinds(body),
          headerId,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        if (!changed) throw notFound();
        // MERGE (README §5.2): creates the line when the header was saved without one.
        await repository.mergeLine(c, {
          ...lineBinds(body.line),
          headerId,
          createdBy: actor.employeeNumber ?? actor.userId,
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        return { headerId };
      });
    },

    async remove(actor, headerId) {
      return withTransaction(POOLS.LOW, async (c) => {
        const existing = await repository.findHeader(c, headerId, { forUpdate: true });
        if (!existing) throw notFound();
        if (existing.status === 'Accepted') {
          throw new AppError(409, 'OFFER_ACCEPTED', 'Accepted offers cannot be deleted');
        }
        const deleted = await repository.deleteOffer(c, headerId);
        if (!deleted) throw notFound();
        return { headerId, deleted: true };
      });
    },

    compensationSummary: (actor, requisitionNo) =>
      read(async (c) => {
        const approved = (await repository.isHrUser(c, actor.userId))
          ? await repository.findApprovedCompensation(c, requisitionNo)
          : null;
        if (!approved) return { salaryBand: null, headcountAcceptance: null };
        const { SALARY_MIN: min, SALARY_MAX: max } = approved.requisition;
        const salaryBand =
          Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max >= min
            ? { min, max }
            : null;
        const headcountAcceptance = approved.hasHeadcount
          ? {
              accepted: await repository.countAcceptedOffers(c, requisitionNo),
              approved: approvedHeadcount(approved.requisition),
            }
          : null;
        return { salaryBand, headcountAcceptance };
      }),

    candidates: ({ excludeOffered } = {}) =>
      read((c) => repository.listCandidates(c, { excludeOffered: excludeOffered === true })),

    titles: () => read((c) => repository.listTitles(c)),

    allowances: (type) => read((c) => repository.listAllowances(c, type)),

    /** Raw BU ids only — the legacy labels are contradictory (README §8.9). */
    businessUnits: () => ({ businessUnits: [...BU_VALUES] }),

    numberToArabic: (number) =>
      read(async (c) => {
        try {
          return { output: await repository.numberToArabic(c, number) };
        } catch {
          return { output: null };
        }
      }),

    hijriDate: (date) => read(async (c) => ({ hijri: await repository.hijriDate(c, date) })),
  };
}
