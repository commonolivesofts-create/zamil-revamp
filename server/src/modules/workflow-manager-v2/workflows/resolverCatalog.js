/*
 * Approved approver resolvers (A05). Configurators choose from this list; they never write SQL.
 * Each entry declares its inputs: `fieldInputs` name workflow fields (employee numbers), the
 * other inputs are fixed values validated by the Joi schema. `many` means the rule can resolve
 * to several people (role members, list entries). Resolution itself (who exactly, at task
 * activation, within existing record access and account status) is implemented with the
 * simulation and runtime slices; an empty result is always an exception, never auto-approval.
 *
 * Changing a resolver's behaviour is a technical, reviewed code change — never configuration.
 */
export const RESOLVERS = Object.freeze({
  EMPLOYEE: {
    label: 'Named employee',
    kind: 'STATIC',
    description: 'A specific employee, chosen by employee number.',
    inputs: ['employeeNumber'],
    fieldInputs: [],
    many: false,
  },
  ROLE: {
    label: 'Application role',
    kind: 'STATIC',
    description: 'Every active user holding an application role (for example Finance Manager).',
    inputs: ['roleCode'],
    fieldInputs: [],
    many: true,
  },
  REQUESTER: {
    label: 'The requester',
    kind: 'DYNAMIC',
    description: 'The employee who submitted the request (mostly used for FYI).',
    inputs: [],
    fieldInputs: [],
    implicitField: 'REQUESTER',
    many: false,
  },
  SUPERVISOR: {
    label: 'Supervisor chain',
    kind: 'DYNAMIC',
    description:
      "The supervisor of an employee (depth 1), the supervisor's supervisor (depth 2), and so on.",
    inputs: ['depth', 'field', 'optional'],
    fieldInputs: ['field'],
    many: false,
  },
  EMPLOYEE_FROM_FIELD: {
    label: 'Employee in a form field',
    kind: 'DYNAMIC',
    description:
      'The employee whose number is held in a workflow field (for example a nominated manager).',
    inputs: ['field'],
    fieldInputs: ['field'],
    many: false,
  },
  LOOKUP_LIST: {
    label: 'Approver list (lookup)',
    kind: 'STATIC',
    description:
      'Use all active rows, or set a lookup code to match one exact row. Check the live lookup to confirm who it resolves to.',
    inputs: ['lookupType', 'lookupCode'],
    fieldInputs: [],
    many: true,
  },
});

export const RESOLVER_TYPES = Object.freeze(Object.keys(RESOLVERS));

/** Public description of the catalogue for the designer. */
export const resolverCatalog = () =>
  RESOLVER_TYPES.map((type) => {
    const r = RESOLVERS[type];
    return {
      type,
      label: r.label,
      kind: r.kind,
      description: r.description,
      inputs: [...r.inputs],
      many: r.many,
    };
  });
