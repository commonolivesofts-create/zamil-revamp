/*
 * In-memory doubles of the Workflow Manager V2 repositories over an auth store's `state` (so
 * the fake transactions snapshot and roll it back too). They mirror the semantics the services
 * rely on: identity IDs, unique keys (ORA-00001), ROW_VERSION matching and increment, and the
 * module catalogue read from the RBAC double. They do NOT prove the SQL; they prove routes,
 * guards, validation, rules and transaction boundaries. `failNext(name)` makes the next call of a
 * repository function throw an Oracle-like error.
 */
import { sha256 } from '../../src/modules/workflow-manager-v2/mapping/mapping.service.js';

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
    instances: [],
    stages: [],
    tasks: [],
    actions: [],
    fyis: [],
    notifications: [],
    exceptions: [],
    rfis: [],
    outbox: [],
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
    async countFormRequests(_c, formId) {
      return t().instances.filter((i) => i.formId === formId).length;
    },
    async deleteForm(_c, formId) {
      const f = formRow(formId);
      if (!f || f.isActive || f.runtimeEnabled) return false;
      const mappingIds = t()
        .mappings.filter((m) => m.formId === formId)
        .map((m) => m.mappingId);
      t().reviews = t().reviews.filter(
        (r) => !(r.type === 'MAPPING' && mappingIds.includes(r.versionId)),
      );
      t().bindings = t().bindings.filter((b) => b.formId !== formId);
      t().delegations = t().delegations.filter((d) => d.formId !== formId);
      t().exceptions = t().exceptions.filter((e) => !(e.formId === formId && !e.instanceId));
      t().mappings = t().mappings.filter((m) => m.formId !== formId);
      t().forms = t().forms.filter((x) => x !== f);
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
    async listFormCodeCandidates() {
      const resources = store.state.rbac?.resources ?? [];
      return modules()
        .filter((m) => m.isActive)
        .flatMap((m) =>
          resources
            .filter((r) => r.moduleId === m.moduleId && r.isActive !== false)
            .map((r) => ({
              formCode: r.resourceCode,
              formName: r.resourceName,
              moduleCode: m.moduleCode,
              moduleName: m.moduleName,
              registeredFormId:
                t().forms.find((f) => f.formCode === r.resourceCode)?.formId ?? null,
            })),
        );
    },
    async formPermissionActions(_c, moduleCode, formCode) {
      const rbac = store.state.rbac ?? {};
      const m = modules().find((x) => x.moduleCode === moduleCode && x.isActive);
      const r = (rbac.resources ?? []).find(
        (x) =>
          m && x.moduleId === m.moduleId && x.resourceCode === formCode && x.isActive !== false,
      );
      return r
        ? (rbac.permissions ?? [])
            .filter((p) => p.resourceId === r.resourceId && p.isActive !== false)
            .map((p) => p.actionCode)
        : [];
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
    // The generic connection's one write: the status column of the rows with this full key.
    async updateStatus(_c, { object, column, value, key }) {
      const o = dictionaryObjects.get(object);
      if (!o || o.objectType !== 'TABLE') throw new Error(`ORA-01732: ${object} is not writable`);
      const found = o.rows.filter((row) =>
        Object.entries(key).every(([name, v]) => sameValue(row[name], v)),
      );
      for (const row of found) row[column] = value;
      return found.length;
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

  // --- workflows, versions and bindings --------------------------------------------------------------
  const workflowRow = (id) => t().workflows.find((w) => w.workflowId === id);
  const versionsOf = (workflowId) =>
    t().workflowVersions.filter((v) => v.workflowId === workflowId);
  const workflowView = (w) => {
    const list = versionsOf(w.workflowId);
    const latest = [...list].sort((a, b) => b.versionNo - a.versionNo)[0];
    const published = list.find((v) => v.lifecycleState === 'PUBLISHED');
    return {
      workflowId: w.workflowId,
      workflowCode: w.workflowCode,
      workflowName: w.workflowName,
      description: w.description,
      isActive: w.isActive,
      publishedVersionNo: published?.versionNo ?? null,
      latestVersionNo: latest?.versionNo ?? null,
      latestState: latest?.lifecycleState ?? null,
      publishedFormCount: published
        ? new Set(
            t()
              .bindings.filter((b) => b.workflowVersionId === published.workflowVersionId)
              .map((b) => b.formId),
          ).size
        : 0,
      rowVersion: w.rowVersion,
      createdAt: w.createdAt.toISOString(),
      createdBy: w.createdBy,
      createdByName: userName(w.createdBy),
      updatedAt: w.updatedAt.toISOString(),
      updatedBy: w.updatedBy,
      updatedByName: userName(w.updatedBy),
    };
  };
  const bindingView = (b) => {
    const form = t().forms.find((f) => f.formId === b.formId);
    return {
      bindingId: b.bindingId,
      formId: b.formId,
      formCode: form?.formCode ?? null,
      formName: form?.formName ?? null,
      eventCode: b.eventCode,
      scopeKey: b.scopeKey,
      mappingId: b.mappingId ?? null,
      fieldMap: structuredClone(b.fieldMap),
    };
  };
  const versionView = (v) => ({
    workflowVersionId: v.workflowVersionId,
    workflowId: v.workflowId,
    versionNo: v.versionNo,
    lifecycleState: v.lifecycleState,
    designMode: v.designMode,
    effectiveFrom: v.effectiveFrom ?? null,
    effectiveTo: v.effectiveTo ?? null,
    configSha256: v.configSha256,
    clonedFromId: v.clonedFromId ?? null,
    bindingCount: t().bindings.filter((b) => b.workflowVersionId === v.workflowVersionId).length,
    submittedAt: stamp(v.submittedAt),
    submittedBy: v.submittedBy ?? null,
    submittedByName: userName(v.submittedBy),
    publishedAt: stamp(v.publishedAt),
    publishedByName: userName(v.publishedBy),
    retiredAt: stamp(v.retiredAt),
    createdAt: v.createdAt.toISOString(),
    createdBy: v.createdBy,
    createdByName: userName(v.createdBy),
    updatedAt: v.updatedAt.toISOString(),
    updatedByName: userName(v.updatedBy),
    rowVersion: v.rowVersion,
  });
  const isoOrNull = (value) => (value ? new Date(value).toISOString() : null);
  const workflows = instrumentAll({
    async findFieldKeysByFormId(_c, formId) {
      const bound = t()
        .bindings.filter((b) => b.formId === formId)
        .map((b) => t().workflowVersions.find((v) => v.workflowVersionId === b.workflowVersionId))
        .filter(Boolean)
        .sort(
          (a, b) =>
            (a.lifecycleState === 'DRAFT' ? 0 : a.lifecycleState === 'PUBLISHED' ? 1 : 2) -
              (b.lifecycleState === 'DRAFT' ? 0 : b.lifecycleState === 'PUBLISHED' ? 1 : 2) ||
            b.versionNo - a.versionNo,
        );
      const keys = new Set((bound[0]?.config?.fields ?? []).map((field) => field.key));
      const mapping = t().mappings.find(
        (item) => item.formId === formId && item.lifecycleState === 'PUBLISHED',
      );
      const lineIds = new Set((mapping?.config?.lines ?? []).map((line) => line.id));
      for (const field of mapping?.config?.fields ?? []) {
        if (!lineIds.has(field.source))
          keys.add(field.role === 'REQUESTER' ? 'requester' : field.key);
      }
      return [...keys];
    },
    async listWorkflows(_c, { limit, offset, filters: f }) {
      let items = [...t().workflows];
      if (f.search) {
        const needle = unescapeLike(f.search);
        items = items.filter(
          (w) => w.workflowCode.includes(needle) || w.workflowName.toUpperCase().includes(needle),
        );
      }
      if (f.status) items = items.filter((w) => w.isActive === (f.status === 'ACTIVE'));
      items.sort((a, b) => a.workflowName.localeCompare(b.workflowName));
      return { total: items.length, items: items.slice(offset, offset + limit).map(workflowView) };
    },
    async lockWorkflow() {},
    async findWorkflow(_c, workflowId) {
      const w = workflowRow(workflowId);
      return w ? workflowView(w) : null;
    },
    async findWorkflowIdByCode(_c, code) {
      return t().workflows.find((w) => w.workflowCode === code)?.workflowId ?? null;
    },
    async insertWorkflow(_c, { workflowCode, workflowName, description, actorUserId }) {
      if (t().workflows.some((w) => w.workflowCode === workflowCode))
        throw uniqueViolation('ZWF2_UQ_WF_1');
      const at = now();
      const row = {
        workflowId: newId(),
        workflowCode,
        workflowName,
        description,
        isActive: true,
        createdAt: at,
        createdBy: actorUserId,
        updatedAt: at,
        updatedBy: actorUserId,
        rowVersion: 1,
      };
      t().workflows.push(row);
      return row.workflowId;
    },
    async updateWorkflow(_c, workflowId, { workflowName, description, rowVersion, actorUserId }) {
      const w = workflowRow(workflowId);
      if (!w || w.rowVersion !== rowVersion) return false;
      Object.assign(w, {
        workflowName,
        description,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: w.rowVersion + 1,
      });
      return true;
    },
    async countWorkflowRequests(_c, workflowId) {
      const ids = versionsOf(workflowId).map((v) => v.workflowVersionId);
      return t().instances.filter((i) => ids.includes(i.workflowVersionId)).length;
    },
    async deleteWorkflow(_c, workflowId) {
      const w = workflowRow(workflowId);
      if (!w || w.isActive) return false;
      const ids = versionsOf(workflowId).map((v) => v.workflowVersionId);
      t().reviews = t().reviews.filter(
        (r) => !(r.type === 'WORKFLOW' && ids.includes(r.versionId)),
      );
      t().bindings = t().bindings.filter((b) => !ids.includes(b.workflowVersionId));
      t().delegations = t().delegations.filter((d) => d.workflowId !== workflowId);
      for (const v of t().workflowVersions) if (ids.includes(v.clonedFromId)) v.clonedFromId = null;
      t().workflowVersions = t().workflowVersions.filter((v) => !ids.includes(v.workflowVersionId));
      t().workflows = t().workflows.filter((x) => x !== w);
      return true;
    },
    async setWorkflowActive(_c, workflowId, { isActive, rowVersion, actorUserId }) {
      const w = workflowRow(workflowId);
      if (!w || w.rowVersion !== rowVersion) return false;
      Object.assign(w, {
        isActive,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: w.rowVersion + 1,
      });
      return true;
    },
    async listVersions(_c, workflowId) {
      return versionsOf(workflowId)
        .sort((a, b) => b.versionNo - a.versionNo)
        .map(versionView);
    },
    async findVersion(c, versionId) {
      const v = t().workflowVersions.find((x) => x.workflowVersionId === versionId);
      if (!v) return null;
      return {
        ...versionView(v),
        config: structuredClone(v.config),
        bindings: await workflows.listBindings(c, versionId),
      };
    },
    async insertVersion(
      _c,
      {
        workflowId,
        designMode,
        config,
        sha256,
        clonedFromId = null,
        effectiveFrom = null,
        effectiveTo = null,
        actorUserId,
      },
    ) {
      const siblings = versionsOf(workflowId);
      if (siblings.some((v) => OPEN.includes(v.lifecycleState)))
        throw uniqueViolation('ZWF2_UX_WFV_OPEN');
      const at = now();
      const row = {
        workflowVersionId: newId(),
        workflowId,
        versionNo: siblings.reduce((max, v) => Math.max(max, v.versionNo), 0) + 1,
        lifecycleState: 'DRAFT',
        designMode,
        config: structuredClone(config),
        configSha256: sha256,
        clonedFromId,
        effectiveFrom: isoOrNull(effectiveFrom),
        effectiveTo: isoOrNull(effectiveTo),
        createdAt: at,
        createdBy: actorUserId,
        updatedAt: at,
        updatedBy: actorUserId,
        rowVersion: 1,
      };
      t().workflowVersions.push(row);
      return row.workflowVersionId;
    },
    async updateVersion(
      _c,
      versionId,
      { designMode, config, sha256, effectiveFrom, effectiveTo, rowVersion, actorUserId },
    ) {
      const v = t().workflowVersions.find((x) => x.workflowVersionId === versionId);
      if (!v || v.rowVersion !== rowVersion || v.lifecycleState !== 'DRAFT') return false;
      Object.assign(v, {
        designMode,
        config: structuredClone(config),
        configSha256: sha256,
        effectiveFrom: isoOrNull(effectiveFrom),
        effectiveTo: isoOrNull(effectiveTo),
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: v.rowVersion + 1,
      });
      return true;
    },
    async deleteVersion(_c, versionId, { rowVersion }) {
      const v = t().workflowVersions.find((x) => x.workflowVersionId === versionId);
      if (!v || v.rowVersion !== rowVersion || v.lifecycleState !== 'DRAFT') return false;
      t().bindings = t().bindings.filter((b) => b.workflowVersionId !== versionId);
      t().workflowVersions = t().workflowVersions.filter((x) => x !== v);
      return true;
    },
    async listActiveWorkflowEmails() {
      const activeIds = new Set(
        t()
          .workflows.filter((w) => w.isActive)
          .map((w) => w.workflowId),
      );
      const out = [];
      for (const wid of activeIds) {
        const versions = versionsOf(wid)
          .filter((v) => v.lifecycleState !== 'RETIRED')
          .sort((a, b) => {
            const p =
              (a.lifecycleState === 'PUBLISHED' ? 0 : 1) -
              (b.lifecycleState === 'PUBLISHED' ? 0 : 1);
            return p || b.versionNo - a.versionNo;
          });
        if (versions[0]) {
          out.push({
            workflowId: wid,
            workflowVersionId: versions[0].workflowVersionId,
            emails: { ...(versions[0].config?.emails ?? {}) },
            emailOverrides: Array.isArray(versions[0].config?.emailOverrides)
              ? [...versions[0].config.emailOverrides]
              : [],
          });
        }
      }
      return out;
    },
    async applyGlobalEmails(_c, { eventTemplates, resetOverrides = true, actorUserId }) {
      const touched = new Set();
      let updatedVersions = 0;
      const entries = Object.entries(eventTemplates ?? {});
      for (const v of t().workflowVersions.filter((x) => x.lifecycleState !== 'RETIRED')) {
        const existingOverrides = Array.isArray(v.config?.emailOverrides)
          ? v.config.emailOverrides
          : [];
        const nextOverrides = resetOverrides
          ? existingOverrides.filter((event) => !Object.hasOwn(eventTemplates, event))
          : existingOverrides;
        const nextEmails = { ...(v.config?.emails ?? {}) };
        let changed = nextOverrides.length !== existingOverrides.length;
        for (const [eventCode, templateCode] of entries) {
          if (!nextOverrides.includes(eventCode) && nextEmails[eventCode] !== templateCode) {
            nextEmails[eventCode] = templateCode;
            changed = true;
          }
        }
        if (!changed && Object.prototype.hasOwnProperty.call(v.config ?? {}, 'emailOverrides'))
          continue;
        v.config = { ...v.config, emails: nextEmails, emailOverrides: nextOverrides };
        v.configSha256 = sha256(v.config);
        v.updatedAt = now();
        v.updatedBy = actorUserId;
        v.rowVersion += 1;
        updatedVersions += 1;
        touched.add(v.workflowId);
      }
      return { updatedVersions, updatedWorkflows: touched.size };
    },
    async listBindings(_c, versionId) {
      return t()
        .bindings.filter((b) => b.workflowVersionId === versionId)
        .map(bindingView);
    },
    async replaceBindings(_c, versionId, bindings, { actorUserId }) {
      t().bindings = t().bindings.filter((b) => b.workflowVersionId !== versionId);
      for (const b of bindings) {
        if (
          t().bindings.some(
            (x) =>
              x.workflowVersionId === versionId &&
              x.formId === b.formId &&
              x.eventCode === b.eventCode &&
              x.scopeKey === b.scopeKey,
          )
        ) {
          throw uniqueViolation('ZWF2_UQ_BIND_1');
        }
        t().bindings.push({
          bindingId: newId(),
          workflowVersionId: versionId,
          formId: b.formId,
          eventCode: b.eventCode,
          scopeKey: b.scopeKey,
          fieldMap: structuredClone(b.fieldMap),
          mappingId: null,
          createdBy: actorUserId,
        });
      }
    },
    async pinBindingMappings(_c, versionId) {
      for (const b of t().bindings.filter((x) => x.workflowVersionId === versionId)) {
        b.mappingId =
          t().mappings.find((m) => m.formId === b.formId && m.lifecycleState === 'PUBLISHED')
            ?.mappingId ?? null;
      }
    },
    async publishedBindingsForForms(_c, formIds) {
      return t()
        .bindings.filter((b) => formIds.includes(b.formId))
        .map((b) => ({
          b,
          v: t().workflowVersions.find((x) => x.workflowVersionId === b.workflowVersionId),
        }))
        .filter(({ v }) => v?.lifecycleState === 'PUBLISHED')
        .map(({ b, v }) => ({
          ...bindingView(b),
          workflowId: v.workflowId,
          workflowName: workflowRow(v.workflowId).workflowName,
          workflowVersionId: v.workflowVersionId,
          versionNo: v.versionNo,
          effectiveFrom: v.effectiveFrom ?? null,
          effectiveTo: v.effectiveTo ?? null,
          config: structuredClone(v.config),
        }));
    },
  });

  // --- people and roles ------------------------------------------------------------------------------
  // addPerson({ employeeNumber, fullName, hasAccount, current }), addRole({ roleCode, roleName, memberCount })
  const directoryState = { people: [], roles: [], lookupTypes: new Set() };
  const personView = (p) => ({
    employeeNumber: p.employeeNumber,
    fullName: p.fullName,
    jobTitle: p.jobTitle ?? null,
    department: p.department ?? null,
    division: p.division ?? null,
    hasAccount: p.hasAccount !== undefined ? p.hasAccount : Boolean(p.userId),
  });
  const directory = instrumentAll({
    async searchCurrentEmployees(_c, { search, limit }) {
      return directoryState.people
        .filter(
          (p) =>
            p.current !== false &&
            (p.employeeNumber === search ||
              p.fullName.toUpperCase().includes(search.toUpperCase())),
        )
        .slice(0, limit)
        .map(personView);
    },
    async findEmployees(_c, numbers) {
      return directoryState.people
        .filter((p) => p.current !== false && numbers.includes(p.employeeNumber))
        .map(personView);
    },
    async listRoles() {
      return directoryState.roles.map((r) => ({
        roleCode: r.roleCode,
        roleName: r.roleName,
        memberCount: r.memberCount ?? 1,
      }));
    },
    async existingLookupTypes(_c, types) {
      return types.filter((type) => directoryState.lookupTypes.has(type));
    },
    async existingLookupEntries(_c, entries) {
      return entries.filter(({ lookupType, lookupCode }) =>
        (lookupLists.get(lookupType) ?? []).some(
          (entry) => String(entry.code) === String(lookupCode),
        ),
      );
    },
  });

  // --- approver resolution ---------------------------------------------------------------------------
  // People added with addPerson({ employeeNumber, fullName, personId, supervisorPersonId, email,
  // userId, roles: [roleCode], roleUnits: { roleCode: ['AAP'] }, current }); lists with addLookupList(type, [{ code, meaning, description }]).
  const lookupLists = new Map();
  const resolvedPerson = (p) => ({
    employeeNumber: p.employeeNumber,
    fullName: p.fullName ?? null,
    email: p.email ?? null,
    jobTitle: p.jobTitle ?? null,
    department: p.department ?? null,
    personId: p.personId ?? null,
    supervisorPersonId: p.supervisorPersonId ?? null,
    userId: p.userId ?? null,
  });
  const currentPeople = () => directoryState.people.filter((p) => p.current !== false);
  const resolver = instrumentAll({
    async employeesByNumber(_c, number) {
      return currentPeople()
        .filter((p) => p.employeeNumber === String(number))
        .map(resolvedPerson);
    },
    async employeesByCreatorIdentity(_c, creatorIdentity) {
      const identity = String(creatorIdentity);
      return currentPeople()
        .filter((p) =>
          [p.employeeNumber, p.userId, p.masterUserId]
            .filter((value) => value !== null && value !== undefined)
            .some((value) => String(value) === identity),
        )
        .map(resolvedPerson);
    },
    async employeesByPersonId(_c, personId) {
      return currentPeople()
        .filter((p) => p.personId === personId)
        .map(resolvedPerson);
    },
    async supervisorLine(_c, personId) {
      const line = new Set();
      for (let next = personId; next !== null && next !== undefined && !line.has(next);) {
        const person = currentPeople().find((p) => p.personId === next);
        if (!person) break;
        line.add(next);
        next = person.supervisorPersonId;
      }
      return currentPeople()
        .filter((p) => line.has(p.personId))
        .map(resolvedPerson);
    },
    async roleMembers(_c, roleCode) {
      return currentPeople()
        .filter((p) => p.userId && (p.roles ?? []).includes(roleCode))
        .map((p) => ({ ...resolvedPerson(p), businessUnits: p.roleUnits?.[roleCode] ?? null }));
    },
    async lookupListEntries(_c, lookupType, lookupCode = null) {
      return (lookupLists.get(lookupType) ?? [])
        .filter(
          (entry) =>
            lookupCode === null ||
            lookupCode === undefined ||
            String(entry.code) === String(lookupCode),
        )
        .map((entry) => {
          const byNumber = currentPeople().filter((p) => p.employeeNumber === entry.meaning);
          const byEmail = byNumber.length
            ? []
            : currentPeople().filter(
                (p) =>
                  p.email &&
                  entry.description &&
                  p.email.toLowerCase() === entry.description.toLowerCase(),
              );
          const people = (byNumber.length ? byNumber : byEmail).map(resolvedPerson);
          return {
            code: entry.code,
            label: entry.meaning || entry.description,
            matchedBy: byNumber.length ? 'EMPLOYEE_NUMBER' : byEmail.length ? 'EMAIL' : null,
            people,
          };
        });
    },
  });

  // --- email templates --------------------------------------------------------------------------------
  const templateRow = (id) => t().templates.find((x) => x.templateId === id);
  const templateVersionsOf = (templateId) =>
    t().templateVersions.filter((v) => v.templateId === templateId);
  const templateView = (x) => {
    const list = templateVersionsOf(x.templateId);
    const latest = [...list].sort((a, b) => b.versionNo - a.versionNo)[0];
    return {
      templateId: x.templateId,
      templateCode: x.templateCode,
      templateName: x.templateName,
      eventCode: x.eventCode,
      description: x.description,
      isActive: x.isActive,
      publishedVersionNo: list.find((v) => v.lifecycleState === 'PUBLISHED')?.versionNo ?? null,
      latestVersionNo: latest?.versionNo ?? null,
      latestState: latest?.lifecycleState ?? null,
      rowVersion: x.rowVersion,
      createdAt: x.createdAt.toISOString(),
      createdBy: x.createdBy,
      updatedAt: x.updatedAt.toISOString(),
      updatedBy: x.updatedBy,
      updatedByName: userName(x.updatedBy),
    };
  };
  const templateVersionView = (v) => ({
    templateVersionId: v.templateVersionId,
    templateId: v.templateId,
    versionNo: v.versionNo,
    lifecycleState: v.lifecycleState,
    configSha256: v.configSha256,
    submittedAt: stamp(v.submittedAt),
    submittedBy: v.submittedBy ?? null,
    submittedByName: userName(v.submittedBy),
    publishedAt: stamp(v.publishedAt),
    publishedByName: userName(v.publishedBy),
    retiredAt: stamp(v.retiredAt),
    createdAt: v.createdAt.toISOString(),
    createdBy: v.createdBy,
    createdByName: userName(v.createdBy),
    updatedAt: v.updatedAt.toISOString(),
    updatedByName: userName(v.updatedBy),
    rowVersion: v.rowVersion,
  });
  const templates = instrumentAll({
    async listTemplates(_c, { limit, offset, filters: f }) {
      let items = [...t().templates];
      if (f.search) {
        const needle = unescapeLike(f.search);
        items = items.filter(
          (x) => x.templateCode.includes(needle) || x.templateName.toUpperCase().includes(needle),
        );
      }
      if (f.eventCode) items = items.filter((x) => x.eventCode === f.eventCode);
      if (f.status) items = items.filter((x) => x.isActive === (f.status === 'ACTIVE'));
      return { total: items.length, items: items.slice(offset, offset + limit).map(templateView) };
    },
    async findTemplate(_c, templateId) {
      const x = templateRow(templateId);
      return x ? templateView(x) : null;
    },
    async findTemplateByCode(_c, code) {
      const x = t().templates.find((y) => y.templateCode === code);
      return x ? templateView(x) : null;
    },
    async insertTemplate(_c, { templateCode, templateName, eventCode, description, actorUserId }) {
      if (t().templates.some((x) => x.templateCode === templateCode))
        throw uniqueViolation('ZWF2_UQ_TPL_1');
      const at = now();
      const row = {
        templateId: newId(),
        templateCode,
        templateName,
        eventCode,
        description,
        isActive: true,
        createdAt: at,
        createdBy: actorUserId,
        updatedAt: at,
        updatedBy: actorUserId,
        rowVersion: 1,
      };
      t().templates.push(row);
      return row.templateId;
    },
    async updateTemplate(_c, templateId, { templateName, description, rowVersion, actorUserId }) {
      const x = templateRow(templateId);
      if (!x || x.rowVersion !== rowVersion) return false;
      Object.assign(x, {
        templateName,
        description,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: x.rowVersion + 1,
      });
      return true;
    },
    async setTemplateActive(_c, templateId, { isActive, rowVersion, actorUserId }) {
      const x = templateRow(templateId);
      if (!x || x.rowVersion !== rowVersion) return false;
      Object.assign(x, {
        isActive,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: x.rowVersion + 1,
      });
      return true;
    },
    async deleteTemplate(_c, templateId) {
      const x = templateRow(templateId);
      if (!x || x.isActive) return false;
      t().templateVersions = t().templateVersions.filter((v) => v.templateId !== templateId);
      t().templates = t().templates.filter((y) => y !== x);
      return true;
    },
    async listVersions(_c, templateId) {
      return templateVersionsOf(templateId)
        .sort((a, b) => b.versionNo - a.versionNo)
        .map(templateVersionView);
    },
    async findVersion(_c, versionId) {
      const v = t().templateVersions.find((x) => x.templateVersionId === versionId);
      return v ? { ...templateVersionView(v), config: structuredClone(v.config) } : null;
    },
    async findPublishedByCode(_c, templateCode) {
      const x = t().templates.find((y) => y.templateCode === templateCode);
      const v = x && templateVersionsOf(x.templateId).find((y) => y.lifecycleState === 'PUBLISHED');
      return v
        ? {
            ...templateVersionView(v),
            templateCode,
            eventCode: x.eventCode,
            isActive: x.isActive,
            config: structuredClone(v.config),
          }
        : null;
    },
    async findPublishedVersionsByCodes(_c, templateCodes) {
      const out = new Map();
      for (const templateCode of templateCodes) {
        const x = t().templates.find((y) => y.templateCode === templateCode);
        const v =
          x && templateVersionsOf(x.templateId).find((y) => y.lifecycleState === 'PUBLISHED');
        if (v)
          out.set(templateCode, { templateVersionId: v.templateVersionId, isActive: x.isActive });
      }
      return out;
    },
    async findPublishedTemplates() {
      const items = [];
      for (const x of t().templates.filter((tpl) => tpl.isActive)) {
        const v = templateVersionsOf(x.templateId).find((y) => y.lifecycleState === 'PUBLISHED');
        if (v) {
          items.push({
            ...templateVersionView(v),
            templateCode: x.templateCode,
            templateName: x.templateName,
            eventCode: x.eventCode,
            isActive: x.isActive,
            config: structuredClone(v.config),
          });
        }
      }
      return items.sort(
        (a, b) =>
          Date.parse(b.publishedAt || b.updatedAt || 0) -
            Date.parse(a.publishedAt || a.updatedAt || 0) || b.versionNo - a.versionNo,
      );
    },
    async findGlobalByEvent(_c, eventCode) {
      const published = await templates.findPublishedTemplates(_c);
      return (
        published.find((item) => item.eventCode === eventCode && item.config?.isGlobal === true) ??
        null
      );
    },
    async findGlobalVersions(_c) {
      return new Map(
        [...(await templates.findGlobalPublishedByEvents(_c))].map(([event, item]) => [
          event,
          {
            templateCode: item.templateCode,
            templateVersionId: item.templateVersionId,
            isActive: true,
          },
        ]),
      );
    },
    async findGlobalPublishedByEvents(_c) {
      const published = await templates.findPublishedTemplates(_c);
      const map = new Map();
      for (const item of published) {
        if (item.config?.isGlobal === true && !map.has(item.eventCode)) {
          map.set(item.eventCode, item);
        }
      }
      return map;
    },
    async insertVersion(_c, { templateId, config, sha256, actorUserId }) {
      const siblings = templateVersionsOf(templateId);
      if (siblings.some((v) => OPEN.includes(v.lifecycleState)))
        throw uniqueViolation('ZWF2_UX_TPLV_OPEN');
      const at = now();
      const row = {
        templateVersionId: newId(),
        templateId,
        versionNo: siblings.reduce((max, v) => Math.max(max, v.versionNo), 0) + 1,
        lifecycleState: 'DRAFT',
        config: structuredClone(config),
        configSha256: sha256,
        createdAt: at,
        createdBy: actorUserId,
        updatedAt: at,
        updatedBy: actorUserId,
        rowVersion: 1,
      };
      t().templateVersions.push(row);
      return row.templateVersionId;
    },
    async updateVersion(_c, versionId, { config, sha256, rowVersion, actorUserId }) {
      const v = t().templateVersions.find((x) => x.templateVersionId === versionId);
      if (!v || v.rowVersion !== rowVersion || v.lifecycleState !== 'DRAFT') return false;
      Object.assign(v, {
        config: structuredClone(config),
        configSha256: sha256,
        updatedAt: now(),
        updatedBy: actorUserId,
        rowVersion: v.rowVersion + 1,
      });
      return true;
    },
    async deleteVersion(_c, versionId, { rowVersion }) {
      const v = t().templateVersions.find((x) => x.templateVersionId === versionId);
      if (!v || v.rowVersion !== rowVersion || v.lifecycleState !== 'DRAFT') return false;
      t().templateVersions = t().templateVersions.filter((x) => x !== v);
      return true;
    },
    async userEmail(_c, userId) {
      const number = store.state.users?.find((u) => u.userId === userId)?.employeeNumber;
      return number ? `user.${number}@example.com` : null;
    },
    async userEmails(_c, userIds) {
      const found = new Map();
      for (const userId of userIds) {
        const number = store.state.users?.find((u) => u.userId === userId)?.employeeNumber;
        if (number) found.set(String(userId), `user.${number}@example.com`);
      }
      return found;
    },
  });

  // --- delegations (M5) -------------------------------------------------------------------------
  const ms = (v) => (v instanceof Date ? v.getTime() : Date.parse(v));
  const phaseOf = (d) =>
    d.status === 'REVOKED'
      ? 'REVOKED'
      : ms(d.endAt) <= Date.now()
        ? 'EXPIRED'
        : ms(d.startAt) > Date.now()
          ? 'UPCOMING'
          : 'ACTIVE';
  const delegationView = (d) => ({
    ...structuredClone(d),
    delegatorName: userName(d.delegatorUserId),
    delegateName: userName(d.delegateUserId),
    createdByName: userName(d.createdBy),
    revokedByName: d.revokedBy ? userName(d.revokedBy) : null,
    formName: t().forms.find((f) => f.formId === d.formId)?.formName ?? null,
    workflowName: t().workflows.find((w) => w.workflowId === d.workflowId)?.workflowName ?? null,
    phase: phaseOf(d),
  });
  const accounts = () =>
    (store.state.users ?? [])
      .filter((u) => u.accountStatus === 'ACTIVE')
      .map((u) => ({
        u,
        e: store.state.employees.find((e) => e.employeeNumber === u.employeeNumber),
      }))
      .filter(({ e }) => e && e.currentEmployeeFlag !== 'N')
      .map(({ u, e }) => ({
        userId: u.userId,
        employeeNumber: u.employeeNumber,
        fullName: e.fullName ?? null,
        jobTitle: e.jobTitle ?? null,
        department: e.department ?? null,
      }));
  const delegations = instrumentAll({
    async lockForChange() {},
    async listDelegations(_c, { limit, offset, filters }) {
      let items = t().delegations.map(delegationView);
      if (filters.delegatorUserId)
        items = items.filter((d) => d.delegatorUserId === filters.delegatorUserId);
      if (filters.delegateUserId)
        items = items.filter((d) => d.delegateUserId === filters.delegateUserId);
      if (filters.phase) items = items.filter((d) => d.phase === filters.phase);
      if (filters.search) {
        const text = unescapeLike(filters.search);
        items = items.filter((d) =>
          [d.delegatorName, d.delegateName].some((n) => (n ?? '').toUpperCase().includes(text)),
        );
      }
      const rank = { ACTIVE: 0, UPCOMING: 1 };
      items.sort(
        (a, b) => (rank[a.phase] ?? 2) - (rank[b.phase] ?? 2) || ms(b.endAt) - ms(a.endAt),
      );
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
    async findDelegation(_c, delegationId) {
      const d = t().delegations.find((x) => x.delegationId === delegationId);
      return d ? delegationView(d) : null;
    },
    async liveDelegations() {
      return t()
        .delegations.filter((d) => d.status === 'ACTIVE' && ms(d.endAt) > Date.now())
        .map(delegationView);
    },
    async workflowFormPairs() {
      return t().bindings.map((b) => ({
        formId: b.formId,
        workflowId: t().workflowVersions.find((v) => v.workflowVersionId === b.workflowVersionId)
          ?.workflowId,
      }));
    },
    async insertDelegation(_c, rule) {
      if (rule.delegatorUserId === rule.delegateUserId)
        throw oraError(2290, 'ORA-02290: check constraint (XXZP.ZWF2_CK_DLG_1) violated');
      const at = now();
      const row = {
        delegationId: newId(),
        delegatorUserId: rule.delegatorUserId,
        delegateUserId: rule.delegateUserId,
        scopeType: rule.scopeType,
        formId: rule.formId ?? null,
        workflowId: rule.workflowId ?? null,
        allowedActions: [...rule.allowedActions],
        startAt: new Date(rule.startAt).toISOString(),
        endAt: new Date(rule.endAt).toISOString(),
        reason: rule.reason ?? null,
        status: 'ACTIVE',
        revokedAt: null,
        revokedBy: null,
        revokeReason: null,
        createdAt: at.toISOString(),
        createdBy: rule.actorUserId,
        updatedAt: at.toISOString(),
        updatedBy: rule.actorUserId,
        rowVersion: 1,
      };
      t().delegations.push(row);
      return row.delegationId;
    },
    async updateDelegation(_c, delegationId, rule) {
      const d = t().delegations.find((x) => x.delegationId === delegationId);
      if (!d || d.rowVersion !== rule.rowVersion || d.status !== 'ACTIVE') return false;
      Object.assign(d, {
        delegateUserId: rule.delegateUserId,
        scopeType: rule.scopeType,
        formId: rule.formId ?? null,
        workflowId: rule.workflowId ?? null,
        allowedActions: [...rule.allowedActions],
        startAt: new Date(rule.startAt).toISOString(),
        endAt: new Date(rule.endAt).toISOString(),
        reason: rule.reason ?? null,
        updatedAt: now().toISOString(),
        updatedBy: rule.actorUserId,
        rowVersion: d.rowVersion + 1,
      });
      return true;
    },
    async revokeDelegation(_c, delegationId, { reason, rowVersion, actorUserId }) {
      const d = t().delegations.find((x) => x.delegationId === delegationId);
      if (!d || d.rowVersion !== rowVersion || d.status !== 'ACTIVE') return false;
      Object.assign(d, {
        status: 'REVOKED',
        revokedAt: now().toISOString(),
        revokedBy: actorUserId,
        revokeReason: reason ?? null,
        updatedAt: now().toISOString(),
        updatedBy: actorUserId,
        rowVersion: d.rowVersion + 1,
      });
      return true;
    },
    async searchAccounts(_c, { search, limit }) {
      const text = search.toUpperCase();
      return accounts()
        .filter(
          (a) => a.employeeNumber === search || (a.fullName ?? '').toUpperCase().includes(text),
        )
        .slice(0, limit);
    },
    async findAccount(_c, userId) {
      return accounts().find((a) => a.userId === userId) ?? null;
    },
    async scopeOptions() {
      return {
        forms: t()
          .forms.filter((f) => f.isActive)
          .map((f) => ({ formId: f.formId, formCode: f.formCode, formName: f.formName })),
        workflows: t()
          .workflows.filter((w) => w.isActive)
          .map((w) => ({
            workflowId: w.workflowId,
            workflowCode: w.workflowCode,
            workflowName: w.workflowName,
          })),
      };
    },
  });

  // --- runtime (E1) ------------------------------------------------------------------------------
  const RUNNING = ['IN_PROCESS', 'RETURNED'];
  const iso = (v) => (v ? new Date(v).toISOString() : null);
  const requestView = (i) => {
    const form = t().forms.find((f) => f.formId === i.formId);
    return {
      instanceId: i.instanceId,
      formId: i.formId,
      formCode: form?.formCode ?? null,
      formName: form?.formName ?? null,
      detailRoute: form?.detailRoute ?? null,
      cycleNo: i.cycleNo,
      eventCode: i.eventCode,
      status: i.status,
      previousInstanceId: i.previousInstanceId ?? null,
      workflowVersionId: i.workflowVersionId,
      mappingId: i.mappingId,
      routeId: i.routeId,
      currentStageNo: i.currentStageNo ?? null,
      reference: i.reference ?? null,
      recordKey: JSON.parse(i.keyJson),
      requesterUserId: i.requesterUserId ?? null,
      requesterNumber: i.requesterNumber ?? null,
      requesterName: i.requesterUserId ? userName(i.requesterUserId) : null,
      submittedAt: iso(i.at),
      submittedBy: i.submittedBy,
      submittedByName: userName(i.submittedBy),
      completedAt: i.completedAt ?? null,
      rowVersion: i.rowVersion,
      snapshot: structuredClone(i.snapshot),
    };
  };
  const summaryOf = (instanceId) => {
    const summary = requestView(t().instances.find((x) => x.instanceId === instanceId));
    delete summary.snapshot;
    const current = t().stages.find(
      (x) => x.instanceId === instanceId && x.stageNo === summary.currentStageNo,
    );
    return { ...summary, currentLevel: current?.levelName ?? null };
  };
  const rfiView = (r) => ({
    rfiId: r.rfiId,
    instanceId: r.instanceId,
    taskId: r.taskId,
    askedByUserId: r.askedByUserId,
    askedByName: userName(r.askedByUserId),
    askedToUserId: r.askedToUserId,
    askedToName: userName(r.askedToUserId),
    question: r.question,
    answer: r.answer ?? null,
    status: r.status,
    askedAt: r.askedAt ?? null,
    answeredAt: r.answeredAt ?? null,
    answeredBy: r.answeredBy ?? null,
    rowVersion: r.rowVersion,
  });
  const rfiListOf = (match, { limit, offset }) => {
    const items = t()
      .rfis.filter((r) => r.rfiId && r.status === 'OPEN' && match(r))
      .map((r) => ({
        ...summaryOf(r.instanceId),
        rfiId: r.rfiId,
        askedAt: r.askedAt,
        question: r.question,
        askedByName: userName(r.askedByUserId),
        askedToName: userName(r.askedToUserId),
      }));
    return { total: items.length, items: items.slice(offset, offset + limit) };
  };
  const taskView = (x) => ({
    ...structuredClone(x),
    originalName: userName(x.originalUserId),
    holderName: userName(x.holderUserId),
    onBehalfOfUserId: x.onBehalfOfUserId ?? null,
    completedBy: x.completedBy ?? null,
  });
  const runtime = instrumentAll({
    async listCycles(_c, formId, keyHash) {
      return t()
        .instances.filter((i) => i.formId === formId && i.keyHash === keyHash)
        .sort((a, b) => b.cycleNo - a.cycleNo)
        .map((i) => ({
          instanceId: i.instanceId,
          cycleNo: i.cycleNo,
          status: i.status,
          eventCode: i.eventCode,
        }));
    },
    async insertInstance(_c, i) {
      // ZWF2_UX_INS_ACTIVE and ZWF2_UQ_INS_1.
      if (
        t().instances.some(
          (x) => x.formId === i.formId && x.keyHash === i.keyHash && RUNNING.includes(x.status),
        )
      )
        throw uniqueViolation('ZWF2_UX_INS_ACTIVE');
      if (
        t().instances.some(
          (x) => x.formId === i.formId && x.keyHash === i.keyHash && x.cycleNo === i.cycleNo,
        )
      )
        throw uniqueViolation('ZWF2_UQ_INS_1');
      const row = {
        ...structuredClone(i),
        instanceId: newId(),
        status: 'IN_PROCESS',
        rowVersion: 1,
      };
      t().instances.push(row);
      return row.instanceId;
    },
    async insertStage(_c, stage) {
      const row = { iterationNo: 1, ...structuredClone(stage), stageId: newId(), rowVersion: 1 };
      t().stages.push(row);
      return row.stageId;
    },
    async insertTask(_c, task) {
      if (
        t().tasks.some(
          (x) =>
            x.status === 'OPEN' &&
            x.stageId === task.stageId &&
            x.originalUserId === task.originalUserId,
        )
      )
        throw uniqueViolation('ZWF2_UX_TSK_OPEN');
      const row = {
        ...structuredClone(task),
        taskId: newId(),
        status: 'OPEN',
        outcome: null,
        completedAt: null,
        rowVersion: 1,
      };
      t().tasks.push(row);
      return row.taskId;
    },
    async insertFyi(_c, fyi) {
      if (
        t().fyis.some((x) => x.stageId === fyi.stageId && x.employeeNumber === fyi.employeeNumber)
      )
        throw uniqueViolation('ZWF2_UQ_FYI_1');
      t().fyis.push({ ...structuredClone(fyi), fyiId: newId() });
    },
    async insertAction(_c, action) {
      t().actions.push({ ...structuredClone(action), actionId: newId() });
    },
    async insertActions(_c, actions) {
      for (const action of actions)
        t().actions.push({ ...structuredClone(action), actionId: newId() });
    },
    async insertNotification(_c, notification) {
      if (t().notifications.some((x) => x.dedupeKey === notification.dedupeKey))
        throw uniqueViolation('ZWF2_UQ_NTF_1');
      const row = {
        ...structuredClone(notification),
        notificationId: newId(),
        readAt: null,
      };
      t().notifications.push(row);
      return row.notificationId;
    },
    async insertException(_c, e) {
      const row = {
        ...structuredClone(e),
        exceptionId: newId(),
        status: 'OPEN',
        createdAt: now().toISOString(),
      };
      t().exceptions.push(row);
      return row.exceptionId;
    },
    async recordTimeline(_c, formId, keyHash) {
      return t()
        .instances.filter((i) => i.formId === formId && i.keyHash === keyHash)
        .sort((a, b) => a.cycleNo - b.cycleNo)
        .map((i) => ({
          instanceId: i.instanceId,
          cycleNo: i.cycleNo,
          eventCode: i.eventCode,
          status: i.status,
          previousInstanceId: i.previousInstanceId ?? null,
          workflowVersionId: i.workflowVersionId,
          mappingId: i.mappingId,
          routeId: i.routeId,
          currentStageNo: i.currentStageNo ?? null,
          reference: i.reference ?? null,
          requesterUserId: i.requesterUserId ?? null,
          requesterNumber: i.requesterNumber ?? null,
          submittedAt: iso(i.at),
          submittedBy: i.submittedBy,
          submittedByName: userName(i.submittedBy),
          completedAt: null,
          snapshot: structuredClone(i.snapshot),
          openRfi:
            t()
              .rfis.filter((x) => x.instanceId === i.instanceId && x.status === 'OPEN')
              .map(rfiView)[0] ?? null,
          stages: t()
            .stages.filter((x) => x.instanceId === i.instanceId)
            .sort((a, b) => a.stageNo - b.stageNo)
            .map((x) => ({ ...structuredClone(x) })),
          tasks: t()
            .tasks.filter((x) => x.instanceId === i.instanceId)
            .map((x) => ({ ...structuredClone(x), holderName: userName(x.holderUserId) })),
          actions: t()
            .actions.filter((x) => x.instanceId === i.instanceId)
            .map((x) => ({
              ...structuredClone(x),
              actorName: x.actorUserId ? userName(x.actorUserId) : null,
            })),
        }));
    },
    async findRequest(_c, instanceId) {
      const i = t().instances.find((x) => x.instanceId === instanceId);
      return i ? requestView(i) : null;
    },
    async listStages(_c, instanceId) {
      return t()
        .stages.filter((x) => x.instanceId === instanceId)
        .sort((a, b) => a.stageNo - b.stageNo)
        .map((x) => structuredClone(x));
    },
    async listTasks(_c, instanceId) {
      return t()
        .tasks.filter((x) => x.instanceId === instanceId)
        .map(taskView);
    },
    async lockRequestOfTask(_c, taskId) {
      const task = t().tasks.find((x) => x.taskId === String(taskId));
      const i = task && t().instances.find((x) => x.instanceId === task.instanceId);
      return i ? requestView(i) : null;
    },
    async findProgress(_c, instanceId) {
      const of = (list) => list.filter((x) => x.instanceId === instanceId);
      return {
        stages: of(t().stages)
          .sort((a, b) => a.stageNo - b.stageNo)
          .map((x) => structuredClone(x)),
        tasks: of(t().tasks).map(taskView),
        openRfis: of(t().rfis ?? []).filter((r) => r.status === 'OPEN').length,
      };
    },
    async findTask(_c, taskId) {
      const task = t().tasks.find((x) => x.taskId === taskId);
      return task ? taskView(task) : null;
    },
    async listActions(_c, instanceId) {
      return t()
        .actions.filter((x) => x.instanceId === instanceId)
        .map((a) => ({
          ...structuredClone(a),
          actorName: a.actorUserId ? userName(a.actorUserId) : null,
          toName: a.toUserId ? userName(a.toUserId) : null,
          actedAt: a.at,
        }));
    },
    async completeTask(_c, taskId, { outcome, actorUserId, rowVersion, at }) {
      const task = t().tasks.find((x) => x.taskId === taskId);
      if (!task || task.status !== 'OPEN' || task.rowVersion !== rowVersion) return false;
      Object.assign(task, {
        status: 'COMPLETED',
        outcome,
        completedAt: at,
        completedBy: actorUserId,
        rowVersion: task.rowVersion + 1,
      });
      return true;
    },
    async closeOpenTasks(_c, { instanceId, stageId = null, at }) {
      let n = 0;
      for (const task of t().tasks) {
        if (
          task.instanceId === instanceId &&
          task.status === 'OPEN' &&
          (!stageId || task.stageId === stageId)
        ) {
          Object.assign(task, {
            status: 'CANCELLED',
            outcome: 'CLOSED',
            completedAt: at,
            rowVersion: task.rowVersion + 1,
          });
          n += 1;
        }
      }
      return n;
    },
    async updateStage(_c, stageId, { status, activatedAt, completedAt }) {
      const stage = t().stages.find((x) => x.stageId === stageId);
      Object.assign(stage, {
        status,
        activatedAt: activatedAt ?? stage.activatedAt ?? null,
        completedAt: completedAt ?? stage.completedAt ?? null,
        rowVersion: (stage.rowVersion ?? 1) + 1,
      });
    },
    async cancelPendingStages(_c, instanceId, at) {
      for (const stage of t().stages) {
        if (stage.instanceId === instanceId && stage.status === 'PENDING')
          Object.assign(stage, { status: 'CANCELLED', completedAt: at });
      }
    },
    async updateRequest(_c, instanceId, { status, currentStageNo, completedAt }) {
      const i = t().instances.find((x) => x.instanceId === instanceId);
      Object.assign(i, {
        status,
        currentStageNo: currentStageNo ?? null,
        completedAt: completedAt ?? i.completedAt ?? null,
        rowVersion: i.rowVersion + 1,
      });
    },
    async countOpenRfis(_c, instanceId) {
      return (t().rfis ?? []).filter((r) => r.instanceId === instanceId && r.status === 'OPEN')
        .length;
    },
    async latestCycles(_c, { formCode, keyHashes }) {
      const formId = t().forms.find((form) => form.formCode === formCode)?.formId;
      return keyHashes.flatMap((keyHash) => {
        const [i] = t()
          .instances.filter((x) => x.formId === formId && x.keyHash === keyHash)
          .sort((a, b) => b.cycleNo - a.cycleNo);
        if (!i) return [];
        const stage = t().stages.find(
          (x) => x.instanceId === i.instanceId && x.stageNo === i.currentStageNo,
        );
        const holders = t()
          .tasks.filter((x) => x.instanceId === i.instanceId && x.status === 'OPEN')
          .map((x) => userName(x.holderUserId));
        return [
          {
            recordKey: JSON.parse(i.keyJson),
            instanceId: i.instanceId,
            cycleNo: i.cycleNo,
            status: i.status,
            rowVersion: i.rowVersion,
            submittedAt: iso(i.at),
            completedAt: i.completedAt ?? null,
            levelName: stage?.levelName ?? null,
            waitingOn: [...new Set(holders)],
            waitingSince: i.status === 'IN_PROCESS' ? (stage?.activatedAt ?? null) : null,
          },
        ];
      });
    },
    async listFormTasksFor(_c, { formCode, userId }) {
      const formId = t().forms.find((form) => form.formCode === formCode)?.formId;
      return t()
        .tasks.filter((x) => x.holderUserId === userId && x.status === 'OPEN')
        .flatMap((x) => {
          const i = t().instances.find((item) => item.instanceId === x.instanceId);
          if (i.formId !== formId || i.status !== 'IN_PROCESS') return [];
          const stage = t().stages.find((item) => item.stageId === x.stageId);
          return [
            {
              taskId: x.taskId,
              rowVersion: x.rowVersion,
              instanceId: i.instanceId,
              recordKey: JSON.parse(i.keyJson),
              levelName: stage.levelName,
              isLast: !t().stages.some(
                (n) =>
                  n.instanceId === i.instanceId &&
                  n.stageNo > stage.stageNo &&
                  n.status === 'PENDING',
              ),
              assignedAt: x.assignedAt,
              dueAt: x.dueAt ?? null,
            },
          ];
        });
    },
    async isRecordParticipant(c, { formId, formCode, keyHash, userId }) {
      const id = formId ?? t().forms.find((form) => form.formCode === formCode)?.formId;
      for (const i of t().instances.filter((x) => x.formId === id && x.keyHash === keyHash)) {
        if (await runtime.isParticipant(c, i.instanceId, userId)) return true;
      }
      return false;
    },
    async isParticipant(_c, instanceId, userId) {
      const i = t().instances.find((x) => x.instanceId === instanceId);
      return Boolean(
        i &&
        (i.requesterUserId === userId ||
          i.submittedBy === userId ||
          t().tasks.some(
            (x) =>
              x.instanceId === instanceId &&
              [x.holderUserId, x.originalUserId, x.onBehalfOfUserId].includes(userId),
          ) ||
          t().fyis.some((x) => x.instanceId === instanceId && x.userId === userId) ||
          t().rfis.some(
            (x) =>
              x.instanceId === instanceId && [x.askedToUserId, x.askedByUserId].includes(userId),
          )),
      );
    },
    async listOpenTasksFor(_c, userId, { limit, offset }) {
      const items = t()
        .tasks.filter((x) => x.holderUserId === userId && x.status === 'OPEN')
        .map((x) => ({
          ...summaryOf(x.instanceId),
          taskId: x.taskId,
          assignedAt: x.assignedAt,
          dueAt: x.dueAt ?? null,
          onBehalfOfName: null,
        }));
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
    async listRequestsBy(_c, userId, { limit, offset }) {
      const items = t()
        .instances.filter((i) => i.requesterUserId === userId || i.submittedBy === userId)
        .reverse()
        .map((i) => summaryOf(i.instanceId));
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
    async listFyiFor(_c, userId, { limit, offset }) {
      const items = t()
        .fyis.filter((y) => y.userId === userId)
        .reverse()
        .map((y) => ({
          ...summaryOf(y.instanceId),
          fyiId: y.fyiId,
          informedAt: y.at,
          readAt: y.readAt ?? null,
          fyiLevel: t().stages.find((x) => x.stageId === y.stageId)?.levelName ?? null,
        }));
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
    async listDecidedBy(_c, userId, { limit, offset }) {
      const items = t()
        .tasks.filter((x) => x.completedBy === userId && x.status === 'COMPLETED')
        .reverse()
        .map((x) => ({
          ...summaryOf(x.instanceId),
          taskId: x.taskId,
          outcome: x.outcome,
          decidedAt: x.completedAt,
        }));
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
    async insertRfi(_c, r) {
      if (t().rfis.some((x) => x.instanceId === r.instanceId && x.status === 'OPEN'))
        throw uniqueViolation('ZWF2_UX_RFI_OPEN');
      const row = {
        ...structuredClone(r),
        rfiId: newId(),
        status: 'OPEN',
        answer: null,
        askedAt: r.at,
        answeredAt: null,
        answeredBy: null,
        rowVersion: 1,
      };
      t().rfis.push(row);
      return row.rfiId;
    },
    async findRfi(_c, rfiId) {
      const r = t().rfis.find((x) => x.rfiId === rfiId);
      return r ? rfiView(r) : null;
    },
    async listRfis(_c, instanceId) {
      return t()
        .rfis.filter((x) => x.instanceId === instanceId && x.rfiId)
        .map(rfiView);
    },
    async answerRfi(_c, rfiId, { answer, actorUserId, rowVersion, at }) {
      const r = t().rfis.find((x) => x.rfiId === rfiId);
      if (!r || r.status !== 'OPEN' || r.rowVersion !== rowVersion) return false;
      Object.assign(r, {
        answer,
        status: 'ANSWERED',
        answeredAt: at,
        answeredBy: actorUserId,
        rowVersion: r.rowVersion + 1,
      });
      return true;
    },
    async cancelRfi(_c, rfiId, { rowVersion }) {
      const r = t().rfis.find((x) => x.rfiId === rfiId);
      if (!r || r.status !== 'OPEN' || r.rowVersion !== rowVersion) return false;
      Object.assign(r, { status: 'CANCELLED', rowVersion: r.rowVersion + 1 });
      return true;
    },
    async markFyiRead(_c, fyiId, { userId, at }) {
      const y = t().fyis.find((x) => x.fyiId === fyiId && x.userId === userId);
      if (!y) return false;
      y.readAt = y.readAt ?? at;
      return true;
    },
    async unreadFyisOf(_c, instanceId, userId) {
      return t()
        .fyis.filter((x) => x.instanceId === instanceId && x.userId === userId && !x.readAt)
        .map((x) => x.fyiId);
    },
    async listRfisAskedTo(_c, userId, { limit, offset }) {
      return rfiListOf((r) => r.askedToUserId === userId, { limit, offset });
    },
    async listRfisAskedBy(_c, userId, { limit, offset }) {
      return rfiListOf((r) => r.askedByUserId === userId, { limit, offset });
    },
    async insertOutbox(_c, m) {
      if (t().outbox.some((x) => x.dedupeKey === m.dedupeKey))
        throw uniqueViolation('ZWF2_UQ_OBX_1');
      const row = {
        ...structuredClone(m),
        outboxId: newId(),
        status: 'PENDING',
        attempts: 0,
        lastError: null,
        createdAt: m.at,
        lastAttemptAt: null,
        sentAt: null,
        rowVersion: 1,
      };
      t().outbox.push(row);
      return row.outboxId;
    },
    async findOutbox(_c, outboxId) {
      const o = t().outbox.find((x) => x.outboxId === outboxId);
      return o ? structuredClone(o) : null;
    },
    async claimOutbox(_c, outboxId, { rowVersion, at }) {
      const o = t().outbox.find((x) => x.outboxId === outboxId);
      if (!o || !['PENDING', 'FAILED'].includes(o.status) || o.rowVersion !== rowVersion)
        return false;
      Object.assign(o, {
        status: 'SENDING',
        attempts: o.attempts + 1,
        lastAttemptAt: at,
        rowVersion: o.rowVersion + 1,
      });
      return true;
    },
    async markOutbox(_c, outboxId, { status, error = null, at }) {
      const o = t().outbox.find((x) => x.outboxId === outboxId);
      if (!o || o.status !== 'SENDING') return false;
      Object.assign(o, {
        status,
        lastError: error,
        sentAt: status === 'SENT' ? at : o.sentAt,
        rowVersion: o.rowVersion + 1,
      });
      return true;
    },
    async requeueStaleOutbox(_c, { olderThan }) {
      const stale = t().outbox.filter(
        (o) => o.status === 'SENDING' && o.lastAttemptAt && o.lastAttemptAt < olderThan,
      );
      for (const o of stale) Object.assign(o, { status: 'PENDING', rowVersion: o.rowVersion + 1 });
      return stale.length;
    },
    async cancelOutbox(_c, outboxId, { rowVersion }) {
      const o = t().outbox.find((x) => x.outboxId === outboxId);
      if (!o || !['PENDING', 'FAILED'].includes(o.status) || o.rowVersion !== rowVersion)
        return false;
      Object.assign(o, { status: 'CANCELLED', rowVersion: o.rowVersion + 1 });
      return true;
    },
    async retryableOutboxIds(_c, { at, limit, maxAttempts, retryAfterMinutes, permanent }) {
      const now = Date.parse(at);
      return t()
        .outbox.filter((o) => {
          if (o.status !== 'FAILED' || o.attempts >= maxAttempts) return false;
          if (permanent.includes(o.lastError)) return false;
          const wait = retryAfterMinutes[o.attempts - 1] ?? retryAfterMinutes.at(-1);
          return Date.parse(o.lastAttemptAt) <= now - wait * 60000;
        })
        .slice(0, limit)
        .map((o) => o.outboxId);
    },
    async pendingOutboxIds(_c, { limit }) {
      return t()
        .outbox.filter((o) => o.status === 'PENDING')
        .slice(0, limit)
        .map((o) => o.outboxId);
    },
    async listOutbox(_c, { limit, offset, status }) {
      const items = t()
        .outbox.filter((o) => !status || o.status === status)
        .reverse()
        .map(({ text: _t, html: _h, ...o }) => ({
          ...structuredClone(o),
          formName: 'Personnel Requisition',
          reference: null,
        }));
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
    async outboxCounts() {
      const counts = {};
      for (const o of t().outbox) counts[o.status] = (counts[o.status] ?? 0) + 1;
      return counts;
    },
    async listNotificationsFor(_c, userId, { limit, offset, readStatus = 'ALL', category }) {
      const items = t()
        .notifications.filter((n) => {
          if (n.recipientUserId !== userId) return false;
          if (readStatus === 'UNREAD' && n.readAt) return false;
          if (readStatus === 'READ' && !n.readAt) return false;
          if (category === 'APPROVALS' && n.eventCode !== 'TASK_ASSIGNED') return false;
          if (
            category === 'OUTCOMES' &&
            !['APPROVED', 'REJECTED', 'RETURNED'].includes(n.eventCode)
          )
            return false;
          if (category === 'SYSTEM' && n.eventCode !== 'CANCELLED') return false;
          return true;
        })
        .sort(
          (a, b) =>
            Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
            Number(b.notificationId) - Number(a.notificationId),
        )
        .map((n) => {
          const instance = requestView(t().instances.find((i) => i.instanceId === n.instanceId));
          const stage = t().stages.find((s) => s.stageId === n.stageId);
          return {
            notificationId: n.notificationId,
            instanceId: n.instanceId,
            stageId: n.stageId ?? null,
            taskId: n.taskId ?? null,
            eventCode: n.eventCode,
            createdAt: n.createdAt,
            readAt: n.readAt ?? null,
            formName: instance.formName,
            reference: instance.reference,
            levelName: stage?.levelName ?? null,
            cycleNo: instance.cycleNo,
          };
        });
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
    async unreadNotificationsCount(_c, userId) {
      return t().notifications.filter(
        (notification) => notification.recipientUserId === userId && !notification.readAt,
      ).length;
    },
    async markNotificationRead(_c, notificationId, { userId, readAt }) {
      const notification = t().notifications.find(
        (entry) => entry.notificationId === notificationId && entry.recipientUserId === userId,
      );
      if (!notification) return false;
      notification.readAt ??= readAt;
      return true;
    },
    async markAllNotificationsRead(_c, userId, readAt) {
      let updatedCount = 0;
      for (const notification of t().notifications) {
        if (notification.recipientUserId !== userId || notification.readAt) continue;
        notification.readAt = readAt;
        updatedCount += 1;
      }
      return updatedCount;
    },
    async dueTasks(_c, { at, limit, afterTaskId = null }) {
      const now = Date.parse(at);
      return t()
        .tasks.filter(
          (x) =>
            x.status === 'OPEN' &&
            (afterTaskId === null || Number(x.taskId) > Number(afterTaskId)) &&
            ((x.nextReminderAt && Date.parse(x.nextReminderAt) <= now) ||
              (x.escalateAt && !x.escalatedAt && Date.parse(x.escalateAt) <= now)),
        )
        .slice(0, limit)
        .map((x) => ({ taskId: x.taskId, instanceId: x.instanceId }));
    },
    async updateTaskTiming(_c, taskId, { nextReminderAt, escalatedAt, rowVersion }) {
      const x = t().tasks.find((y) => y.taskId === taskId);
      if (!x || x.status !== 'OPEN' || x.rowVersion !== rowVersion) return false;
      Object.assign(x, {
        nextReminderAt,
        escalatedAt: escalatedAt ?? x.escalatedAt ?? null,
        rowVersion: x.rowVersion + 1,
      });
      return true;
    },
    async closeException(_c, exceptionId, { status, note, actorUserId, rowVersion }) {
      const e = t().exceptions.find((x) => x.exceptionId === exceptionId);
      if (!e || e.status !== 'OPEN' || (e.rowVersion ?? 1) !== rowVersion) return false;
      Object.assign(e, {
        status,
        resolutionNote: note ?? null,
        resolvedBy: actorUserId,
        rowVersion: (e.rowVersion ?? 1) + 1,
      });
      return true;
    },
    async cancelOpenRfis(_c, instanceId) {
      for (const r of t().rfis) {
        if (r.instanceId === instanceId && r.status === 'OPEN')
          Object.assign(r, { status: 'CANCELLED', rowVersion: (r.rowVersion ?? 1) + 1 });
      }
    },
    async listMonitored(_c, { limit, offset, filters }) {
      const now = Date.now();
      const openTasks = (id) => t().tasks.filter((x) => x.instanceId === id && x.status === 'OPEN');
      let items = t()
        .instances.slice()
        .reverse()
        .map((i) => ({
          ...summaryOf(i.instanceId),
          waitingFor:
            openTasks(i.instanceId)
              .map((x) => userName(x.holderUserId))
              .join(', ') || null,
          nextDueAt:
            openTasks(i.instanceId)
              .map((x) => x.dueAt)
              .filter(Boolean)
              .sort()[0] ?? null,
          overdue: openTasks(i.instanceId).some((x) => x.dueAt && Date.parse(x.dueAt) < now),
          waitingForInformation: t().rfis.some(
            (r) => r.instanceId === i.instanceId && r.status === 'OPEN',
          ),
        }));
      if (filters.status) items = items.filter((x) => x.status === filters.status);
      if (filters.formId) items = items.filter((x) => x.formId === filters.formId);
      if (filters.overdue) items = items.filter((x) => x.overdue);
      if (filters.search) {
        const text = unescapeLike(filters.search);
        items = items.filter(
          (x) =>
            (x.reference ?? '').toUpperCase().includes(text) ||
            (x.requesterName ?? '').toUpperCase().includes(text) ||
            x.requesterNumber === filters.exact,
        );
      }
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
    async monitorSummary() {
      const byStatus = {};
      for (const i of t().instances) byStatus[i.status] = (byStatus[i.status] ?? 0) + 1;
      const open = t().tasks.filter((x) => x.status === 'OPEN');
      const forms = new Map();
      for (const i of t().instances) {
        const f = forms.get(i.formId) ?? {
          formId: i.formId,
          formName: t().forms.find((x) => x.formId === i.formId)?.formName,
          running: 0,
          total: 0,
        };
        f.total += 1;
        if (['IN_PROCESS', 'RETURNED'].includes(i.status)) f.running += 1;
        forms.set(i.formId, f);
      }
      return {
        byStatus,
        openTasks: open.length,
        overdueTasks: open.filter((x) => x.dueAt && Date.parse(x.dueAt) < Date.now()).length,
        openQuestions: t().rfis.filter((r) => r.status === 'OPEN').length,
        failedEmails: t().outbox.filter((o) => o.status === 'FAILED').length,
        openProblems: t().exceptions.filter((e) => e.status === 'OPEN').length,
        forms: [...forms.values()],
      };
    },
    async listExceptions(_c, { limit, offset, status }) {
      const items = t()
        .exceptions.filter((e) => !status || e.status === status)
        .reverse()
        .map((e) => {
          const form = t().forms.find((f) => f.formId === e.formId);
          return {
            exceptionId: e.exceptionId,
            formId: e.formId,
            formCode: form?.formCode ?? null,
            formName: form?.formName ?? null,
            instanceId: e.instanceId ?? null,
            eventCode: e.eventCode ?? null,
            recordKey: e.keyJson ? JSON.parse(e.keyJson) : null,
            errorCode: e.errorCode,
            message: e.message,
            detail: e.detail ?? null,
            status: e.status,
            createdAt: e.createdAt,
            createdBy: e.createdBy ?? null,
            createdByName: e.createdBy ? userName(e.createdBy) : null,
            resolutionNote: e.resolutionNote ?? null,
            resolvedByName: e.resolvedBy ? userName(e.resolvedBy) : null,
            resolvedAt: null,
            rowVersion: e.rowVersion ?? 1,
          };
        });
      return { total: items.length, items: items.slice(offset, offset + limit) };
    },
  });

  return {
    repositories: {
      runtime,
      delegations,
      forms,
      overview,
      dictionary,
      mappings,
      versions,
      workflows,
      directory,
      resolver,
      templates,
    },
    addLookupList(type, entries) {
      lookupLists.set(type, entries);
      directoryState.lookupTypes.add(type);
    },
    addPerson(person) {
      directoryState.people.push(person);
    },
    addRole(role) {
      directoryState.roles.push(role);
    },
    addLookupType(type) {
      directoryState.lookupTypes.add(type);
    },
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
