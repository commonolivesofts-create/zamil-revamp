// Row ↔ API mapping for setup tables: money as 2-decimal strings (API §1), flags as booleans.
import { formatSar, normalizeBusinessUnit, parseSar } from '../shared/index.js';

export const yn = (value) => (value ? 'Y' : 'N');
export const bool = (value) => value === 'Y';
export const sarOut = (value) => (value === null ? null : formatSar(value));
export const sarIn = (value) => (value === null ? null : parseSar(value));

export function expenseTypeDto(row) {
  return {
    typeId: row.typeId,
    typeCode: row.typeCode,
    name: row.name,
    nameAr: row.nameAr,
    category: row.category,
    naturalAccount: row.naturalAccount,
    defaultLimitSar: sarOut(row.defaultLimitSar),
    limitAction: row.limitAction,
    receiptOverSar: sarOut(row.receiptOverSar),
    justificationReq: bool(row.justificationReq),
    attendeesReq: bool(row.attendeesReq),
    vatEligible: bool(row.vatEligible),
    unit: row.unit,
    unitRateSar: row.unitRateSar,
    icon: row.icon,
    sortOrder: row.sortOrder,
    isPlaceholder: bool(row.isPlaceholder),
    active: bool(row.active),
    version: row.version,
    updatedAt: row.updatedAt,
  };
}

export function systemOptionDto(row) {
  return {
    optionKey: row.optionKey,
    businessUnit: row.businessUnit === '*' ? '*' : normalizeBusinessUnit(row.businessUnit),
    optionValue: row.optionValue,
    valueType: row.valueType,
    description: row.description,
    version: row.version,
    updatedAt: row.updatedAt,
  };
}

export function approvalRuleDto(row) {
  return {
    ruleId: row.ruleId,
    chainCode: row.chainCode,
    seq: row.seq,
    stepName: row.stepName,
    approverSource: row.approverSource,
    roleCode: row.roleCode,
    conditionType: row.conditionType,
    conditionAmountSar: sarOut(row.conditionAmountSar),
    isAuditStep: bool(row.isAuditStep),
    active: bool(row.active),
    version: row.version,
    updatedAt: row.updatedAt,
  };
}

export function auditRuleDto(row) {
  return {
    ruleCode: row.ruleCode,
    paramNumber: row.paramNumber,
    active: bool(row.active),
    version: row.version,
    updatedAt: row.updatedAt,
  };
}

export function isCurrent(row, today) {
  return row.startDate <= today && (row.endDate === null || row.endDate >= today);
}

export function buScopeDto(row, employee) {
  return {
    scopeId: row.scopeId,
    personId: row.personId,
    personNumber: employee?.personNumber ?? '?',
    fullName: employee?.fullName ?? `Person ${row.personId}`,
    businessUnit: row.businessUnit === null ? null : normalizeBusinessUnit(row.businessUnit),
    createdAt: row.createdAt,
  };
}

export function roleAssignmentDto(row, employee, today) {
  return {
    assignmentId: row.assignmentId,
    personId: row.personId,
    personNumber: employee?.personNumber ?? '?',
    fullName: employee?.fullName ?? `Person ${row.personId}`,
    roleCode: row.roleCode,
    businessUnit: row.businessUnit === null ? null : normalizeBusinessUnit(row.businessUnit),
    isBackup: bool(row.isBackup),
    startDate: row.startDate,
    endDate: row.endDate,
    current: isCurrent(row, today),
    version: row.version,
  };
}
