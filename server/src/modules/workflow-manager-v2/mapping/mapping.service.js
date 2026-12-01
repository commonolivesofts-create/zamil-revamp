import { createHash } from 'node:crypto';
import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import {
  ALLOWED_SOURCE_OWNERS,
  isProtectedObjectName,
  PROTECTED_OBJECT_PREFIXES,
} from '../wf2.catalog.js';
import { conflict, invalid, notFound, stale, withBusyMapping } from '../wf2.errors.js';
import * as defaultForms from '../forms/forms.repository.js';
import { createPublication } from '../publication/publication.service.js';
import * as defaultDictionary from './dictionary.repository.js';
import * as defaultRepository from './mapping.repository.js';
import {
  assembleRecord,
  columnType,
  defaultLabel,
  hasErrors,
  OWNER,
  plain,
  referencedObjects,
  validateMapping,
} from './mappingModel.js';

/*
 * Workflow Manager V2 form mapping rules (A02/A03):
 *   - Sources are tables/views owned by XXZP outside the protected XX_ZRV_ prefix (application,
 *     security and workflow tables are never sources). Only names are taken from input; every
 *     identifier is checked against the live dictionary before it reaches SQL.
 *   - A form has at most one open (draft/review/approved) and one published mapping version.
 *     Drafts may be saved with findings (work in progress); ERROR findings block submission and
 *     publication, and publication re-validates against the dictionary of the moment (drift).
 *   - Preview reads one real record read-only; it never writes and never changes source status.
 *   - A published mapping that published workflows rely on cannot be retired.
 *   - `workflowCompatibility(c, formId, config)` (wired by the workflow designer) returns
 *     findings for fields that published workflows of this form need but the new version lacks.
 */
const DICTIONARY_ERRORS = new Set([
  'OBJECT_NOT_ALLOWED',
  'OBJECT_NOT_FOUND',
  'COLUMN_NOT_FOUND',
  'COLUMN_TYPE_UNSUPPORTED',
  'JOIN_TYPE_MISMATCH',
  'PARENT_UNKNOWN',
  'SOURCE_UNKNOWN',
  'DUPLICATE_ID',
]);

export const sha256 = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const SAMPLE_SIZE = 5;

export function createMappingService({
  repository = defaultRepository,
  dictionary = defaultDictionary,
  forms = defaultForms,
  publication = createPublication(),
  workflowCompatibility = async () => [],
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  logger = defaultLogger,
}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const write = (work) => withBusyMapping(() => withTransaction(POOLS.LOW, work));
  const audit = (event, fields) => logger.info({ event, ...fields }, 'Workflow V2 mapping changed');
  const owner = ALLOWED_SOURCE_OWNERS[0];
  const isAllowedObject = (name) => !isProtectedObjectName(name);

  async function snapshot(c, config) {
    const entries = await Promise.all(
      referencedObjects(config).map(async (name) => [
        name,
        isAllowedObject(name)
          ? await dictionary.describeObject(c, { owner, objectName: name })
          : null,
      ]),
    );
    return new Map(entries);
  }

  async function validate(c, config) {
    const findings = validateMapping(config, await snapshot(c, config), { isAllowedObject });
    return [...findings, ...(await sampleLinks(c, config, findings))];
  }

  /**
   * Tries the links on the latest few records of the form. A link that finds no row in any of
   * them is almost always matched on the wrong columns (for example an employee *number* matched
   * to the employee *id*); it is reported on save instead of failing every live request later.
   * Skipped while the record or links have errors; never blocks a save when the sample cannot be
   * read.
   */
  async function sampleLinks(c, config, findings) {
    if (!config.lookups?.length || !config.main?.object || !config.main.key?.length) return [];
    const broken = (f) =>
      f.severity === 'ERROR' && (f.path.startsWith('main') || f.path.startsWith('lookups'));
    if (findings.some(broken)) return [];
    try {
      const rows = await dictionary.sampleKeys(c, {
        owner: OWNER,
        object: config.main.object,
        keyColumns: config.main.key,
        labelColumns: [],
        limit: SAMPLE_SIZE,
      });
      if (!rows.length) return [];
      const tally = new Map(config.lookups.map((l) => [l.id, { tried: 0, notFound: 0 }]));
      for (const row of rows) {
        const key = Object.fromEntries(config.main.key.map((k) => [k, plain(row[k])]));
        const record = await assembleRecord((spec) => dictionary.fetchRows(c, spec), config, key);
        for (const lookup of config.lookups) {
          const issue = record.issues.find((i) => i.source === lookup.id);
          // An empty linking value says nothing about the columns; only real lookups count.
          if (issue?.code === 'LOOKUP_MISSING') continue;
          const counts = tally.get(lookup.id);
          counts.tried += 1;
          if (issue?.code === 'LOOKUP_NOT_FOUND') counts.notFound += 1;
        }
      }
      return config.lookups.flatMap((lookup, index) => {
        const { tried, notFound } = tally.get(lookup.id);
        if (!tried || notFound < tried) return [];
        const pairs = lookup.join.map((j) => `${j.parentColumn} = ${j.column}`).join(', ');
        return [
          {
            severity: lookup.required ? 'ERROR' : 'WARNING',
            path: `lookups[${index}].join`,
            code: 'LOOKUP_NEVER_MATCHES',
            message: `${lookup.label || lookup.id}: none of the ${tried} latest records finds a match (${pairs}). Check the matching columns.`,
          },
        ];
      });
    } catch {
      return [];
    }
  }

  async function requireForm(c, formId, options) {
    const form = await forms.findForm(c, formId, options);
    if (!form) throw notFound('Form');
    return form;
  }

  async function requireMapping(c, formId, mappingId) {
    const mapping = await repository.findMapping(c, mappingId);
    if (!mapping || mapping.formId !== formId) throw notFound('Mapping version');
    return mapping;
  }

  async function detail(c, formId, mappingId) {
    const mapping = await requireMapping(c, formId, mappingId);
    return { ...mapping, findings: await validate(c, mapping.config) };
  }

  return {
    // --- dictionary lookups ------------------------------------------------------------------------
    async listSourceObjects({ search }) {
      return read((c) =>
        dictionary.listObjects(c, {
          owner,
          search: search ? `%${search.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%` : undefined,
          excludePrefixes: PROTECTED_OBJECT_PREFIXES,
          limit: 50,
        }),
      );
    },

    async describeSourceObject(objectName) {
      if (!isAllowedObject(objectName)) throw invalid('objectName', 'OBJECT_NOT_ALLOWED');
      const object = await read((c) => dictionary.describeObject(c, { owner, objectName }));
      if (!object) throw notFound('Source object');
      return {
        ...object,
        columns: object.columns.map((column) => ({
          ...column,
          type: columnType(column.dataType),
          label: column.comments?.trim() || defaultLabel(column.name),
        })),
      };
    },

    async distinctValues(objectName, column) {
      if (!isAllowedObject(objectName)) throw invalid('objectName', 'OBJECT_NOT_ALLOWED');
      return read(async (c) => {
        const object = await dictionary.describeObject(c, { owner, objectName });
        const found = object?.columns.find((col) => col.name === column);
        if (!found) throw notFound('Column');
        if (columnType(found.dataType) !== 'STRING') throw invalid('column', 'STATUS_NOT_TEXT');
        return dictionary.distinctValues(c, { owner, object: objectName, column, limit: 30 });
      });
    },

    // --- versions ----------------------------------------------------------------------------------
    async listMappings(formId) {
      return read(async (c) => {
        await requireForm(c, formId);
        return repository.listMappings(c, formId);
      });
    },

    getMapping(formId, mappingId) {
      return read((c) => detail(c, formId, mappingId));
    },

    async createMapping(actor, formId, { config, cloneFromMappingId }) {
      const mappingId = await write(async (c) => {
        const form = await requireForm(c, formId, { forUpdate: true });
        if (!form.isActive)
          throw conflict('FORM_INACTIVE', 'Activate the form before mapping its data.');
        let source = config;
        if (cloneFromMappingId)
          source = (await requireMapping(c, formId, cloneFromMappingId)).config;
        const open = (await repository.listMappings(c, formId)).find((m) =>
          ['DRAFT', 'REVIEW', 'APPROVED'].includes(m.lifecycleState),
        );
        if (open) {
          throw conflict(
            'OPEN_VERSION_EXISTS',
            `Version ${open.versionNo} is still ${open.lifecycleState.toLowerCase()}; finish or delete it first.`,
          );
        }
        return repository.insertMapping(c, {
          formId,
          config: source,
          sha256: sha256(source),
          actorUserId: actor.userId,
        });
      });
      audit('WF2_MAPPING_CREATED', { formId, mappingId, actorUserId: actor.userId });
      return read((c) => detail(c, formId, mappingId));
    },

    async updateMapping(actor, formId, mappingId, { config, rowVersion }) {
      await write(async (c) => {
        const mapping = await requireMapping(c, formId, mappingId);
        if (mapping.lifecycleState !== 'DRAFT') {
          throw conflict(
            'VERSION_NOT_EDITABLE',
            'Only a draft can be changed. Create a new version instead.',
          );
        }
        const changed = await repository.updateMappingConfig(c, mappingId, {
          config,
          sha256: sha256(config),
          rowVersion,
          actorUserId: actor.userId,
        });
        if (!changed) throw stale('mapping version');
      });
      audit('WF2_MAPPING_UPDATED', { formId, mappingId, actorUserId: actor.userId });
      return read((c) => detail(c, formId, mappingId));
    },

    async deleteMapping(actor, formId, mappingId, { rowVersion }) {
      await write(async (c) => {
        const mapping = await requireMapping(c, formId, mappingId);
        if (mapping.lifecycleState !== 'DRAFT') {
          throw conflict('VERSION_NOT_EDITABLE', 'Only a draft can be deleted.');
        }
        if (!(await repository.deleteMapping(c, mappingId, { rowVersion })))
          throw stale('mapping version');
      });
      audit('WF2_MAPPING_DELETED', { formId, mappingId, actorUserId: actor.userId });
      return { mappingId, deleted: true };
    },

    // --- sample records ----------------------------------------------------------------------------
    async sampleKeys(formId, mappingId) {
      return read(async (c) => {
        const { config, findings } = await detail(c, formId, mappingId);
        const broken = findings.find((f) => f.severity === 'ERROR' && f.path.startsWith('main'));
        if (broken)
          throw conflict('MAPPING_INCOMPLETE', 'Choose a valid business record and key first.');
        const reference = config.fields.find(
          (f) => f.role === 'RECORD_REFERENCE' && f.source === 'main',
        );
        const rows = await dictionary.sampleKeys(c, {
          owner: OWNER,
          object: config.main.object,
          keyColumns: config.main.key,
          labelColumns: reference ? [reference.column] : [],
          limit: 20,
        });
        return rows.map((row) => ({
          key: Object.fromEntries(config.main.key.map((k) => [k, plain(row[k])])),
          reference: reference ? plain(row[reference.column]) : null,
        }));
      });
    },

    async preview(formId, mappingId, { key }) {
      return read(async (c) => {
        const { config, findings } = await detail(c, formId, mappingId);
        const blocking = findings.filter(
          (f) => f.severity === 'ERROR' && DICTIONARY_ERRORS.has(f.code),
        );
        if (blocking.length) {
          throw conflict(
            'MAPPING_INCOMPLETE',
            'Fix the mapping problems before previewing a record.',
            blocking.map((f) => ({ field: f.path, message: f.code, detail: f.message })),
          );
        }
        const missing = config.main.key.filter(
          (column) => key[column] === undefined || key[column] === '',
        );
        if (missing.length) throw invalid('key', `Enter ${missing.join(', ')}.`);
        const record = await assembleRecord((spec) => dictionary.fetchRows(c, spec), config, key);
        return { ...record, findings };
      });
    },

    // --- review and publication --------------------------------------------------------------------
    async transition(actor, formId, mappingId, action, { rowVersion, comment }) {
      await write(async (c) => {
        await requireForm(c, formId, { forUpdate: true });
        const mapping = await requireMapping(c, formId, mappingId);
        await publication.transition(c, {
          type: 'MAPPING',
          versionId: mappingId,
          action,
          actor,
          rowVersion,
          comment,
          hooks: {
            beforeSubmit: () => validate(c, mapping.config),
            beforePublish: async () => [
              ...(await validate(c, mapping.config)),
              ...(await workflowCompatibility(c, formId, mapping.config)),
            ],
            beforeRetire: async () => {
              const form = await forms.findForm(c, formId);
              if (form.publishedWorkflowCount > 0) {
                throw conflict(
                  'MAPPING_IN_USE',
                  'Published workflows use this form. Publish a newer mapping instead of retiring it.',
                );
              }
            },
          },
        });
      });
      audit(`WF2_MAPPING_${action}`, { formId, mappingId, actorUserId: actor.userId });
      return read((c) => detail(c, formId, mappingId));
    },

    async history(formId, mappingId) {
      return read(async (c) => {
        await requireMapping(c, formId, mappingId);
        return publication.listReviews(c, 'MAPPING', mappingId);
      });
    },

    /** Published mapping of a form with its findings (used by designer, simulation and runtime). */
    async publishedMapping(c, formId) {
      const mapping = await repository.findPublishedMapping(c, formId);
      return mapping ? { ...mapping, findings: await validate(c, mapping.config) } : null;
    },

    hasErrors,
  };
}
