/*
 * In-memory doubles of the Workflow Manager V2 repositories over an auth store's `state` (so
 * the fake transactions snapshot and roll it back too). They mirror the semantics the services
 * rely on: identity IDs, unique keys (ORA-00001), ROW_VERSION matching and increment, and the
 * module catalogue read from the RBAC double. They do NOT prove the SQL; they prove routes,
 * guards, validation, rules and transaction boundaries. `failNext(name)` makes the next call of a
 * repository function throw an Oracle-like error.
 */
const oraError = (errorNum, message) => Object.assign(new Error(message), { errorNum });
const uniqueViolation = (constraint) =>
  oraError(1, `ORA-00001: unique constraint (XXZP.${constraint}) violated`);

const unescapeLike = (pattern) => pattern.slice(1, -1).replace(/\\([\\%_])/g, '$1');
const now = () => new Date();

export function installWf2(store) {
  store.state.wf2 = {
    nextId: 1,
    forms: [],
    mappings: [],
    workflows: [],
    workflowVersions: [],
    bindings: [],
    templates: [],
    templateVersions: [],
    reviews: [],
    delegations: [],
  };
  const t = () => store.state.wf2; // re-read: a rollback replaces the object
  const newId = () => String(t().nextId++);
  const failures = new Map();
  const calls = [];

  const userName = (userId) =>
    store.state.employees?.find(
      (e) =>
        e.employeeNumber === store.state.users?.find((u) => u.userId === userId)?.employeeNumber,
    )?.fullName ?? null;
  const modules = () => store.state.rbac?.modules ?? [];

  /** Wraps every repository function: records the call and honours failNext(). */
  const instrument = (name, fn) =>
    async function instrumented(...args) {
      calls.push(name);
      if (failures.has(name)) {
        const error = failures.get(name);
        failures.delete(name);
        throw error;
      }
      return fn(...args);
    };
  const instrumentAll = (repository) =>
    Object.fromEntries(
      Object.entries(repository).map(([name, fn]) => [name, instrument(name, fn)]),
    );

  // --- forms -----------------------------------------------------------------------------------
  const formView = (f) => {
    const publishedMappings = t().mappings.filter(
      (m) => m.formId === f.formId && m.lifecycleState === 'PUBLISHED',
    );
    const latest = t()
      .mappings.filter((m) => m.formId === f.formId)
      .sort((a, b) => b.versionNo - a.versionNo)[0];
    const publishedWorkflowIds = new Set(
      t()
        .bindings.filter((b) => b.formId === f.formId)
        .map((b) => t().workflowVersions.find((v) => v.workflowVersionId === b.workflowVersionId))
        .filter((v) => v?.lifecycleState === 'PUBLISHED')
        .map((v) => v.workflowId),
    );
    return {
      formId: f.formId,
      formCode: f.formCode,
      formName: f.formName,
      moduleCode: f.moduleCode,
      moduleName: modules().find((m) => m.moduleCode === f.moduleCode)?.moduleName ?? null,
      businessOwner: f.businessOwner,
      detailRoute: f.detailRoute,
      description: f.description,
      triggerEvents: [...f.triggerEvents],
      isActive: f.isActive,
      runtimeEnabled: f.runtimeEnabled,
      runtimeChangedAt: f.runtimeChangedAt?.toISOString() ?? null,
      runtimeChangedBy: f.runtimeChangedBy ?? null,
      runtimeNote: f.runtimeNote ?? null,
      publishedMappingNo: publishedMappings[0]?.versionNo ?? null,
      latestMappingState: latest?.lifecycleState ?? null,
      publishedWorkflowCount: publishedWorkflowIds.size,
      rowVersion: f.rowVersion,
      createdAt: f.createdAt.toISOString(),
      createdBy: f.createdBy,
      createdByName: userName(f.createdBy),
      updatedAt: f.updatedAt.toISOString(),
      updatedBy: f.updatedBy,
      updatedByName: userName(f.updatedBy),
    };
  };
  const formRow = (formId) => t().forms.find((f) => f.formId === formId);

  const forms = instrumentAll({
    async listForms(_c, { limit, offset, filters, sortBy, sortDir }) {
      let items = [...t().forms];
      if (filters.search) {
        const needle = unescapeLike(filters.search);
        items = items.filter(
          (f) =>
            f.formCode.includes(needle) ||
            f.formName.toUpperCase().includes(needle) ||
            f.moduleCode.includes(needle),
        );
      }
      if (filters.moduleCode) items = items.filter((f) => f.moduleCode === filters.moduleCode);
      if (filters.status) items = items.filter((f) => f.isActive === (filters.status === 'ACTIVE'));
      const keyOf = {
        FORM_CODE: (f) => f.formCode,
        FORM_NAME: (f) => f.formName.toUpperCase(),
        MODULE_CODE: (f) => f.moduleCode,
        UPDATED_AT: (f) => f.updatedAt.toISOString(),
      }[sortBy ?? 'FORM_CODE'];
      items.sort((a, b) => keyOf(a).localeCompare(keyOf(b)) * (sortDir === 'desc' ? -1 : 1));
      return { total: items.length, items: items.slice(offset, offset + limit).map(formView) };
    },
    async findForm(_c, formId) {
      const f = formRow(formId);
      return f ? formView(f) : null;
    },
    async lockForm() {},
    async findFormByCode(_c, formCode) {
      const f = t().forms.find((x) => x.formCode === formCode);
      return f ? formView(f) : null;
    },
    async insertForm(_c, form) {
      if (t().forms.some((f) => f.formCode === form.formCode)) {
        throw uniqueViolation('ZWF2_UQ_FORM_1');
      }
      const at = now();
      const row = {
        formId: newId(),
        formCode: form.formCode,
        formName: form.formName,
        moduleCode: form.moduleCode,
        businessOwner: form.businessOwner,
        detailRoute: form.detailRoute,
        description: form.description,
        triggerEvents: [...form.triggerEvents],
        isActive: true,
        runtimeEnabled: false,
        createdAt: at,
        createdBy: form.actorUserId,
        updatedAt: at,
        updatedBy: form.actorUserId,
        rowVersion: 1,
      };
      t().forms.push(row);
      return row.formId;
    },
    async updateForm(_c, formId, form) {
      const f = formRow(formId);
      if (!f || f.rowVersion !== form.rowVersion) return false;
      Object.assign(f, {
        formName: form.formName,
        moduleCode: form.moduleCode,
        businessOwner: form.businessOwner,
        detailRoute: form.detailRoute,
        description: form.description,
        triggerEvents: [...form.triggerEvents],
        updatedAt: now(),
        updatedBy: form.actorUserId,
        rowVersion: f.rowVersion + 1,
      });
      return true;
    },
    async setFormActive(_c, formId, { isActive, rowVersion, actorUserId }) {
      const f = formRow(formId);
      if (!f || f.rowVersion !== rowVersion) return false;
      Object.assign(f, {
        isActive,
        runtimeEnabled: isActive ? f.runtimeEnabled : false,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: f.rowVersion + 1,
      });
      return true;
    },
    async setFormRuntime(_c, formId, { enabled, note, rowVersion, actorUserId }) {
      const f = formRow(formId);
      if (!f || f.rowVersion !== rowVersion) return false;
      Object.assign(f, {
        runtimeEnabled: enabled,
        runtimeNote: note,
        runtimeChangedAt: now(),
        runtimeChangedBy: actorUserId,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: f.rowVersion + 1,
      });
      return true;
    },
    async countForms() {
      return {
        total: t().forms.length,
        active: t().forms.filter((f) => f.isActive).length,
        runtimeEnabled: t().forms.filter((f) => f.runtimeEnabled).length,
      };
    },
    async listActiveModules() {
      return modules()
        .filter((m) => m.isActive)
        .map((m) => ({ moduleCode: m.moduleCode, moduleName: m.moduleName }));
    },
    async findActiveModule(_c, moduleCode) {
      const m = modules().find((x) => x.moduleCode === moduleCode && x.isActive);
      return m ? { moduleCode: m.moduleCode, moduleName: m.moduleName } : null;
    },
  });

  // --- overview --------------------------------------------------------------------------------
  const lifecycle = (list) =>
    list.reduce((acc, v) => ({ ...acc, [v.lifecycleState]: (acc[v.lifecycleState] ?? 0) + 1 }), {});
  const overview = instrumentAll({
    async configurationCounts() {
      return {
        forms: await forms.countForms(),
        mappings: lifecycle(t().mappings),
        workflows: {
          total: t().workflows.filter((w) => w.isActive).length,
          versions: lifecycle(t().workflowVersions),
        },
        templates: {
          total: t().templates.filter((w) => w.isActive).length,
          versions: lifecycle(t().templateVersions),
        },
        delegations: {
          current: t().delegations.filter((d) => d.status === 'ACTIVE' && d.endAt > now()).length,
        },
      };
    },
    async pendingReviewCount() {
      return [...t().mappings, ...t().workflowVersions, ...t().templateVersions].filter((v) =>
        ['REVIEW', 'APPROVED'].includes(v.lifecycleState),
      ).length;
    },
  });

  // --- dictionary and business rows ---------------------------------------------------------------
  // addObject(name, { objectType, columns: [{ name, dataType, nullable }], uniqueKeys, rows })
  const dictionaryObjects = new Map();
  const sameValue = (a, b) =>
    a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
  const dictionary = instrumentAll({
    async listObjects(_c, { search, excludePrefixes, limit }) {
      const needle = search ? unescapeLike(search) : '';
      return [...dictionaryObjects.entries()]
        .filter(
          ([name]) => !excludePrefixes.some((p) => name.startsWith(p)) && name.includes(needle),
        )
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(0, limit)
        .map(([objectName, o]) => ({ objectName, objectType: o.objectType, comments: null }));
    },
    async describeObject(_c, { objectName }) {
      const o = dictionaryObjects.get(objectName);
      if (!o) return null;
      return {
        objectName,
        objectType: o.objectType,
        valid: true,
        columns: o.columns.map((c) => ({
          length: null,
          precision: null,
          scale: null,
          nullable: true,
          comments: null,
          ...c,
        })),
        uniqueKeys: o.uniqueKeys,
      };
    },
    async fetchRows(_c, { object, columns, where, orderBy = [], limit }) {
      let found = dictionaryObjects
        .get(object)
        .rows.filter((row) => where.every(({ column, value }) => sameValue(row[column], value)));
      for (const { column, dir } of [...orderBy].reverse()) {
        const sign = dir === 'DESC' ? -1 : 1;
        found = [...found].sort((a, b) =>
          a[column] > b[column] ? sign : a[column] < b[column] ? -sign : 0,
        );
      }
      return found
        .slice(0, limit)
        .map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? null])));
    },
    async sampleKeys(c, { object, keyColumns, labelColumns, limit }) {
      return dictionary.fetchRows(c, {
        object,
        columns: [...new Set([...keyColumns, ...labelColumns])],
        where: [],
        orderBy: keyColumns.map((column) => ({ column, dir: 'DESC' })),
        limit,
      });
    },
    async distinctValues(_c, { object, column, limit }) {
      const counts = new Map();
      for (const row of dictionaryObjects.get(object).rows) {
        const value = row[column] ?? null;
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
      return [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([value, count]) => ({ value, count }));
    },
  });

  // --- mapping versions ----------------------------------------------------------------------------
  const OPEN = ['DRAFT', 'REVIEW', 'APPROVED'];
  const stamp = (date) => date?.toISOString() ?? null;
  const mappingView = (m) => ({
    mappingId: m.mappingId,
    formId: m.formId,
    versionNo: m.versionNo,
    lifecycleState: m.lifecycleState,
    configSha256: m.configSha256,
    validatedAt: null,
    submittedAt: stamp(m.submittedAt),
    submittedBy: m.submittedBy ?? null,
    submittedByName: userName(m.submittedBy),
    publishedAt: stamp(m.publishedAt),
    publishedBy: m.publishedBy ?? null,
    publishedByName: userName(m.publishedBy),
    retiredAt: stamp(m.retiredAt),
    createdAt: m.createdAt.toISOString(),
    createdBy: m.createdBy,
    createdByName: userName(m.createdBy),
    updatedAt: m.updatedAt.toISOString(),
    updatedBy: m.updatedBy,
    updatedByName: userName(m.updatedBy),
    rowVersion: m.rowVersion,
  });
  const mappingRow = (id) => t().mappings.find((m) => m.mappingId === id);
  const withConfig = (m) => (m ? { ...mappingView(m), config: structuredClone(m.config) } : null);
  const mappings = instrumentAll({
    async listMappings(_c, formId) {
      return t()
        .mappings.filter((m) => m.formId === formId)
        .sort((a, b) => b.versionNo - a.versionNo)
        .map(mappingView);
    },
    async findMapping(_c, mappingId) {
      return withConfig(mappingRow(mappingId));
    },
    async findPublishedMapping(_c, formId) {
      return withConfig(
        t().mappings.find((x) => x.formId === formId && x.lifecycleState === 'PUBLISHED'),
      );
    },
    async insertMapping(_c, { formId, config, sha256, actorUserId }) {
      const siblings = t().mappings.filter((m) => m.formId === formId);
      if (siblings.some((m) => OPEN.includes(m.lifecycleState))) {
        throw uniqueViolation('ZWF2_UX_MAP_OPEN');
      }
      const at = now();
      const row = {
        mappingId: newId(),
        formId,
        versionNo: siblings.reduce((max, m) => Math.max(max, m.versionNo), 0) + 1,
        lifecycleState: 'DRAFT',
        config: structuredClone(config),
        configSha256: sha256,
        createdAt: at,
        createdBy: actorUserId,
        updatedAt: at,
        updatedBy: actorUserId,
        rowVersion: 1,
      };
      t().mappings.push(row);
      return row.mappingId;
    },
    async updateMappingConfig(_c, mappingId, { config, sha256, rowVersion, actorUserId }) {
      const m = mappingRow(mappingId);
      if (!m || m.rowVersion !== rowVersion || m.lifecycleState !== 'DRAFT') return false;
      Object.assign(m, {
        config: structuredClone(config),
        configSha256: sha256,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: m.rowVersion + 1,
      });
      return true;
    },
    async deleteMapping(_c, mappingId, { rowVersion }) {
      const m = mappingRow(mappingId);
      if (!m || m.rowVersion !== rowVersion || m.lifecycleState !== 'DRAFT') return false;
      t().mappings = t().mappings.filter((x) => x !== m);
      return true;
    },
  });

  // --- lifecycle transitions and review history -----------------------------------------------------
  const VERSION_LISTS = {
    MAPPING: { list: () => t().mappings, id: 'mappingId', parent: 'formId' },
    WORKFLOW: { list: () => t().workflowVersions, id: 'workflowVersionId', parent: 'workflowId' },
    TEMPLATE: { list: () => t().templateVersions, id: 'templateVersionId', parent: 'templateId' },
  };
  const STAMPS = {
    SUBMIT: ['submittedAt', 'submittedBy'],
    PUBLISH: ['publishedAt', 'publishedBy'],
    RETIRE: ['retiredAt', 'retiredBy'],
  };
  const versionRow = (type, versionId) => {
    const v = VERSION_LISTS[type];
    return v.list().find((x) => x[v.id] === versionId);
  };
  const versions = instrumentAll({
    async lockVersion(_c, type, versionId) {
      const row = versionRow(type, versionId);
      if (!row) return null;
      return {
        versionId,
        parentId: row[VERSION_LISTS[type].parent],
        lifecycleState: row.lifecycleState,
        configSha256: row.configSha256,
        createdBy: row.createdBy,
        updatedBy: row.updatedBy ?? null,
        submittedBy: row.submittedBy ?? null,
        rowVersion: row.rowVersion,
      };
    },
    async transition(_c, type, versionId, { from, to, rowVersion, actorUserId, stamp: kind }) {
      const v = VERSION_LISTS[type];
      const row = versionRow(type, versionId);
      if (!row || row.lifecycleState !== from || row.rowVersion !== rowVersion) return false;
      const published = (x) =>
        x !== row && x[v.parent] === row[v.parent] && x.lifecycleState === 'PUBLISHED';
      if (to === 'PUBLISHED' && v.list().some(published)) throw uniqueViolation('ZWF2_UX_PUB');
      if (kind) Object.assign(row, { [STAMPS[kind][0]]: now(), [STAMPS[kind][1]]: actorUserId });
      Object.assign(row, {
        lifecycleState: to,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: row.rowVersion + 1,
      });
      return true;
    },
    async retirePublishedSibling(_c, type, { parentId, exceptId, actorUserId }) {
      const v = VERSION_LISTS[type];
      let n = 0;
      for (const row of v.list()) {
        if (
          row[v.parent] === parentId &&
          row[v.id] !== exceptId &&
          row.lifecycleState === 'PUBLISHED'
        ) {
          Object.assign(row, {
            lifecycleState: 'RETIRED',
            retiredAt: now(),
            retiredBy: actorUserId,
            rowVersion: row.rowVersion + 1,
          });
          n += 1;
        }
      }
      return n;
    },
    async insertReview(_c, review) {
      t().reviews.push({ reviewId: newId(), ...review, actedAt: now() });
    },
    async listReviews(_c, type, versionId) {
      return t()
        .reviews.filter((r) => r.type === type && r.versionId === versionId)
        .map((r) => ({
          reviewId: r.reviewId,
          action: r.action,
          fromState: r.from,
          toState: r.to,
          configSha256: r.sha256,
          comment: r.comment ?? null,
          actorUserId: r.actorUserId,
          actorName: userName(r.actorUserId),
          actedAt: r.actedAt.toISOString(),
        }));
    },
  });

  return {
    repositories: { forms, overview, dictionary, mappings, versions },
    /** Adds a business source object: { objectType, columns, uniqueKeys, rows }. */
    addObject(name, object) {
      dictionaryObjects.set(name, { objectType: 'TABLE', uniqueKeys: [], rows: [], ...object });
    },
    state: t,
    newId,
    calls,
    failNext(name, error = oraError(3113, 'ORA-03113: end-of-file on communication channel')) {
      failures.set(name, error);
    },
  };
}

/** WORKFLOW_MANAGER_V2 resources and actions (mirrors the client registry module). */
export const WF2_RESOURCES = Object.freeze({
  OVERVIEW: ['VIEW'],
  FORMS: ['VIEW', 'CREATE', 'UPDATE', 'ACTIVATE', 'DEACTIVATE'],
  FORM_RUNTIME: ['ACTIVATE', 'DEACTIVATE'],
  MAPPINGS: ['VIEW', 'CREATE', 'UPDATE', 'DELETE'],
  WORKFLOWS: ['VIEW', 'CREATE', 'UPDATE', 'DELETE'],
  TEMPLATES: ['VIEW', 'CREATE', 'UPDATE', 'DELETE', 'RUN'],
  PUBLICATION: ['SUBMIT', 'APPROVE', 'REJECT', 'RELEASE', 'CLOSE'],
  MY_DELEGATIONS: ['VIEW', 'CREATE', 'REVOKE'],
  DELEGATION_ADMIN: ['VIEW', 'CREATE', 'REVOKE'],
  WORKLIST: ['VIEW'],
  MONITOR: ['VIEW', 'EXPORT'],
  RECOVERY: ['MANAGE'],
});

/**
 * Registers the WORKFLOW_MANAGER_V2 catalogue in the RBAC double and returns
 * `grantRole(code, ['FORMS:VIEW', ...] | 'ALL')` that creates a role with those permissions.
 */
export function installWf2Catalog(rbac) {
  const module = rbac.addModule('WORKFLOW_MANAGER_V2', { moduleName: 'Workflow Manager V2' });
  const permissions = {};
  for (const [resourceCode, actions] of Object.entries(WF2_RESOURCES)) {
    const resource = rbac.addResource(module, resourceCode);
    for (const action of actions) {
      permissions[`${resourceCode}:${action}`] = rbac.addPermission(resource, action);
    }
  }
  return {
    permissions,
    role(code, keys) {
      const role = rbac.addRole(code);
      const list = keys === 'ALL' ? Object.keys(permissions) : keys;
      for (const k of list) {
        if (!permissions[k]) throw new Error(`Unknown WF2 permission ${k}`);
        rbac.grant(role, permissions[k]);
      }
      return role;
    },
  };
}
