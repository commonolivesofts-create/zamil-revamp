import { randomUUID } from 'node:crypto';

import {
  POOLS,
  withConnection as defaultRead,
  withTransaction as defaultWrite,
} from '../../../../database/oracle.js';

import { AppError } from '../../../../shared/errors/AppError.js';

import * as repositoryDefault from './surveyReport.repository.js';

import { QUESTIONS, SECTIONS, DEMOGRAPHICS, ANSWERS } from './surveyReport.validation.js';

import {
  CURRENT_VERSION,
  QUESTIONNAIRES,
  versionOfCodes,
  versionOfYear,
} from './surveyReport.questions.js';

const BUCKETS = ['Strongly Agree', 'Agree', 'Disagree', 'Strongly Disagree'];

const SCORE_FIELDS = ['stronglyAgree', 'agree', 'disagree', 'stronglyDisagree'];

const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

// Answer marks: Strongly Agree 5, Agree 4, Disagree 2, Strongly Disagree 1.
// A reverse-scored statement (legacy slots 19 and 20) uses them backwards.
const ANSWER_MARKS = [5, 4, 2, 1];
const REVERSE_MARKS = [1, 2, 4, 5];

const SPECIFIC_YEAR = /^\d{4}$/;

// A report covers one questionnaire. A specific year decides it (2026 on: the
// 2026 questionnaire; earlier: the legacy one); "All years" uses `version`
// (default: the current questionnaire).
function questionnaireFor({ year, version } = {}) {
  if (year !== undefined && year !== null && SPECIFIC_YEAR.test(String(year))) {
    return QUESTIONNAIRES[versionOfYear(year)];
  }

  return QUESTIONNAIRES[version ?? CURRENT_VERSION];
}

function questionIn(questionnaire, key) {
  const question = questionnaire.byKey.get(key);

  if (!question) {
    throw new AppError(
      400,
      'SURVEY_QUESTION_NOT_IN_QUESTIONNAIRE',
      `This question is not part of the ${questionnaire.label}`,
    );
  }

  return question;
}

// The report filters without the questionnaire selector.
const withoutVersion = ({ version: _version, ...filters }) => filters;

// The overall score of a weighted questionnaire: the section scores weighted by
// the sections' weights. A section without answers is left out and the
// remaining weights are rescaled, so a partial selection still scores 0-5.
function weightedOverall(sections) {
  let weightTotal = 0;
  let score = 0;

  for (const { weight, summary } of sections) {
    if (summary.weightedScore === null || !weight) continue;

    weightTotal += weight;
    score += weight * summary.weightedScore;
  }

  if (!weightTotal) return { weightedScore: null, weightedPercent: null };

  const overall = score / weightTotal;

  return { weightedScore: round(overall), weightedPercent: round((overall / 5) * 100) };
}

function mapHeader(row) {
  return {
    headerId: Number(row.HEADER_ID),
    ageBand: row.AGE_BAND,
    jobLevel: row.JOB_LEVEL,
    department: row.DEPARTMENT,
    experience: row.EXPERIENCE,
    submittedAt: row.SUBMITTED_AT,
    year: Number(row.YEAR),
  };
}

function summarize(rows, reverseSlots = []) {
  const counts = Object.fromEntries(BUCKETS.map((bucket) => [bucket, 0]));

  let total = 0;
  let weighted = 0;

  for (const row of rows) {
    const bucketIndex = BUCKETS.indexOf(row.BUCKET);

    if (bucketIndex < 0) {
      continue;
    }

    const count = Number(row.CNT);

    counts[row.BUCKET] += count;
    total += count;

    const marks = reverseSlots.includes(Number(row.LINE_ID)) ? REVERSE_MARKS : ANSWER_MARKS;

    weighted += count * marks[bucketIndex];
  }

  const result = {};

  for (let index = 0; index < BUCKETS.length; index++) {
    const bucket = BUCKETS[index];
    const field = SCORE_FIELDS[index];

    result[field] = total ? round((counts[bucket] / total) * 100) : 0;

    result[`${field}Count`] = counts[bucket];
  }

  result.totalCount = total;
  result.responses = total;

  result.weightedScore = total ? round(weighted / total) : null;

  result.weightedPercent = total ? round((weighted / total / 5) * 100) : null;

  return result;
}

function buildChart(rows, reverseSlots = []) {
  const groups = Object.groupBy(rows, (row) => String(row.G));

  const categories = Object.keys(groups);

  return {
    categories,

    series: BUCKETS.map((bucket, index) => ({
      name: bucket,

      data: categories.map((category) => {
        const summary = summarize(groups[category], reverseSlots);

        return summary.totalCount ? summary[SCORE_FIELDS[index]] : 0;
      }),
    })),
  };
}

export function createSurveyReportService({
  repository = repositoryDefault,
  withConnection = defaultRead,
  withTransaction = defaultWrite,
} = {}) {
  // Survey reporting reads (listings, charts, statistics) use the HIGH reporting pool; the
  // anonymous submission stays a LOW transaction.
  const read = (callback) => withConnection(POOLS.HIGH, callback);

  const transaction = (callback) => withTransaction(POOLS.LOW, callback);

  // The survey form always uses the current questionnaire; its texts are fixed
  // in code (surveyReport.questions.js).
  async function meta() {
    return {
      demographics: DEMOGRAPHICS,

      sections: SECTIONS.map(([key, , code, en, ar]) => ({
        key,
        code,
        title: { en, ar },
      })),

      questions: QUESTIONS,

      answers: ANSWERS,
    };
  }

  // The statements of the questionnaire of the requested year/version.
  async function questions(scope = {}) {
    const questionnaire = questionnaireFor(scope);

    return questionnaire.questions.map((question) => ({
      question_key: question.key,

      section_en: question.title.en,
      section_ar: question.title.ar,

      question_en: question.text.en,
      question_ar: question.text.ar,
    }));
  }

  async function create(body, ip) {
    return transaction(async (connection) => {
      const headerId = await repository.createHeader(connection, {
        uuid: randomUUID(),

        ...body.demographics,

        ip: ip ?? null,
      });

      const linePayloads = QUESTIONS.map((question) => ({
        headerId,

        slot: question.slot,

        section: question.title[body.language],

        question: question.text[body.language],

        answer: body.answers[question.key],

        remark: body.remarks?.[question.key] || null,

        code: question.code,
      }));

      if (typeof repository.createLines === 'function') {
        await repository.createLines(connection, linePayloads);
      } else {
        for (const payload of linePayloads) {
          await repository.createLine(connection, payload);
        }
      }

      return {
        headerId: Number(headerId),
        lineCount: QUESTIONS.length,
      };
    });
  }

  async function list(filters) {
    const result = await read((connection) => repository.list(connection, filters));

    return {
      items: result.rows.map((row) => ({
        ...mapHeader(row),
        lineCount: Number(row.LINE_COUNT),
      })),

      total: result.total,
      page: filters.page,
      pageSize: filters.pageSize,
    };
  }

  async function get(headerId) {
    const { header, lines } = await read(async (connection) => {
      const foundHeader = await repository.header(connection, headerId);

      if (!foundHeader) {
        return { header: null, lines: [] };
      }

      const foundLines = await repository.lines(connection, headerId);
      return { header: foundHeader, lines: foundLines };
    });

    if (!header) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Survey response not found');
    }

    // A stored response belongs to the questionnaire its lines' codes name.
    const questionnaire = QUESTIONNAIRES[versionOfCodes(lines.map((line) => line.CATEGORY_CODE))];

    const answersBySection = new Map(questionnaire.sections.map((section) => [section.key, []]));

    for (const line of lines) {
      const slot = Number(line.LINE_ID);
      const question = questionnaire.bySlot.get(slot);

      if (!question) continue;

      answersBySection.get(question.section)?.push({
        questionKey: question.key,
        slot,
        text: question.text,
        answer: line.ANSWER,
        remark: line.REMARK,
      });
    }

    const sections = questionnaire.sections.map((section) => ({
      key: section.key,
      code: section.code,
      title: section.title,
      answers: answersBySection.get(section.key) ?? [],
    }));

    return {
      ...mapHeader(header),
      version: questionnaire.id,
      sections,
    };
  }

  async function remove(headerId) {
    return transaction(async (connection) => {
      const counts = await repository.remove(connection, headerId);

      if (!counts.headers) {
        throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Survey response not found');
      }

      return counts;
    });
  }

  function cleanLovs(data) {
    return {
      ...data,

      ages: data.ages.filter((value) => DEMOGRAPHICS.age.includes(value)),

      jobs: data.jobs.filter((value) => DEMOGRAPHICS.jobLevel.includes(value)),

      departments: data.departments.filter((value) => DEMOGRAPHICS.department.includes(value)),

      experiences: data.experiences.filter((value) => DEMOGRAPHICS.experience.includes(value)),
    };
  }

  // The demographic lists of the questionnaire of the requested year/version,
  // and every survey year with the questionnaire it uses.
  async function filters(scope = {}) {
    const questionnaire = questionnaireFor(scope);

    const { lists, all } = await read(async (connection) => ({
      lists: await repository.filterLovs(connection, { codes: [...questionnaire.codes] }),
      all: await repository.filterLovs(connection),
    }));

    return {
      ...cleanLovs(lists),

      years: all.years,

      version: questionnaire.id,

      versions: Object.values(QUESTIONNAIRES).map((item) => ({
        id: item.id,
        label: item.label,
        fromYear: item.fromYear,
        toYear: item.toYear,
      })),

      yearVersions: Object.fromEntries(all.years.map((value) => [value, versionOfYear(value)])),
    };
  }

  async function questionFilters({ question_key, ...scope }) {
    const questionnaire = questionnaireFor(scope);
    const question = questionIn(questionnaire, question_key);

    const data = await read((connection) =>
      repository.filterLovs(connection, { slot: question.slot, codes: [...questionnaire.codes] }),
    );

    return cleanLovs(data);
  }

  async function distribution({ question_key, ...body }) {
    const questionnaire = questionnaireFor(body);
    const question = questionIn(questionnaire, question_key);
    const filters = withoutVersion(body);
    const codes = [...questionnaire.codes];
    const reverse = questionnaire.reverseSlots;

    const chartDefinitions = [
      ['age', 'age', 'Age Level'],
      ['job', 'job_level', 'Job Level'],
      ['department', 'department', 'Departments Level'],
      ['experience', 'experience', 'Experience Level'],
    ];

    // Legacy get_graph_report_data(): a dimension set to "All" (__ALL__) is chosen and charts every group.
    const isSelected = (field) => Boolean(filters[field]);

    // One connection for the summary and every chart (was one checkout per query).
    const { rows, chartRows } = await read(async (connection) => {
      const summary = await repository.counts(connection, {
        slots: [question.slot],
        codes,
        filters,
      });

      const groups = {};

      if (summary.length) {
        for (const [name, field] of chartDefinitions) {
          if (isSelected(field)) {
            groups[name] = await repository.counts(connection, {
              slots: [question.slot],
              codes,
              filters,
              group: name,
            });
          }
        }
      }

      return { rows: summary, chartRows: groups };
    });

    const score = summarize(rows, reverse);
    const hasData = score.totalCount > 0;

    const charts = {};

    for (const [name, field, title] of chartDefinitions) {
      charts[name] = {
        selected: isSelected(field),
        title,

        data:
          chartRows[name] && hasData
            ? buildChart(chartRows[name], reverse)
            : { categories: [], series: [] },
      };
    }

    return {
      has_data: hasData,

      version: questionnaire.id,

      question: {
        key: question.key,
        en: question.text.en,
        ar: question.text.ar,
      },

      scoreSummary: {
        ...score,

        scoringDirection: reverse.includes(question.slot) ? 'reverse' : 'standard',
      },

      charts,

      ...(!hasData
        ? {
            message: 'No survey response found for the selected filter combination.',
          }
        : {}),
    };
  }

  async function categoryScore({ category_key, ...body }) {
    const questionnaire = questionnaireFor(body);
    const section = questionnaire.sections.find((item) => item.key === category_key);

    if (!section) {
      throw new AppError(
        400,
        'SURVEY_CATEGORY_NOT_IN_QUESTIONNAIRE',
        `This category is not part of the ${questionnaire.label}`,
      );
    }

    const slots = questionnaire.questions
      .filter((question) => question.section === category_key)
      .map((question) => question.slot);

    const rows = await read((connection) =>
      repository.counts(connection, {
        slots,
        codes: [...questionnaire.codes],
        filters: withoutVersion(body),
      }),
    );

    const score = summarize(rows, questionnaire.reverseSlots);

    return {
      has_data: score.totalCount > 0,

      version: questionnaire.id,

      categoryKey: category_key,

      section: section.title,

      questionCount: slots.length,

      scoreSummary: score,
    };
  }

  // Compares one statement across years of the same questionnaire.
  async function yearwise({ question_key, years }) {
    const versions = new Set(years.map((value) => versionOfYear(value)));

    if (versions.size > 1) {
      throw new AppError(
        400,
        'SURVEY_YEARS_MIXED_QUESTIONNAIRES',
        'The selected years use different questionnaires; compare years of one questionnaire',
      );
    }

    const questionnaire = QUESTIONNAIRES[[...versions][0]];
    const question = questionIn(questionnaire, question_key);

    const rows = await read((connection) =>
      repository.counts(connection, {
        slots: [question.slot],
        codes: [...questionnaire.codes],
        years,
        group: 'year',
      }),
    );

    return {
      has_data: rows.length > 0,

      version: questionnaire.id,

      question: {
        key: question.key,
        en: question.text.en,
        ar: question.text.ar,
      },

      chart: buildChart(rows, questionnaire.reverseSlots),
    };
  }

  async function categoryDepartment(query) {
    const questionnaire = questionnaireFor(query);
    const filters = withoutVersion(query);
    const reverse = questionnaire.reverseSlots;

    const rows = await read((connection) =>
      repository.counts(connection, {
        slots: questionnaire.questions.map((question) => question.slot),

        codes: [...questionnaire.codes],

        filters,

        group: 'department',
      }),
    );

    const rowsBySection = new Map(questionnaire.sections.map((section) => [section.key, []]));

    for (const row of rows) {
      const question = questionnaire.bySlot.get(Number(row.LINE_ID));

      if (question) {
        rowsBySection.get(question.section)?.push(row);
      }
    }

    const categories = questionnaire.sections.map((section) => {
      const categoryRows = rowsBySection.get(section.key) ?? [];

      const departments = Object.groupBy(categoryRows, (row) => String(row.G));

      return {
        categoryKey: section.key,

        section: section.title,

        questionCount: section.questionCount,

        weight: section.weight,

        departments: Object.entries(departments).map(([department, records]) => ({
          department,
          ...summarize(records, reverse),
        })),

        total: {
          department: 'All Departments / Total',
          ...summarize(categoryRows, reverse),
        },
      };
    });

    const selectedYear =
      filters.year && filters.year !== '__ALL__' ? String(filters.year) : 'All Years';

    return {
      has_data: rows.length > 0,

      version: questionnaire.id,

      selectedYear,

      categories,

      overallSummary: {
        department: 'All Categories / Total',

        ...summarize(rows, reverse),

        // The 2026 questionnaire weights its sections (owner document); the
        // legacy one is the plain average. Counts and shares stay plain totals.
        ...(questionnaire.weighted
          ? weightedOverall(
              categories.map((category) => ({
                weight: category.weight,
                summary: category.total,
              })),
            )
          : {}),

        scoring: questionnaire.weighted ? 'section-weighted' : 'plain',

        categoryCount: questionnaire.sections.length,

        selectedYear,
      },
    };
  }

  return {
    meta,
    questions,
    create,
    list,
    get,
    remove,
    filters,
    questionFilters,
    distribution,
    categoryScore,
    yearwise,
    categoryDepartment,
  };
}
