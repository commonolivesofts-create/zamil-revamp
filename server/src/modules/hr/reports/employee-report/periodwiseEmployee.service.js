import { POOLS, withConnection as defaultWithConnection } from '../../../../database/oracle.js';
import { cachedLookup } from '../../../../shared/cache/cachedLookup.js';
import { utcTodayIso } from '../../../../shared/utils/date.js';
import * as defaultRepository from './periodwiseEmployee.repository.js';
import { AGE_BANDS } from './periodwiseEmployee.validation.js';

// Report rules (formerly computed in the browser, client report/periodwiseModel.js).
export const RETIREMENT_AGE = 60;
export const MINIMUM_AGE = 16;
export const SAUDI = 'Saudi';
export const FLOW_YEARS = 6;
export const FLAGS = Object.freeze({ BIRTH_DATE: 'BIRTH_DATE', NATIONAL_ID: 'NATIONAL_ID' });

const MS_PER_YEAR = 365.25 * 864e5;
const oneDecimal = (value) => Math.round(value * 10) / 10;

function parseYmd(iso) {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  return { year, month, day };
}

/** Completed years on `on` (both YYYY-MM-DD); null without a birth date. */
export function ageOn(birthDate, on) {
  if (!birthDate) return null;
  const birth = parseYmd(birthDate);
  const day = parseYmd(on);
  let age = day.year - birth.year;
  if (day.month < birth.month || (day.month === birth.month && day.day < birth.day)) {
    age -= 1;
  }
  return age;
}

/** Years between two dates (365.25-day years), 2 decimals; 0 when reversed. */
export function yearsBetween(from, to) {
  if (!from || !to || to < from) return 0;
  const start = parseYmd(from);
  const end = parseYmd(to);
  const startMs = Date.UTC(start.year, start.month - 1, start.day);
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  return Math.round(((endMs - startMs) / MS_PER_YEAR) * 100) / 100;
}

/** Age (today), service (start to the earlier of end and dateTo), active, 60+ and flags. */
export function deriveRow(row, { dateTo }, today) {
  const age = ageOn(row.birthDate, today);
  const flags = [];
  if (age !== null && age < MINIMUM_AGE) flags.push(FLAGS.BIRTH_DATE);
  if (!row.hasNationalId) flags.push(FLAGS.NATIONAL_ID);
  return {
    employeeNumber: String(row.employeeNumber),
    name: row.name ?? '',
    birthDate: row.birthDate ?? null,
    age,
    nationality: row.nationality ?? '',
    jobTitle: row.jobTitle ?? '',
    position: row.position ?? '',
    departmentCode: row.departmentCode ?? null,
    departmentName: row.departmentName ?? '',
    nationalId:
      row.nationalId === null || row.nationalId === undefined ? null : String(row.nationalId),
    hasNationalId: Boolean(row.hasNationalId),
    startDate: row.startDate,
    endDate: row.endDate ?? null,
    years: yearsBetween(row.startDate, row.endDate && row.endDate < dateTo ? row.endDate : dateTo),
    leavingReason: row.leavingReason ?? '',
    active: !row.endDate || row.endDate > dateTo,
    senior: age !== null && age >= RETIREMENT_AGE,
    flags,
  };
}

const sortCountEntries = (counts) =>
  [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || String(a[0] ?? '').localeCompare(String(b[0] ?? '')),
  );

/**
 * KPIs and chart data for every row in scope. Turnover = leavers ÷ the average of the period
 * headcount and the active headcount. Nationality and age bands count active employees only.
 */
export function summarise(items, { dateFrom, dateTo }, today) {
  let activeCount = 0;
  let joinersCount = 0;
  let leaversCount = 0;
  let saudiCount = 0;
  let validAgeSum = 0;
  let validAgeCount = 0;
  let seniorCount = 0;
  let activeServiceSum = 0;
  let flaggedCount = 0;

  const departmentCounts = new Map();
  const departmentNames = new Map();
  const nationalityCounts = new Map();
  const ageBandCounts = new Array(AGE_BANDS.length).fill(0);

  const currentYear = Number(today.slice(0, 4));
  const firstFlowYear = currentYear - FLOW_YEARS + 1;
  const yearlyFlow = Array.from({ length: FLOW_YEARS }, (_, index) => ({
    year: String(firstFlowYear + index),
    joiners: 0,
    leavers: 0,
  }));

  for (const item of items) {
    departmentNames.set(item.departmentCode, item.departmentName);
    departmentCounts.set(item.departmentCode, (departmentCounts.get(item.departmentCode) ?? 0) + 1);

    if (item.startDate >= dateFrom && item.startDate <= dateTo) {
      joinersCount += 1;
    }

    if (item.endDate && item.endDate >= dateFrom && item.endDate <= dateTo) {
      leaversCount += 1;
    }

    if (item.flags.length) {
      flaggedCount += 1;
    }

    if (item.active) {
      activeCount += 1;
      activeServiceSum += item.years || 0;
      nationalityCounts.set(item.nationality, (nationalityCounts.get(item.nationality) ?? 0) + 1);

      if (item.nationality === SAUDI) {
        saudiCount += 1;
      }

      if (item.senior) {
        seniorCount += 1;
      }

      if (item.age !== null) {
        if (item.age >= MINIMUM_AGE) {
          validAgeSum += item.age;
          validAgeCount += 1;
        }

        for (let bandIndex = 0; bandIndex < AGE_BANDS.length; bandIndex++) {
          const [, minAge, maxAge] = AGE_BANDS[bandIndex];
          if (item.age >= minAge && item.age <= maxAge) {
            ageBandCounts[bandIndex] += 1;
            break;
          }
        }
      }
    }

    const startOffset = Number(item.startDate.slice(0, 4)) - firstFlowYear;
    if (startOffset >= 0 && startOffset < FLOW_YEARS) {
      yearlyFlow[startOffset].joiners += 1;
    }

    if (item.endDate) {
      const endOffset = Number(item.endDate.slice(0, 4)) - firstFlowYear;
      if (endOffset >= 0 && endOffset < FLOW_YEARS) {
        yearlyFlow[endOffset].leavers += 1;
      }
    }
  }

  const averageHeadcount = (items.length + activeCount) / 2 || 1;

  return {
    total: items.length,
    active: activeCount,
    joiners: joinersCount,
    leavers: leaversCount,
    turnover: oneDecimal((leaversCount / averageHeadcount) * 100),
    saudization: activeCount ? oneDecimal((saudiCount / activeCount) * 100) : 0,
    averageAge: oneDecimal(validAgeCount ? validAgeSum / validAgeCount : 0),
    senior: seniorCount,
    averageService: oneDecimal(activeCount ? activeServiceSum / activeCount : 0),
    flagged: flaggedCount,
    byDepartment: sortCountEntries(departmentCounts).map(([code, count]) => ({
      code,
      name: departmentNames.get(code) ?? '',
      count,
    })),
    byNationality: sortCountEntries(nationalityCounts).map(([name, count]) => ({
      name,
      count,
    })),
    ageBands: AGE_BANDS.map((band, bandIndex) => ({
      band: band[0],
      count: ageBandCounts[bandIndex],
    })),
    yearlyFlow,
  };
}

const inBand = (age, [, min, max]) => age !== null && age >= min && age <= max;

/** Table refinements: search, a chart's nationality or age band, and "needs checking". */
export function refine(items, { search, nationality, ageBand, flagged }) {
  const term = (search ?? '').trim().toLowerCase();
  const band = AGE_BANDS.find(([code]) => code === ageBand);
  return items.filter(
    (item) =>
      (!nationality || item.nationality === nationality) &&
      (!band || inBand(item.age, band)) &&
      (!flagged || item.flags.length > 0) &&
      (!term ||
        `${item.employeeNumber} ${item.name} ${item.jobTitle} ${item.departmentName}`
          .toLowerCase()
          .includes(term)),
  );
}

/** Stable sort; empty values first ascending; numbers (and employee numbers) numerically. */
export function sortItems(items, sortBy, sortDir) {
  const direction = sortDir === 'asc' ? 1 : -1;
  const value = (item) => item[sortBy] ?? '';
  return items
    .map((item, index) => [item, index])
    .sort(([a, i], [b, j]) => {
      const x = value(a);
      const y = value(b);
      const order =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'en', { numeric: true });
      return order * direction || i - j;
    })
    .map(([item]) => item);
}

export function createPeriodwiseEmployeeService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  today = utcTodayIso,
  // Paging, sorting and refining re-use the scope just read (keyed by its filters and the day),
  // instead of re-reading the whole period from the employee master for every page.
  scopeCache = null,
} = {}) {
  // An analytical report over the employee master (and its exports): the HIGH pool, which is
  // reserved for reporting, so it never competes with sign-ins and form saves on LOW.
  const read = (work) => withConnection(POOLS.HIGH, work);
  return {
    /**
     * One page of rows (after refinements, sorted) and the summary of the full scope, which
     * the employee master bounds (one row per employee).
     */
    async report(query) {
      const day = today();
      const filters = {
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        department: query.department,
        status: query.status,
      };
      const scope = await cachedLookup(
        scopeCache,
        `periodwise:${day}:${JSON.stringify(filters)}`,
        () => read((connection) => repository.listScope(connection, filters)),
      );
      const items = scope.map((row) => deriveRow(row, query, day));
      const rows = sortItems(refine(items, query), query.sortBy, query.sortDir);
      const offset = (query.page - 1) * query.pageSize;
      return {
        items: rows.slice(offset, offset + query.pageSize),
        total: rows.length,
        summary: summarise(items, query, day),
      };
    },

    departments() {
      return read((connection) => repository.listDepartments(connection));
    },
  };
}
