import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ORACLE_ID_COLUMN,
  escapeLike,
  executeRows,
  searchPattern,
} from '../src/database/queryHelpers.js';
import { escapeHtml } from '../src/shared/utils/html.js';
import {
  isValidIsoDate,
  riyadhTodayIso,
  toIsoDateOnly,
  toLegacyDate,
  utcTodayIso,
} from '../src/shared/utils/date.js';
import {
  ISO_DATE_PATTERN,
  emptySchema,
  isoDateSchema,
  positiveIdSchema,
} from '../src/shared/validation/common.validation.js';
import { arabicDigitsToAscii } from '../src/shared/validation/formText.validation.js';
import { resolveHrActorId } from '../src/modules/hr/shared/hrActor.js';
import { hasHrLookupTag } from '../src/modules/hr/shared/hrAccess.repository.js';
import {
  assertDraftCertificate,
  calculateSalaryBreakdown,
  formatCertificateReference,
  formatSalaryCertificateView,
  mapSnakeRowToCamelCase,
  parseCertificateAmount,
  selectEmployeeIdentity,
} from '../src/modules/hr/shared/salaryCertificate.helpers.js';

describe('shared HTML helper', () => {
  it('escapes HTML meta-characters and treats nullish values as empty strings', () => {
    assert.equal(
      escapeHtml(`<a href="x&y">'test'</a>`),
      '&lt;a href=&quot;x&amp;y&quot;&gt;&#39;test&#39;&lt;/a&gt;',
    );
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
  });
});

describe('shared date helpers', () => {
  it('formats UTC and Riyadh business dates and handles Date/nullable conversion', () => {
    const sample = new Date('2026-05-01T22:30:00Z');
    assert.equal(utcTodayIso(sample), '2026-05-01');
    assert.equal(riyadhTodayIso(sample), '2026-05-02');
    assert.equal(toIsoDateOnly(sample), '2026-05-01');
    assert.equal(toIsoDateOnly('2026-05-01'), '2026-05-01');
    assert.equal(toIsoDateOnly(undefined), null);
  });

  it('validates real calendar ISO dates and formats legacy Oracle date strings', () => {
    assert.equal(isValidIsoDate('2024-02-29'), true);
    assert.equal(isValidIsoDate('2025-02-29'), false);
    assert.equal(isValidIsoDate('2026-13-01'), false);
    assert.equal(toLegacyDate('2026-04-09'), '09-Apr-2026');
    assert.equal(toLegacyDate('2026-04-09T10:20:00Z', { twoDigitYear: true }), '09-Apr-26');
  });
});

describe('shared database query helpers', () => {
  it('escapes LIKE wildcards and builds search patterns consistently', () => {
    assert.equal(escapeLike('100%_test\\x'), '100\\%\\_test\\\\x');
    assert.equal(searchPattern('ab_c%'), '%AB\\_C\\%%');
    assert.equal(searchPattern(''), undefined);
    assert.equal(searchPattern('', { emptyValue: null }), null);
  });

  it('executes queries with OUT_FORMAT_OBJECT and optional fetchInfo', async () => {
    const calls = [];
    const connection = {
      execute: async (sql, binds, options) => {
        calls.push({ sql, binds, options });
        return { rows: [{ HEADER_ID: '12' }] };
      },
    };
    const rows = await executeRows(
      connection,
      'SELECT 1 FROM DUAL',
      { id: 1 },
      { HEADER_ID: ORACLE_ID_COLUMN },
    );
    assert.deepEqual(rows, [{ HEADER_ID: '12' }]);
    assert.equal(calls[0].options.fetchInfo.HEADER_ID, ORACLE_ID_COLUMN);
  });
});

describe('shared validation helpers', () => {
  it('validates calendar dates, positive decimal IDs, empty payloads, and Arabic digits', () => {
    const strictDate = isoDateSchema();
    assert.equal(strictDate.validate('2026-02-28').error, undefined);
    assert.match(strictDate.validate('2026-02-30').error.message, /YYYY-MM-DD/);

    const loosePatternAnyInvalid = isoDateSchema({
      pattern: ISO_DATE_PATTERN,
      errorCode: 'any.invalid',
      message: null,
    });
    assert.equal(
      loosePatternAnyInvalid.validate('2026-02-30').error.details[0].type,
      'any.invalid',
    );

    assert.equal(positiveIdSchema.validate('12345').error, undefined);
    assert.ok(positiveIdSchema.validate('0123').error);
    assert.equal(emptySchema.validate({}).error, undefined);
    assert.equal(arabicDigitsToAscii('١٢٣۴۵'), '12345');
  });
});

describe('HR shared helpers', () => {
  it('resolves actor identifiers with configurable required enforcement', () => {
    assert.equal(resolveHrActorId({ employeeNumber: 101 }), '101');
    assert.equal(resolveHrActorId({ username: 'jdoe' }), 'jdoe');
    assert.equal(resolveHrActorId({}, { stringify: true }), '');
    assert.throws(
      () => resolveHrActorId({}, { required: true }),
      (error) => error.statusCode === 401 && error.code === 'UNAUTHENTICATED',
    );
  });

  it('queries XXZP_HR lookup membership cleanly', async () => {
    const hasTag = await hasHrLookupTag(
      { execute: async () => ({ rows: [{ LOOKUP_CODE: 'HR' }] }) },
      42,
    );
    assert.equal(hasTag, true);
  });

  it('transforms salary certificate rows, identities, breakdowns, refs, and draft guards', () => {
    assert.deepEqual(mapSnakeRowToCamelCase({ EMP_NO: '10', BASIC_SALARY: 5000 }), {
      empNo: '10',
      basicSalary: 5000,
    });
    assert.deepEqual(formatSalaryCertificateView({ ID: 1, PASSPORT_NO: 'P123', UUID: 'secret' }), {
      id: 1,
      nationalIdentifier: 'P123',
    });
    assert.equal(parseCertificateAmount('2500', 'basicSalary'), 2500);
    assert.equal(
      selectEmployeeIdentity({ NATIONAL_IDENTIFIER: '109', IQAMA_NUMBER: '209' }, 'Saudi'),
      '109',
    );
    assert.equal(
      selectEmployeeIdentity({ NATIONAL_IDENTIFIER: '109', IQAMA_NUMBER: '209' }, 'Egyptian'),
      '209',
    );
    assert.deepEqual(
      calculateSalaryBreakdown({
        BASIC_SALARY: 5000,
        HOUSING_ALLOWANCE: 1000,
        TRANSPORTATION_ALLOWANCE: 500,
        COMMUNICATION_ALLOWANCE: 0,
        CAR_ALLOWANCE: 0,
      }),
      {
        basicSalary: 5000,
        housingAllowance: 1000,
        transportAllowance: 500,
        commAllowance: 0,
        carAllowance: 0,
        totalSalary: 6500,
        allowanceFlag: 'Yes',
      },
    );
    assert.equal(formatCertificateReference(7, new Date('2026-06-01T00:00:00Z')), 'ZPIL/26/007');
    assert.throws(
      () =>
        assertDraftCertificate({ STATUS: 'APPROVED' }, 'Only DRAFT certificates may be modified'),
      (error) => error.statusCode === 409 && error.code === 'STATE_CONFLICT',
    );
  });
});
