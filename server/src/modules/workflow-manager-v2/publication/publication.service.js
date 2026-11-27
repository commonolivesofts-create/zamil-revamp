import { LIFECYCLE } from '../wf2.catalog.js';
import { conflict, forbidden, invalid, notFound, stale } from '../wf2.errors.js';
import * as defaultVersions from './versions.repository.js';

/*
 * Maker/checker lifecycle shared by every versioned V2 configuration object (A09):
 *
 *   DRAFT --submit--> REVIEW --approve--> APPROVED --publish--> PUBLISHED --retire--> RETIRED
 *     ^                 |  \--request changes (comment required)--> DRAFT
 *     \----withdraw-----/   (submitter only)
 *
 * - Only DRAFT content can change (repositories enforce it), so what is approved is exactly what
 *   was submitted, and what is published is exactly what was approved (same CONFIG_SHA256).
 * - The reviewer must be independent: never the version's creator nor its submitter (CFG-11).
 * - Publishing retires the previously published sibling in the same transaction; running
 *   requests keep the version they pinned (CFG-12).
 * - Hooks let each object type add rules: beforeSubmit/beforePublish return findings (any ERROR
 *   blocks), beforeRetire may throw.
 * Every transition is recorded in XX_ZRV_WF2_REVIEWS. Callers run it inside their transaction.
 *
 * No reviews (owner decisions 2026-11-27): a form is set up once — register, data mapping, email
 * templates, workflow, simulate, publish. PUBLISH_DIRECT takes a mapping, workflow or email
 * template from DRAFT (or a REVIEW/APPROVED left from before) straight to PUBLISHED after the same
 * checks as publishing (beforePublish), retires the previously published version and is recorded
 * as a PUBLISH review entry. The review actions stay only to finish versions already in review.
 */
const ACTIONS = Object.freeze({
  SUBMIT: { from: LIFECYCLE.DRAFT, to: LIFECYCLE.REVIEW, stamp: 'SUBMIT' },
  WITHDRAW: { from: LIFECYCLE.REVIEW, to: LIFECYCLE.DRAFT },
  APPROVE: { from: LIFECYCLE.REVIEW, to: LIFECYCLE.APPROVED, independent: true },
  REQUEST_CHANGES: {
    from: LIFECYCLE.REVIEW,
    to: LIFECYCLE.DRAFT,
    independent: true,
    comment: true,
  },
  PUBLISH: { from: LIFECYCLE.APPROVED, to: LIFECYCLE.PUBLISHED, stamp: 'PUBLISH' },
  RETIRE: { from: LIFECYCLE.PUBLISHED, to: LIFECYCLE.RETIRED, stamp: 'RETIRE' },
  // Also finishes versions sent for review before reviews were dropped.
  PUBLISH_DIRECT: {
    from: [LIFECYCLE.DRAFT, LIFECYCLE.REVIEW, LIFECYCLE.APPROVED],
    to: LIFECYCLE.PUBLISHED,
    stamp: 'PUBLISH',
    types: ['MAPPING', 'WORKFLOW', 'TEMPLATE'],
    record: 'PUBLISH',
  },
});
export const PUBLICATION_ACTIONS = Object.freeze(Object.keys(ACTIONS));

const blocked = (code, message, findings) =>
  conflict(
    code,
    message,
    findings
      .filter((f) => f.severity === 'ERROR')
      .map((f) => ({ field: f.path, message: f.code, detail: f.message })),
  );

export function createPublication({ versions = defaultVersions } = {}) {
  /**
   * @param {object} c open transaction connection
   * @param {object} args
   * @param {'MAPPING'|'WORKFLOW'|'TEMPLATE'} args.type
   * @param {string} args.versionId
   * @param {keyof ACTIONS} args.action
   * @param {object} args.actor { userId }
   * @param {number} args.rowVersion
   * @param {string|null} args.comment
   * @param {object} [args.hooks] { beforeSubmit, beforePublish, beforeRetire }
   */
  async function transition(
    c,
    { type, versionId, action, actor, rowVersion, comment = null, hooks = {} },
  ) {
    const rule = ACTIONS[action];
    if (!rule) throw invalid('action', 'UNKNOWN_ACTION');
    if (rule.types && !rule.types.includes(type)) throw invalid('action', 'UNKNOWN_ACTION');
    const version = await versions.lockVersion(c, type, versionId);
    if (!version) throw notFound('Version');
    if (version.rowVersion !== rowVersion) throw stale('version');
    const froms = [].concat(rule.from);
    if (!froms.includes(version.lifecycleState)) {
      throw conflict(
        'INVALID_LIFECYCLE_STATE',
        `This version is ${version.lifecycleState.toLowerCase()}; it cannot be ${action.toLowerCase().replace('_', ' ')}ed now.`,
      );
    }
    if (rule.comment && !comment) throw invalid('comment', 'COMMENT_REQUIRED');
    if (rule.independent && [version.createdBy, version.submittedBy].includes(actor.userId)) {
      throw forbidden(
        'An independent reviewer must review this version: you created or submitted it.',
      );
    }
    if (action === 'WITHDRAW' && version.submittedBy !== actor.userId) {
      throw forbidden('Only the person who submitted this version can withdraw it.');
    }
    if (action === 'SUBMIT' && hooks.beforeSubmit) {
      const findings = await hooks.beforeSubmit(c, version);
      if (findings.some((f) => f.severity === 'ERROR')) {
        throw blocked(
          'VERSION_NOT_VALID',
          'Fix the listed problems before submitting for review.',
          findings,
        );
      }
    }
    const publishing = rule.to === LIFECYCLE.PUBLISHED;
    if (publishing && hooks.beforePublish) {
      const findings = await hooks.beforePublish(c, version);
      if (findings.some((f) => f.severity === 'ERROR')) {
        throw blocked(
          'VERSION_NOT_PUBLISHABLE',
          action === 'PUBLISH'
            ? 'This version can no longer be published as approved.'
            : 'Fix the listed problems before publishing.',
          findings,
        );
      }
    }
    if (action === 'RETIRE' && hooks.beforeRetire) await hooks.beforeRetire(c, version);

    let current = rowVersion;
    if (publishing) {
      await versions.retirePublishedSibling(c, type, {
        parentId: version.parentId,
        exceptId: versionId,
        actorUserId: actor.userId,
      });
    }
    const changed = await versions.transition(c, type, versionId, {
      from: version.lifecycleState,
      to: rule.to,
      rowVersion: current,
      actorUserId: actor.userId,
      stamp: rule.stamp,
    });
    if (!changed) throw stale('version');
    current += 1;
    await versions.insertReview(c, {
      type,
      versionId,
      action: rule.record ?? action,
      from: version.lifecycleState,
      to: rule.to,
      sha256: version.configSha256,
      comment,
      actorUserId: actor.userId,
    });
    return { ...version, lifecycleState: rule.to, rowVersion: current };
  }

  return { transition, listReviews: versions.listReviews };
}
