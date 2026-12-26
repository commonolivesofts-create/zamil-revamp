import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../database/oracle.js';
import { cachedLookup } from '../../shared/cache/cachedLookup.js';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/index.js';
import { scanUploadedFile } from '../../shared/storage/malwareScan.js';
import {
  discardUploads,
  promoteUploads,
  stageUploads,
} from '../../shared/storage/stagedUploads.js';
import { validateUploadFile } from '../../shared/storage/uploadValidation.js';
import { fieldsOf } from './technical.forms.js';
import * as defaultRepository from './technical.repository.js';
import { TECHNICAL_MODULE, approvalCycles, recordKey } from './technical.workflow.js';

const EDITABLE = ['DRAFT', 'REJECTED'];
const MAX_FILE_NAME_BYTES = 200;
const MAX_FILES = 20;
const IMAGE = /\.(jpe?g|png|gif)$/i;

const invalid = (details) =>
  new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details);
const conflict = (code, message) => new AppError(409, code, message);

/**
 * What CREATED_BY stores: the employee number. Null for an account without a numeric one: its
 * user id could be another person's employee number, so it never stands in for it.
 */
export const creatorIdOf = (actor) =>
  /^\d{1,18}$/.test(actor.employeeNumber ?? '') ? String(BigInt(actor.employeeNumber)) : null;
const isCreator = (record, actor) => {
  const me = creatorIdOf(actor);
  return me !== null && !record.legacy && record.creatorId === me;
};

// Rules across fields, checked with the required fields before a request is submitted.
const SUBMIT_CHECKS = Object.freeze({
  'tool-trial': (fields) => [
    ...(!fields.trialReason && !fields.otherReason
      ? [{ field: 'trialReason', message: 'Choose the trial reason or describe another one' }]
      : []),
    ...samplesCheck(fields),
  ],
  trial: (fields) => [
    ...samplesCheck(fields),
    ...(fields.changes.includes('OTHER') && !fields.changeComment
      ? [{ field: 'changeComment', message: 'Describe the other change' }]
      : []),
  ],
});
function samplesCheck(fields) {
  return Number(fields.labSamples) + Number(fields.customerSamples) > 0
    ? []
    : [{ field: 'labSamples', message: 'Request at least one sample' }];
}
const isBlank = (value) => value === '' || value === null || value === undefined;

const LISTS = Object.freeze({
  'tool-trial': ['products', 'items', 'machines', 'jobOrders'],
  trial: ['products', 'machines', 'jobOrders'],
  validation: ['rawMaterials', 'masterBatches', 'additives', 'machines', 'assets', 'customers'],
});
// First two letters of the item codes, as in CI3.
const PREFIXES = Object.freeze({
  RM: ['RM'],
  MB: ['MB'],
  Additive: ['MS', 'PM', 'ST', 'IL', 'RT'],
  Recycle: ['RG'],
  IL: ['IL'],
});
const PRODUCTS = Object.freeze({
  'tool-trial': ['FG', 'SF'],
  trial: ['FG', 'SF', 'RM', 'MB', 'IL'],
});

/** One service per form definition; the three forms differ only in technical.forms.js. */
export function createTechnicalService({
  form,
  storage,
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  workflowRuntime = null,
  // (userId, permission, { connection }) => boolean
  holds = async () => false,
  lookupCache = null,
}) {
  const fields = fieldsOf(form);
  const sectionOf = Object.fromEntries(
    form.sections.flatMap((section) => Object.keys(section.fields).map((name) => [name, section])),
  );
  const codes = defaultRepository.fileCodes(form);
  const linesName = Object.keys(fields).find((name) => fields[name].kind === 'lines');
  const read = (work) => withConnection(POOLS.LOW, work);
  const write = (work) => withTransaction(POOLS.LOW, work);
  const notFound = () => new AppError(404, 'RESOURCE_NOT_FOUND', `${form.noun} not found`);
  const permission = (actionCode) => ({
    moduleCode: TECHNICAL_MODULE,
    resourceCode: form.resource,
    actionCode,
  });

  /** The running approval of a record and the levels at which the actor holds an open task. */
  async function approvalOf(connection, actor, record) {
    if (record.legacy || record.status !== 'INPROCESS') return { approval: null, levels: [] };
    const cycle = (await approvalCycles(workflowRuntime, connection, form, record.id)).at(-1);
    if (cycle?.status !== 'IN_PROCESS') return { approval: null, levels: [] };
    const stageOf = (task) => cycle.stages.find((stage) => stage.stageId === task.stageId);
    const open = cycle.tasks.filter((task) => task.status === 'OPEN');
    const current = cycle.stages.find((stage) => stage.stageNo === cycle.currentStageNo);
    return {
      approval: {
        instanceId: String(cycle.instanceId),
        levelNo: cycle.currentStageNo ?? null,
        levelName: current?.levelName ?? '',
        waitingOn: [...new Set(open.map((task) => task.holderName).filter(Boolean))],
      },
      levels: open
        .filter((task) => String(task.holderUserId) === String(actor.userId))
        .map((task) => Number(stageOf(task)?.stageNo)),
    };
  }

  /** What the actor may do with a record now. Permissions are checked separately. */
  async function accessOf(connection, actor, record) {
    const { approval, levels } = await approvalOf(connection, actor, record);
    const creator = isCreator(record, actor);
    const allowed = (section) => {
      if (EDITABLE.includes(record.status)) return creator && section.phase !== 'department';
      if (record.status !== 'INPROCESS' || section.phase === 'request') return false;
      return section.level ? levels.includes(section.level) : creator || levels.length > 0;
    };
    return {
      approval,
      editable: record.legacy ? [] : form.sections.filter(allowed).map((section) => section.key),
      canSubmit: creator && EDITABLE.includes(record.status),
      canRevise:
        creator &&
        record.latest &&
        Boolean(form.revise?.({ status: record.status, ...record.fields })),
      canConsume: !record.legacy && record.status !== 'APPROVED' && (creator || levels.length > 0),
    };
  }

  const META = [
    'id',
    'number',
    'version',
    'latest',
    'status',
    'createdBy',
    'createdAt',
    'updatedAt',
  ];
  // The form's fields first: a field can never replace the record's own values.
  const presentRow = (record) => ({
    ...record.fields,
    ...Object.fromEntries([...META, 'waitingOn'].map((name) => [name, record[name]])),
  });

  /** The complete record as the page reads it. */
  async function present(connection, actor, id) {
    const record = await repository.findRecord(connection, form, id);
    if (!record) throw notFound();
    const access = await accessOf(connection, actor, record);
    const mayUpdate = await holds(actor.userId, permission('UPDATE'), { connection });
    const mayCreate =
      access.canRevise && (await holds(actor.userId, permission('CREATE'), { connection }));
    const values = { ...record.fields };
    for (const [name, field] of Object.entries(fields)) {
      if (field.kind === 'files') values[name] = [];
      if (field.kind === 'lines') values[name] = await repository.listLines(connection, field, id);
      if (field.kind === 'answers')
        values[name] = await repository.listAnswers(connection, field, id);
    }
    for (const file of await repository.listFiles(connection, form, id)) {
      const { field, evidence } = codes[file.code];
      // The files of the old application are not on this server.
      const item = {
        fileId: record.legacy ? '' : file.uuid,
        fileName: file.fileName,
        sizeBytes: 0,
      };
      if (evidence) (values[field][evidence] ??= { remarks: '', files: [] }).files.push(item);
      else values[field].push(item);
    }
    return {
      ...presentRow({ ...record, fields: values }),
      legacy: record.legacy,
      approval: access.approval,
      editable: mayUpdate ? access.editable : [],
      canSubmit: mayUpdate && access.canSubmit,
      canRevise: mayCreate,
      canConsume: mayUpdate && access.canConsume,
      consumption: await repository.listConsumption(connection, form, record),
    };
  }

  /** Locks a record of this application, then reads it: every change starts here. */
  async function lock(connection, id) {
    if (await repository.lockRecord(connection, form, id))
      return repository.findRecord(connection, form, id);
    if (await repository.findRecord(connection, form, id))
      throw conflict(
        'LEGACY_READ_ONLY',
        `This ${form.noun.toLowerCase()} was created in the old application and is read-only`,
      );
    throw notFound();
  }

  function assertSections(names, editable) {
    const locked = names.filter((name) => !editable.includes(sectionOf[name].key));
    if (locked.length)
      throw new AppError(
        409,
        'SECTION_LOCKED',
        'You cannot change this part of the request now. Reload the page to see its current state.',
        locked.map((field) => ({ field, message: 'This section is read-only for you now' })),
      );
  }

  // Values the server fills from the others.
  function withTotals(values, saved = {}) {
    if (!('labSamples' in values || 'customerSamples' in values)) return values;
    const of = (name) => Number(name in values ? values[name] : saved[name]) || 0;
    return { ...values, totalSamples: of('labSamples') + of('customerSamples') };
  }

  /** Lines, checklists: everything a save writes outside the record's own row. */
  async function saveDetails(connection, record, values, actorId) {
    for (const [name, value] of Object.entries(values)) {
      const field = fields[name];
      if (field.kind === 'lines') {
        // The quantities used stay with a line whose material did not change.
        const saved = await repository.listLines(connection, field, record.id);
        const lines = value.map((line) => {
          const index = line.item
            ? saved.findIndex((old) => old.type === line.type && old.item === line.item)
            : -1;
          const [old] = index < 0 ? [] : saved.splice(index, 1);
          return { ...line, actualKg: old?.actualKg || null, comments: old?.comments ?? '' };
        });
        await repository.replaceLines(connection, field, { id: record.id, lines, actorId });
      }
      if (field.kind === 'answers')
        await repository.replaceAnswers(connection, field, {
          id: record.id,
          uuid: record.uuid,
          answers: value,
          actorId,
        });
    }
  }

  async function submitProblems(connection, record) {
    const problems = Object.entries(fields)
      .filter(([name, field]) => field.required && isBlank(record.fields[name]))
      .map(([field]) => ({ field, message: 'This field is required' }));
    if (!problems.length) problems.push(...(SUBMIT_CHECKS[form.key]?.(record.fields) ?? []));
    if (linesName) {
      const lines = await repository.listLines(connection, fields[linesName], record.id);
      if (lines.some((line) => !line.item && (line.dosage || line.kg)))
        problems.push({ field: linesName, message: 'Choose the item for every material line' });
      // The lines are fixed after the submission, and Production cannot approve without one.
      else if (form.consumptionLevel && !lines.some((line) => line.item))
        problems.push({ field: linesName, message: 'Add at least one material' });
    }
    return problems;
  }

  const lookup = (key, work) => cachedLookup(lookupCache, `quality:${key}`, () => read(work));
  const items = (type) =>
    lookup(`items:${type}`, (connection) => repository.listItems(connection, PREFIXES[type]));
  const LOADERS = {
    products: () =>
      lookup(`products:${form.key}`, (c) => repository.listProducts(c, PRODUCTS[form.key])),
    items: async () => {
      const lists = [];
      for (const type of fields[linesName].types)
        lists.push(...(await items(type)).map((item) => ({ type, ...item })));
      return lists;
    },
    rawMaterials: () => items('RM'),
    masterBatches: () => items('MB'),
    additives: () => items('Additive'),
    machines: () => lookup('machines', (c) => repository.listMachines(c)),
    jobOrders: () => lookup('job-orders', (c) => repository.listJobOrders(c)),
    assets: () => lookup('assets', (c) => repository.listAssets(c)),
    customers: () => lookup('customers', (c) => repository.listCustomers(c)),
  };

  return {
    async lookups() {
      const result = {};
      // One after another: together they would take several pool connections for one request.
      for (const name of LISTS[form.key]) result[name] = await LOADERS[name]();
      return result;
    },

    async list({ page, pageSize, ...filters }) {
      const result = await read((connection) =>
        repository.listRecords(connection, form, { filters, page, pageSize }),
      );
      return { items: result.items.map(presentRow), page, pageSize, total: result.total };
    },

    get: (actor, id) => read((connection) => present(connection, actor, id)),

    async create(actor, body) {
      assertSections(
        Object.keys(body),
        form.sections.filter((section) => section.phase !== 'department').map(({ key }) => key),
      );
      // The request number starts with the division.
      if (!body.division) throw invalid([{ field: 'division', message: 'Choose the division' }]);
      const actorId = creatorIdOf(actor);
      if (!actorId)
        throw conflict(
          'EMPLOYEE_NUMBER_REQUIRED',
          'Your account has no employee number, so you cannot create requests. Ask the administrator.',
        );
      return write(async (connection) => {
        const uuid = randomUUID();
        const values = withTotals({
          ...body,
          ...(form.owner && { [form.owner]: actor.employee?.fullName ?? '' }),
        });
        const id = await repository.insertRecord(connection, form, {
          uuid,
          values,
          version: 1,
          creatorId: actorId,
        });
        await repository.setNumber(connection, form, {
          id,
          number: form.number.format(body.division, id.padStart(4, '0')),
        });
        await saveDetails(connection, { id, uuid }, values, actorId);
        return present(connection, actor, id);
      });
    },

    async update(actor, id, body) {
      if ('division' in body && !body.division)
        throw invalid([{ field: 'division', message: 'Choose the division' }]);
      return write(async (connection) => {
        const record = await lock(connection, id);
        const { editable } = await accessOf(connection, actor, record);
        assertSections(Object.keys(body), editable);
        const actorId = creatorIdOf(actor);
        const values = withTotals(body, record.fields);
        await repository.updateRecord(connection, form, { id, values, actorId });
        await saveDetails(connection, record, values, actorId);
        return present(connection, actor, id);
      });
    },

    /** Starts (or, after a rejection, restarts) the approval; e-mails go out after the commit. */
    async submit(actor, id) {
      const submitted = await write(async (connection) => {
        const record = await lock(connection, id);
        if (!isCreator(record, actor))
          throw new AppError(403, 'NOT_REQUESTER', 'Only the requester can submit this request');
        if (!EDITABLE.includes(record.status))
          throw conflict(
            'CANNOT_SUBMIT_STATUS',
            record.status === 'APPROVED'
              ? 'This request is already approved'
              : 'This request is already in approval',
          );
        const problems = await submitProblems(connection, record);
        if (problems.length) throw invalid(problems);
        if (!workflowRuntime || !(await workflowRuntime.isLive(connection, form.formCode)))
          throw conflict(
            'APPROVAL_NOT_LIVE',
            `Approvals for ${form.noun.toLowerCase()}s are not switched on yet. Ask the workflow administrator to go live.`,
          );
        return workflowRuntime.submit(connection, {
          formCode: form.formCode,
          eventCode: record.status === 'REJECTED' ? 'RESUBMIT' : 'SUBMIT',
          recordKey: recordKey(id),
          actorUserId: actor.userId,
        });
      });
      await workflowRuntime.sendQueued(submitted);
      return read((connection) => present(connection, actor, id));
    },

    /** Redo trial / new validation version: a draft copy under the same number. */
    async revise(actor, id) {
      if (!form.revise)
        throw conflict('CANNOT_REVISE', `A ${form.noun.toLowerCase()} has no versions`);
      return write(async (connection) => {
        const source = await lock(connection, id);
        if (!(await accessOf(connection, actor, source)).canRevise)
          throw conflict('CANNOT_REVISE', 'A new version cannot be created from this request');
        const uuid = randomUUID();
        const actorId = creatorIdOf(actor);
        const copy = await repository.insertRecord(connection, form, {
          uuid,
          values: {},
          version: source.version + 1,
          sourceId: id,
          creatorId: actorId,
        });
        await repository.setNumber(connection, form, { id: copy, number: source.number });
        await repository.copyRecord(connection, form, { from: id, to: copy, uuid, actorId });
        return present(connection, actor, copy);
      });
    },

    async saveConsumption(actor, id, rows) {
      return write(async (connection) => {
        const record = await lock(connection, id);
        if (!(await accessOf(connection, actor, record)).canConsume)
          throw conflict('CONSUMPTION_LOCKED', 'You cannot change the consumption report now');
        const actorId = creatorIdOf(actor);
        if (form.consumption.kind === 'rows') {
          await repository.replaceConsumption(connection, form, { record, rows, actorId });
        } else {
          const field = fields[linesName];
          const lines = await repository.listLines(connection, field, id);
          const used = lines.filter((line) => line.item);
          if (rows.length !== used.length || rows.some((row, i) => row.item !== used[i].item))
            throw conflict('LINES_CHANGED', 'The material lines have changed; reload the report');
          used.forEach((line, i) => {
            line.actualKg = isBlank(rows[i].actualKg) ? null : rows[i].actualKg;
            line.comments = rows[i].comments;
          });
          await repository.replaceLines(connection, field, {
            id,
            lines: lines.map((line) => ({
              ...line,
              dosage: line.dosage || null,
              kg: line.kg || null,
              actualKg: isBlank(line.actualKg) ? null : line.actualKg,
            })),
            actorId,
          });
        }
        await repository.updateRecord(connection, form, { id, values: {}, actorId });
        return present(connection, actor, id);
      });
    },

    async addFile(actor, id, file, { field, code }) {
      const check = await validateUploadFile(file);
      if (!check.ok)
        throw invalid([
          {
            field: 'file',
            message:
              check.reason === 'EMPTY'
                ? 'Choose a file to attach'
                : 'This file type is not allowed',
          },
        ]);
      const definition = fields[field];
      const fileName = file.originalname;
      if (definition.images && !IMAGE.test(fileName))
        throw invalid([{ field: 'file', message: 'Only JPG, PNG or GIF images are allowed here' }]);
      if (Buffer.byteLength(fileName) > MAX_FILE_NAME_BYTES || /\p{Cc}/u.test(fileName))
        throw invalid([{ field: 'file', message: 'Shorten the file name and try again' }]);
      await scanUploadedFile(file.buffer ?? (await readFile(file.path)), { fileName });

      const fileCode =
        definition.kind === 'files' ? definition.code : `${definition.prefix}${code}`;
      const uuid = randomUUID();
      const staged = await stageUploads(storage, [file]);
      try {
        await write(async (connection) => {
          const record = await lock(connection, id);
          assertSections([field], (await accessOf(connection, actor, record)).editable);
          const attached = await repository.listFiles(connection, form, id);
          if (attached.filter((item) => item.code === fileCode).length >= MAX_FILES)
            throw invalid([
              { field: 'file', message: `At most ${MAX_FILES} files can be attached here` },
            ]);
          await repository.insertFile(connection, { uuid, id, code: fileCode, fileName });
        });
      } catch (error) {
        await discardUploads(storage, staged);
        throw error;
      }
      await promoteUploads(storage, [{ staged: staged[0], attachmentId: uuid, fileName }]);
      return { fileId: uuid, fileName, sizeBytes: file.size ?? 0 };
    },

    async getFile(id, fileId) {
      const missing = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'File not found');
      const file = await read(async (connection) => {
        const record = await repository.findRecord(connection, form, id);
        if (!record) throw notFound();
        return record.legacy ? null : repository.findFile(connection, form, { id, fileId });
      });
      if (!file) throw missing();
      try {
        const buffer = await storage.read({ attachmentId: file.uuid, fileName: file.fileName });
        return { fileName: file.fileName, buffer };
      } catch (error) {
        if (error?.code === 'ENOENT') throw missing();
        throw error;
      }
    },

    async removeFile(actor, id, fileId) {
      const { file, shared } = await write(async (connection) => {
        const record = await lock(connection, id);
        const found = await repository.findFile(connection, form, { id, fileId });
        if (!found) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'File not found');
        assertSections(
          [codes[found.code].field],
          (await accessOf(connection, actor, record)).editable,
        );
        const result = await repository.deleteFile(connection, { id, fileId, code: found.code });
        return { file: found, shared: result.shared };
      });
      // Another version may still use the file. The rows decide; a failed removal leaves an orphan.
      if (!shared) {
        await storage
          .remove({ attachmentId: file.uuid, fileName: file.fileName })
          .catch((error) => logger.error({ err: error, fileId }, 'Attachment file not removed'));
      }
      return { fileId };
    },
  };
}
