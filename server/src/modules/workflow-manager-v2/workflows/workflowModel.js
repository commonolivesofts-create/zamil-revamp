/*
 * Workflow Manager V2 workflow design — pure rules (no I/O).
 *
 * A workflow version (XX_ZRV_WF2_WORKFLOW_VERSIONS.CONFIG_JSON) contains:
 *   fields   the workflow's own typed fields (its "contract"). Conditions and dynamic approvers
 *            refer only to these, so one workflow can serve several forms: each bound form maps
 *            its own mapped fields onto them (XX_ZRV_WF2_BINDINGS.FIELD_MAP_JSON).
 *   routes   ordered routes. STANDARD: exactly one route without a condition. ADVANCED: routes
 *            are checked in order and the first whose condition matches is used; the last route
 *            may have no condition (the default route), otherwise `noMatch` must say EXCEPTION.
 *   levels   (per route) sequential approval levels; a level with several approvers runs them in
 *            parallel under ANY (one approval), ALL (everyone) or QUORUM (n approvals).
 * Approvers come from the fixed resolver catalogue (resolverCatalog.js): static (named
 * employee, role, requester) or dynamic (supervisor chain, employee from a field, lookup list).
 * No business-user scripting: conditions are typed field/operator/value rules in AND/OR groups.
 */
import { RESOLVERS } from './resolverCatalog.js';
import {
  businessUnitValuesMatch,
  canonicalBusinessUnitValue,
} from './businessUnitCompatibility.js';

export const FIELD_TYPES = Object.freeze(['STRING', 'NUMBER', 'DATE']);
export const APPROVAL_MODES = Object.freeze(['ANY', 'ALL', 'QUORUM']);
export const REJECTION_POLICIES = Object.freeze(['FIRST_REJECTION', 'WHEN_APPROVAL_IMPOSSIBLE']);
export const LEVEL_ACTIONS = Object.freeze([
  'APPROVE',
  'REJECT',
  'RETURN',
  'FORWARD',
  'REASSIGN',
  'RFI',
]);
export const MAX_ROUTES = 20;
export const MAX_LEVELS = 20;
export const MAX_CONDITION_DEPTH = 3;

export const OPERATORS = Object.freeze({
  EQUALS: { types: ['STRING', 'NUMBER', 'DATE'], value: 'one' },
  NOT_EQUALS: { types: ['STRING', 'NUMBER', 'DATE'], value: 'one' },
  IN: { types: ['STRING', 'NUMBER'], value: 'many' },
  NOT_IN: { types: ['STRING', 'NUMBER'], value: 'many' },
  CONTAINS: { types: ['STRING'], value: 'one' },
  GREATER_THAN: { types: ['NUMBER', 'DATE'], value: 'one' },
  GREATER_OR_EQUAL: { types: ['NUMBER', 'DATE'], value: 'one' },
  LESS_THAN: { types: ['NUMBER', 'DATE'], value: 'one' },
  LESS_OR_EQUAL: { types: ['NUMBER', 'DATE'], value: 'one' },
  IS_EMPTY: { types: ['STRING', 'NUMBER', 'DATE'], value: 'none' },
  IS_NOT_EMPTY: { types: ['STRING', 'NUMBER', 'DATE'], value: 'none' },
});

/** Default policy of a new level: approve/reject/RFI/forward allowed, reasons on reject/return. */
export function defaultLevel(id, name) {
  return {
    id,
    name,
    mode: 'ANY',
    quorum: null,
    rejectionPolicy: 'FIRST_REJECTION',
    skipIfSameAsPrevious: true,
    excludeRequester: false,
    approvers: [{ type: 'SUPERVISOR', depth: 1, field: 'requester' }],
    fyi: [],
    actions: ['APPROVE', 'REJECT', 'RFI', 'FORWARD'],
    commentRequired: ['REJECT', 'RETURN', 'FORWARD', 'REASSIGN'],
    sla: { dueHours: null, reminderEveryHours: null, escalateAfterHours: null, escalateTo: null },
  };
}

/** The design every new workflow starts from: one requester field, one route, one level. */
export function defaultDesign() {
  return {
    fields: [{ key: 'requester', label: 'Requester', type: 'STRING', role: 'REQUESTER' }],
    routes: [
      {
        id: 'main',
        name: 'Main route',
        condition: null,
        levels: [defaultLevel('level1', 'Direct supervisor')],
      },
    ],
    noMatch: 'EXCEPTION',
  };
}

const finding = (severity, path, code, message) => ({ severity, path, code, message });

/**
 * Static validation of a structurally valid design (Joi: workflows.validation.js).
 * @param {object} config design
 * @param {'STANDARD'|'ADVANCED'} mode
 * @returns {object[]} findings — ERROR findings block review and publication
 */
export function validateDesign(config, mode) {
  const findings = [];
  const error = (path, code, message) => findings.push(finding('ERROR', path, code, message));
  const warn = (path, code, message) => findings.push(finding('WARNING', path, code, message));
  const fields = new Map();

  for (const [i, field] of config.fields.entries()) {
    if (fields.has(field.key))
      error(`fields[${i}].key`, 'DUPLICATE_FIELD', `The field "${field.key}" is defined twice.`);
    fields.set(field.key, field);
  }
  const roles = config.fields.filter((f) => f.role).map((f) => f.role);
  if (new Set(roles).size !== roles.length)
    error('fields', 'ROLE_DUPLICATE', 'A business role is given to two workflow fields.');
  const requester = config.fields.find((f) => f.role === 'REQUESTER');
  if (!requester)
    error('fields', 'ROLE_MISSING_REQUESTER', 'One workflow field must carry the Requester role.');

  // --- routes ------------------------------------------------------------------------------------
  if (mode === 'STANDARD') {
    if (config.routes.length !== 1 || config.routes[0].condition) {
      error(
        'routes',
        'STANDARD_SINGLE_ROUTE',
        'Standard mode has exactly one route without conditions. Use Advanced mode for conditional routes.',
      );
    }
  }
  const routeIds = new Set();
  const routeNames = new Set();
  for (const [r, route] of config.routes.entries()) {
    const path = `routes[${r}]`;
    if (routeIds.has(route.id))
      error(`${path}.id`, 'DUPLICATE_ID', `Route id "${route.id}" is used twice.`);
    routeIds.add(route.id);
    if (routeNames.has(route.name.toLowerCase()))
      error(`${path}.name`, 'DUPLICATE_NAME', `Two routes are named "${route.name}".`);
    routeNames.add(route.name.toLowerCase());
    const isLast = r === config.routes.length - 1;
    if (!route.condition && !isLast) {
      error(
        `${path}.condition`,
        'ROUTE_UNREACHABLE_AFTER_DEFAULT',
        `"${route.name}" has no condition, so the routes after it can never be used. Only the last route may be the default.`,
      );
    }
    if (route.condition) validateCondition(route.condition, `${path}.condition`, 1);
    validateLevels(route, path);
  }
  const hasDefault = !config.routes.at(-1)?.condition;
  if (mode === 'ADVANCED' && !hasDefault && config.noMatch !== 'EXCEPTION') {
    error(
      'noMatch',
      'NO_MATCH_UNDEFINED',
      'Add a default route, or choose to raise an exception when no route matches.',
    );
  }
  // Identical conditions on two routes: the second can never be chosen.
  const seen = new Map();
  for (const [r, route] of config.routes.entries()) {
    if (!route.condition) continue;
    const signature = JSON.stringify(route.condition);
    if (seen.has(signature)) {
      error(
        `routes[${r}].condition`,
        'ROUTE_DUPLICATE_CONDITION',
        `"${route.name}" has the same condition as "${seen.get(signature)}" and can never be chosen.`,
      );
    } else seen.set(signature, route.name);
  }

  function validateCondition(group, path, depth) {
    if (depth > MAX_CONDITION_DEPTH) {
      error(
        path,
        'CONDITION_TOO_DEEP',
        `Conditions can be nested at most ${MAX_CONDITION_DEPTH} levels.`,
      );
      return;
    }
    for (const [i, rule] of group.rules.entries()) {
      const at = `${path}.rules[${i}]`;
      if (rule.rules) {
        validateCondition(rule, at, depth + 1);
        continue;
      }
      const field = fields.get(rule.field);
      if (!field) {
        error(
          `${at}.field`,
          'FIELD_UNKNOWN',
          `The condition uses "${rule.field}", which is not a workflow field.`,
        );
        continue;
      }
      const operator = OPERATORS[rule.operator];
      if (!operator.types.includes(field.type)) {
        error(
          `${at}.operator`,
          'OPERATOR_NOT_FOR_TYPE',
          `"${rule.operator}" cannot be used with ${field.label} (${field.type.toLowerCase()}).`,
        );
        continue;
      }
      const values =
        operator.value === 'many'
          ? (rule.values ?? [])
          : operator.value === 'one'
            ? [rule.value]
            : [];
      if (
        operator.value === 'one' &&
        (rule.value === null || rule.value === undefined || rule.value === '')
      ) {
        error(`${at}.value`, 'VALUE_MISSING', `Enter the value to compare ${field.label} with.`);
      }
      if (operator.value === 'many' && !values.length) {
        error(`${at}.values`, 'VALUE_MISSING', `Enter at least one value for ${field.label}.`);
      }
      for (const value of values) {
        if (value === null || value === undefined || value === '') continue;
        if (!typedValueOk(field.type, value)) {
          error(
            `${at}.value`,
            'VALUE_TYPE_MISMATCH',
            `"${value}" is not a valid ${field.type.toLowerCase()} for ${field.label}.`,
          );
        }
      }
    }
  }

  function validateApprover(rule, path, { fyi, excludeRequester = false }) {
    const spec = RESOLVERS[rule.type];
    for (const input of spec.fieldInputs) {
      const fieldKey = rule[input];
      const field = fields.get(fieldKey);
      if (!field) {
        error(
          `${path}.${input}`,
          'FIELD_UNKNOWN',
          `${spec.label} needs a workflow field; "${fieldKey}" is not one.`,
        );
      } else if (field.type !== 'STRING' && field.type !== 'NUMBER') {
        error(
          `${path}.${input}`,
          'FIELD_NOT_EMPLOYEE',
          `${field.label} cannot hold an employee number.`,
        );
      }
    }
    if (rule.type === 'REQUESTER' && !fyi) {
      if (excludeRequester) {
        warn(
          path,
          'REQUESTER_EXCLUDED',
          'The requester cannot approve at this level; their direct supervisor approves instead.',
        );
      } else {
        warn(path, 'REQUESTER_APPROVES', 'The requester approves their own request at this level.');
      }
    }
  }

  function validateLevels(route, routePath) {
    if (!route.levels.length)
      error(
        `${routePath}.levels`,
        'LEVELS_MISSING',
        `"${route.name}" needs at least one approval level.`,
      );
    const optionalLevel = (level) =>
      level.approvers.length > 0 &&
      level.approvers.every((rule) => rule.type === 'SUPERVISOR' && rule.optional);
    if (route.levels.length && route.levels.every(optionalLevel)) {
      warn(
        `${routePath}.levels`,
        'EVERY_LEVEL_OPTIONAL',
        `Every level of "${route.name}" is skipped for a requester without managers, so their request could not be submitted. Add a level that always has an approver.`,
      );
    }
    const levelIds = new Set();
    for (const [l, level] of route.levels.entries()) {
      const path = `${routePath}.levels[${l}]`;
      if (levelIds.has(level.id))
        error(
          `${path}.id`,
          'DUPLICATE_ID',
          `Level id "${level.id}" is used twice in "${route.name}".`,
        );
      levelIds.add(level.id);
      if (!level.approvers.length)
        error(
          `${path}.approvers`,
          'APPROVERS_MISSING',
          `${level.name}: choose at least one approver.`,
        );
      level.approvers.forEach((rule, i) =>
        validateApprover(rule, `${path}.approvers[${i}]`, {
          fyi: false,
          excludeRequester: level.excludeRequester,
        }),
      );
      level.fyi.forEach((rule, i) => validateApprover(rule, `${path}.fyi[${i}]`, { fyi: true }));
      if (level.mode === 'QUORUM') {
        if (!level.quorum || level.quorum < 2) {
          error(
            `${path}.quorum`,
            'QUORUM_INVALID',
            `${level.name}: a quorum needs at least 2 approvals.`,
          );
        }
        // Each static single-person rule is one approver; a role or list may resolve to more people.
        const expandable = level.approvers.some((a) => RESOLVERS[a.type].many);
        if (!expandable && level.quorum > level.approvers.length) {
          error(
            `${path}.quorum`,
            'QUORUM_TOO_HIGH',
            `${level.name}: ${level.quorum} approvals are required but only ${level.approvers.length} approvers are configured.`,
          );
        }
      }
      if (level.mode !== 'QUORUM' && level.quorum) {
        warn(
          `${path}.quorum`,
          'QUORUM_IGNORED',
          `${level.name}: the quorum is used only in Quorum mode.`,
        );
      }
      if (
        level.mode !== 'ANY' &&
        level.approvers.length < 2 &&
        !level.approvers.some((a) => RESOLVERS[a.type].many)
      ) {
        warn(
          `${path}.mode`,
          'PARALLEL_SINGLE_APPROVER',
          `${level.name}: ${level.mode === 'ALL' ? 'All' : 'Quorum'} mode with a single approver behaves like a single approval.`,
        );
      }
      if (!level.actions.includes('APPROVE'))
        error(
          `${path}.actions`,
          'APPROVE_REQUIRED',
          `${level.name}: approvers must be able to approve.`,
        );
      for (const action of level.commentRequired) {
        if (
          !level.actions.includes(action) &&
          !['RETURN', 'FORWARD', 'REASSIGN'].includes(action)
        ) {
          warn(
            `${path}.commentRequired`,
            'COMMENT_RULE_UNUSED',
            `${level.name}: a comment rule for ${action.toLowerCase()} applies to an action that is not allowed.`,
          );
        }
      }
      const { sla } = level;
      if (sla.escalateAfterHours && !sla.escalateTo) {
        error(
          `${path}.sla.escalateTo`,
          'ESCALATION_TARGET_MISSING',
          `${level.name}: choose who receives the escalation.`,
        );
      }
      if (sla.escalateTo) validateApprover(sla.escalateTo, `${path}.sla.escalateTo`, { fyi: true });
      if (sla.dueHours && sla.escalateAfterHours && sla.escalateAfterHours < sla.dueHours) {
        warn(
          `${path}.sla`,
          'ESCALATION_BEFORE_DUE',
          `${level.name}: escalation happens before the task is due.`,
        );
      }
    }
  }

  return findings;
}

const DATE = /^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2}:\d{2})?$/;
export function typedValueOk(type, value) {
  if (type === 'NUMBER')
    return typeof value === 'number'
      ? Number.isFinite(value)
      : /^-?\d+(\.\d+)?$/.test(String(value));
  if (type === 'DATE')
    return DATE.test(String(value)) && !Number.isNaN(Date.parse(String(value).replace(' ', 'T')));
  return typeof value === 'string';
}

// --- evaluation (simulation and runtime) ------------------------------------------------------------
const empty = (v) => v === null || v === undefined || v === '';
const comparable = (type, v) => {
  if (empty(v)) return null;
  if (type === 'NUMBER') return Number(v);
  if (type === 'DATE') return String(v).replace(' ', 'T');
  return String(v).trim().toUpperCase();
};

const businessUnitField = (key) =>
  ['businessunit', 'businessunitcode', 'bucode', 'division', 'divisioncode'].includes(
    String(key)
      .toLowerCase()
      .replace(/[^a-z]/g, ''),
  );
const comparableForField = (field, value) => {
  const normalized = comparable(field.type, value);
  if (normalized === null || !businessUnitField(field.key)) return normalized;
  return canonicalBusinessUnitValue(normalized) ?? normalized;
};

/** Evaluates a condition group against workflow field values ({ fieldKey: value }). */
export function evaluateCondition(group, values, fields) {
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const test = (rule) => {
    if (rule.rules) return evaluateCondition(rule, values, fields);
    const field = byKey.get(rule.field);
    const actual = comparableForField(field, values[rule.field]);
    const one = comparableForField(field, rule.value);
    const many = (rule.values ?? []).map((v) => comparableForField(field, v));
    switch (rule.operator) {
      case 'IS_EMPTY':
        return actual === null;
      case 'IS_NOT_EMPTY':
        return actual !== null;
      case 'EQUALS':
        return actual !== null && actual === one;
      case 'NOT_EQUALS':
        return actual === null || actual !== one;
      case 'IN':
        return actual !== null && many.includes(actual);
      case 'NOT_IN':
        return actual === null || !many.includes(actual);
      case 'CONTAINS':
        return actual !== null && actual.includes(one);
      case 'GREATER_THAN':
        return actual !== null && actual > one;
      case 'GREATER_OR_EQUAL':
        return actual !== null && actual >= one;
      case 'LESS_THAN':
        return actual !== null && actual < one;
      case 'LESS_OR_EQUAL':
        return actual !== null && actual <= one;
      default:
        return false;
    }
  };
  return group.op === 'OR' ? group.rules.some(test) : group.rules.every(test);
}

/** The route a record takes: the first matching route, or null (no match → exception). */
export function selectRoute(config, values) {
  return (
    config.routes.find(
      (route) => !route.condition || evaluateCondition(route.condition, values, config.fields),
    ) ?? null
  );
}

// --- bindings ----------------------------------------------------------------------------------------
/**
 * A form field can feed a workflow field of the same type; a text workflow field also accepts a
 * number form field (employee numbers are numbers in some legacy tables and text in others).
 */
export const typesCompatible = (workflowType, formType) =>
  workflowType === formType || (workflowType === 'STRING' && formType === 'NUMBER');

/**
 * Checks one binding of a workflow version to a form against the form's published mapping:
 * every workflow field must be mapped to a form field of the same type.
 * @returns {object[]} findings
 */
export function validateBinding(config, binding, { form, mapping }, path) {
  const findings = [];
  const error = (code, message, at = path) => findings.push(finding('ERROR', at, code, message));
  if (!form) return [finding('ERROR', path, 'FORM_UNKNOWN', 'The bound form does not exist.')];
  const name = form.formName;
  if (!form.isActive) error('FORM_INACTIVE', `${name} is inactive.`);
  if (!form.triggerEvents.includes(binding.eventCode)) {
    error(
      'EVENT_NOT_SUPPORTED',
      `${name} does not start approval on ${binding.eventCode.toLowerCase()}.`,
    );
  }
  if (!mapping) {
    error('MAPPING_NOT_PUBLISHED', `${name} has no published data mapping yet.`);
    return findings;
  }
  const formFields = new Map(
    mapping.config.fields
      .filter((f) => !mapping.config.lines.some((l) => l.id === f.source))
      .map((f) => [f.key, f]),
  );
  for (const field of config.fields) {
    const target = binding.fieldMap[field.key];
    if (!target) {
      error(
        'FIELD_NOT_MAPPED',
        `${name}: map the workflow field "${field.label}".`,
        `${path}.fieldMap.${field.key}`,
      );
      continue;
    }
    const formField = formFields.get(target);
    if (!formField) {
      error(
        'FORM_FIELD_UNKNOWN',
        `${name}: "${target}" is not a published field of this form.`,
        `${path}.fieldMap.${field.key}`,
      );
    } else if (!typesCompatible(field.type, formField.type)) {
      error(
        'FIELD_TYPE_MISMATCH',
        `${name}: "${formField.label}" is ${formField.type.toLowerCase()}, but "${field.label}" expects ${field.type.toLowerCase()}.`,
        `${path}.fieldMap.${field.key}`,
      );
    }
  }
  for (const key of Object.keys(binding.fieldMap)) {
    if (!config.fields.some((f) => f.key === key)) {
      findings.push(
        finding(
          'WARNING',
          `${path}.fieldMap.${key}`,
          'FIELD_MAP_UNUSED',
          `${name}: "${key}" is not a workflow field and is ignored.`,
        ),
      );
    }
  }
  return findings;
}

/** Suggested field map of a form: same key first, then the same business role. */
export function suggestFieldMap(config, mappingConfig) {
  const formFields = mappingConfig.fields.filter(
    (f) => !mappingConfig.lines.some((l) => l.id === f.source),
  );
  return Object.fromEntries(
    config.fields
      .map((field) => {
        const fits = (f) => typesCompatible(field.type, f.type);
        const same = formFields.find((f) => f.key === field.key && fits(f));
        const byRole = field.role && formFields.find((f) => f.role === field.role && fits(f));
        return [field.key, (same ?? byRole)?.key];
      })
      .filter(([, target]) => target),
  );
}

/** Two effective windows [from, to) overlap (null = open-ended). */
export function windowsOverlap(a, b) {
  const start = (w) => (w.effectiveFrom ? Date.parse(w.effectiveFrom) : -Infinity);
  const end = (w) => (w.effectiveTo ? Date.parse(w.effectiveTo) : Infinity);
  return start(a) < end(b) && start(b) < end(a);
}

/** Scope keys overlap when equal or when either is the whole-company scope "*". */
export const scopesOverlap = (a, b) => a === '*' || b === '*' || businessUnitValuesMatch(a, b);
