// In-memory double of quality.repository.js and of the Workflow Manager V2 runtime.
import { AppError } from '../../src/shared/errors/AppError.js';
import { fieldsOf } from '../../src/modules/quality-technical/quality.forms.js';

export function createQualityRepository() {
  const records = [];
  const files = [];
  const lines = new Map();
  const answers = new Map();
  const consumption = new Map();
  let nextId = 100;
  const at = (form, id) =>
    records.find((record) => record.form === form.key && record.id === String(id)) ?? null;
  const blank = (form) =>
    Object.fromEntries(
      Object.entries(fieldsOf(form))
        .filter(([, field]) => !['files', 'lines', 'answers'].includes(field.kind))
        .map(([name, field]) => [
          name,
          field.kind === 'codes' ? [] : field.kind === 'evidence' ? {} : '',
        ]),
    );
  const stored = (name, value) => {
    if (value === null) return '';
    if (typeof value === 'number') return String(value);
    if (name !== 'evidence') return value;
    return Object.fromEntries(
      Object.entries(value).map(([code, item]) => [code, { ...item, files: [] }]),
    );
  };
  const store = (record, values) => {
    for (const [name, value] of Object.entries(values))
      if (name in record.fields) record.fields[name] = stored(name, value);
  };
  const view = (record) => ({
    ...structuredClone(record),
    latest: !records.some(
      (other) =>
        other.form === record.form &&
        other.number === record.number &&
        other.version > record.version,
    ),
  });
  const insert = (form, meta) => {
    const record = {
      form: form.key,
      id: String((nextId += 1)),
      uuid: '',
      version: 1,
      status: 'DRAFT',
      createdBy: 'Test User',
      creatorId: '1',
      createdAt: '2026-01-05',
      updatedAt: '2026-01-05',
      waitingOn: '',
      legacy: false,
      number: `OLD-${nextId}`,
      ...meta,
      fields: { ...blank(form), ...meta.fields },
    };
    records.push(record);
    return record;
  };
  return {
    state: { records, files },
    /** A record as another application or an earlier step left it. */
    add: (form, meta = {}) => insert(form, { legacy: true, ...meta }),
    findRecord: async (_c, form, id) => {
      const record = at(form, id);
      return record && view(record);
    },
    listRecords: async (_c, form, { filters, page, pageSize }) => {
      const found = records.filter(
        (record) =>
          record.form === form.key && (!filters.status || record.status === filters.status),
      );
      return {
        items: found.slice((page - 1) * pageSize, page * pageSize).map(view),
        total: found.length,
      };
    },
    listLines: async (_c, _field, id) => structuredClone(lines.get(String(id)) ?? []),
    listAnswers: async (_c, field, id) =>
      structuredClone(answers.get(`${field.stage}:${id}`) ?? {}),
    listConsumption: async (_c, _form, record) => structuredClone(consumption.get(record.id) ?? []),
    listFiles: async (_c, form, id) =>
      files.filter((file) => file.form === form.key && file.id === String(id)),
    findFile: async (_c, form, { id, fileId }) =>
      files.find((file) => file.form === form.key && file.id === id && file.uuid === fileId) ??
      null,
    lockRecord: async (_c, form, id) => at(form, id)?.legacy === false,
    async insertRecord(_c, form, { uuid, values, version, creatorId }) {
      const record = insert(form, { uuid, version, creatorId });
      store(record, values);
      return record.id;
    },
    async setNumber(_c, form, { id, number }) {
      at(form, id).number = number;
    },
    async updateRecord(_c, form, { id, values }) {
      store(at(form, id), values);
      return true;
    },
    async setStatus(_c, form, { id, status }) {
      const record = at(form, id);
      if (!record || record.legacy) return false;
      record.status = status;
      return true;
    },
    async replaceLines(_c, _field, { id, lines: given }) {
      lines.set(
        String(id),
        given.map((line) => ({
          type: line.type,
          item: line.item ?? '',
          description: line.description ?? '',
          dosage: String(line.dosage ?? ''),
          kg: String(line.kg ?? ''),
          actualKg: String(line.actualKg ?? ''),
          comments: line.comments ?? '',
        })),
      );
    },
    async replaceAnswers(_c, field, { id, answers: given }) {
      const key = `${field.stage}:${id}`;
      answers.set(key, { ...answers.get(key), ...given });
    },
    async replaceConsumption(_c, _form, { record, rows }) {
      consumption.set(record.id, rows);
    },
    async copyRecord(_c, form, { from, to }) {
      const source = structuredClone(at(form, from).fields);
      for (const name of form.clearOnRevise) source[name] = '';
      at(form, to).fields = source;
      lines.set(
        to,
        (lines.get(from) ?? []).map((line) => ({ ...line, actualKg: '', comments: '' })),
      );
      for (const file of files.filter((item) => item.form === form.key && item.id === from))
        files.push({ ...file, id: to });
    },
    async insertFile(_c, { uuid, id, code, fileName }) {
      const { form } = records.find((record) => record.id === String(id));
      files.push({ form, uuid, id: String(id), code, fileName });
    },
    async deleteFile(_c, { id, fileId }) {
      files.splice(
        files.findIndex((file) => file.id === id && file.uuid === fileId),
        1,
      );
      return { deleted: true, shared: files.some((file) => file.uuid === fileId) };
    },
    listItems: async (_c, prefixes) => [
      { value: `${prefixes[0]}100`, label: `${prefixes[0]}100 - Item`, description: 'Item' },
    ],
    listProducts: async () => [
      { value: 'FG1', label: 'FG1 - Cap', description: 'Cap', weight: 12, unit: 'AAP' },
    ],
    listMachines: async () => [{ value: 'INJ.1', label: 'INJ.1', unit: 'AAP' }],
    listJobOrders: async () => [],
    listAssets: async () => [],
    listCustomers: async () => [],
  };
}

/** A V2 runtime with one level per entry of `levels` (the user id that decides it). */
export function createQualityRuntime({ handlerOf, levels }) {
  const cycles = new Map();
  const keyOf = (formCode, recordKey) => `${formCode}:${recordKey.HEADER_ID}`;
  const runtime = {
    live: true,
    sent: [],
    submissions: [],
    isLive: async () => runtime.live,
    async submit(connection, { formCode, eventCode, recordKey, actorUserId }) {
      const list = cycles.get(keyOf(formCode, recordKey)) ?? [];
      list.push({
        instanceId: String(900 + list.length),
        status: 'IN_PROCESS',
        currentStageNo: 1,
        requesterUserId: actorUserId,
        stages: levels.map((_, i) => ({
          stageId: `s${i + 1}`,
          stageNo: i + 1,
          levelName: `L${i + 1}`,
        })),
        tasks: levels.map((user, i) => ({
          stageId: `s${i + 1}`,
          holderUserId: user,
          originalUserId: user,
          holderName: `Approver ${i + 1}`,
          status: i === 0 ? 'OPEN' : 'PENDING',
        })),
      });
      cycles.set(keyOf(formCode, recordKey), list);
      runtime.submissions.push(eventCode);
      await handlerOf(formCode).applyStatus(connection, { recordKey, status: 'IN_PROCESS' });
      return { instanceId: '900', queuedEmails: ['m1'] };
    },
    sendQueued: async (result) => runtime.sent.push(result),
    async timeline(_c, { formCode, recordKey }) {
      if (runtime.missing) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Form not found');
      return cycles.get(keyOf(formCode, recordKey)) ?? [];
    },
    /** Moves the running cycle to a level, or ends it with an outcome. */
    async move(form, id, { level, outcome }) {
      const recordKey = { HEADER_ID: id };
      const cycle = cycles.get(keyOf(form.formCode, recordKey)).at(-1);
      cycle.tasks.forEach((task, i) => (task.status = i + 1 === level ? 'OPEN' : 'COMPLETED'));
      if (level) cycle.currentStageNo = level;
      if (!outcome) return;
      cycle.status = outcome;
      await handlerOf(form.formCode).applyStatus(null, { recordKey, status: outcome });
    },
  };
  return runtime;
}
