import { AppError } from '../../../shared/errors/AppError.js';

/** Parses a non-negative salary/allowance field, rejecting empty, NaN, or negative values. */
export function parseCertificateAmount(value, fieldName, { normalize = (item) => item } = {}) {
  const numeric = Number(normalize(value));

  if (
    value === null ||
    value === undefined ||
    value === '' ||
    !Number.isFinite(numeric) ||
    numeric < 0
  ) {
    throw new AppError(400, 'INVALID_SNAPSHOT', `${fieldName} must be a nonnegative number`);
  }

  return numeric;
}

/** Converts an uppercase `SNAKE_CASE` Oracle result row into `camelCase` keys. */
export function mapSnakeRowToCamelCase(row) {
  if (!row) {
    return row;
  }

  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key.toLowerCase().replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()),
      value,
    ]),
  );
}

/** Formats a certificate database row for API responses without exposing internal `uuid`. */
export function formatSalaryCertificateView(row) {
  const formatted = mapSnakeRowToCamelCase(row);

  if (formatted) {
    formatted.nationalIdentifier = formatted.passportNo;
    delete formatted.passportNo;
    delete formatted.uuid;
  }

  return formatted;
}

/** Selects national ID / iqama / passport according to Saudi vs. non-Saudi master rules. */
export function selectEmployeeIdentity(employee, nationality) {
  return nationality === 'Saudi'
    ? employee.NATIONAL_IDENTIFIER || employee.PASSPORT_NUMBER
    : employee.IQAMA_NUMBER || employee.NATIONAL_IDENTIFIER || employee.PASSPORT_NUMBER;
}

/** Computes individual salary components, total salary, and allowance indicator. */
export function calculateSalaryBreakdown(employee, parseOptions) {
  const basicSalary = parseCertificateAmount(employee.BASIC_SALARY, 'basicSalary', parseOptions);
  const housingAllowance = parseCertificateAmount(
    employee.HOUSING_ALLOWANCE,
    'housingAllowance',
    parseOptions,
  );
  const transportAllowance = parseCertificateAmount(
    employee.TRANSPORTATION_ALLOWANCE,
    'transportAllowance',
    parseOptions,
  );
  const commAllowance = parseCertificateAmount(
    employee.COMMUNICATION_ALLOWANCE,
    'commAllowance',
    parseOptions,
  );
  const carAllowance = parseCertificateAmount(employee.CAR_ALLOWANCE, 'carAllowance', parseOptions);
  const totalSalary =
    basicSalary + housingAllowance + transportAllowance + commAllowance + carAllowance;

  return {
    basicSalary,
    housingAllowance,
    transportAllowance,
    commAllowance,
    carAllowance,
    totalSalary,
    allowanceFlag: [housingAllowance, transportAllowance, commAllowance, carAllowance].some(
      (amount) => amount !== 0,
    )
      ? 'Yes'
      : 'No',
  };
}

/** Formats the annual sequential reference number `ZPIL/YY/NNN`. */
export function formatCertificateReference(id, now = new Date()) {
  return `ZPIL/${String(now.getFullYear()).slice(-2)}/${String(id).padStart(3, '0')}`;
}

/** Ensures a certificate exists and is still in `DRAFT` before mutation or deletion. */
export function assertDraftCertificate(existing, conflictMessage) {
  if (!existing) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Salary certificate not found');
  }

  if (existing.STATUS !== 'DRAFT') {
    throw new AppError(409, 'STATE_CONFLICT', conflictMessage);
  }
}
