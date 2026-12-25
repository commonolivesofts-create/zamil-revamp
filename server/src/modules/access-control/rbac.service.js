import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../database/oracle.js';
import { AppError } from '../../shared/errors/AppError.js';
import { ACTOR_TYPES, AUDIT_EVENTS, AUDIT_OUTCOMES } from '../audit/securityAudit.service.js';
import { PRIVILEGE_CLASSIFICATION } from '../auth/auth.policy.js';
import { permissionLabel } from './authorization.service.js';
import { coversBusinessUnits } from './businessUnits.js';
import * as defaultRepository from './rbac.repository.js';
import { ADMINISTRATOR_ROLES } from './securityCatalog.js';

/*
 * RBAC administration rules (docs/07 §5–§6, §10B). Enforced here, after `authorize` has checked the
 * actor's resource/action permission:
 *   - Protected administrator roles (SUPER_/MAIN_ADMINISTRATOR, ADMINISTRATOR) cannot be renamed,
 *     deactivated or re-activated through the API. SUPER_ADMINISTRATOR is never assigned or
 *     unassigned through the API (reserved for Zaid), and its security permissions are never revoked.
 *   - Only Zaid (protected employee number) manages: MAIN_/ADMINISTRATOR memberships and grants,
 *     SUPER_ADMINISTRATOR grants, accounts that hold a protected role, the security-administration
 *     module, and any security-administration permission (grants, roles containing them, overrides).
 *   - No overrides on Zaid's account; nobody changes their own roles or overrides.
 *   - No escalation: an actor can grant, assign (via a role) or ALLOW only permissions they hold,
 *     for the business units they hold them for.
 * Every change and its RBAC_* audit row commit in one transaction; refusals are audited as
 * ACCESS_DENIED independently of the request.
 */
const PROTECTED_ROLES = new Set(PRIVILEGE_CLASSIFICATION.privilegedRoleCodes);
const SUPER = ADMINISTRATOR_ROLES.SUPER_ADMINISTRATOR;
const isZaid = (user) =>
  PRIVILEGE_CLASSIFICATION.protectedEmployeeNumbers.includes(user.employeeNumber);
const isSecurityModule = (moduleCode) =>
  PRIVILEGE_CLASSIFICATION.securityAdministrationModuleCodes.includes(moduleCode);

const notFound = (what) => new AppError(404, 'RESOURCE_NOT_FOUND', `The ${what} was not found`);
const conflict = (message) => new AppError(409, 'CONFLICT', message);
const inactive = (what) => new AppError(409, 'INACTIVE_TARGET', `The ${what} is not active`);

const REFUSALS = Object.freeze({
  PROTECTED_ROLE: 'Protected administrator roles cannot be changed this way.',
  PROTECTED_ACCOUNT: 'Only the Super Administrator can change this account.',
  PROTECTED_CATALOG: 'The security administration catalogue cannot be changed this way.',
  SUPER_ADMINISTRATOR_ONLY: 'Only the Super Administrator can make this change.',
  SELF_MODIFICATION_FORBIDDEN: 'You cannot change your own roles or permissions.',
  PRIVILEGE_ESCALATION_FORBIDDEN: 'You cannot grant access that you do not hold yourself.',
});

const isUniqueViolation = (error) =>
  error?.errorNum === 1 || /ORA-00001/.test(error?.message ?? '');
const isForeignKeyViolation = (error) =>
  error?.errorNum === 2292 || /ORA-02292/.test(error?.message ?? '');

export function createRbacService({
  repository = defaultRepository,
  authorizationService,
  auditService,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
}) {
  const read = (work) => withConnection(POOLS.LOW, work);

  async function refuse(
    actor,
    reasonCode,
    context,
    { target = null, subjectUserId = null, details = null } = {},
  ) {
    await auditService.recordIndependently({
      eventCode: AUDIT_EVENTS.ACCESS_DENIED,
      outcome: AUDIT_OUTCOMES.DENIED,
      actorType: ACTOR_TYPES.USER,
      actorUserId: actor.userId,
      subjectUserId: subjectUserId ?? actor.userId,
      target,
      reasonCode,
      details,
      context,
    });
    throw new AppError(403, reasonCode, REFUSALS[reasonCode]);
  }

  /** Runs a change and, if it changed anything, its audit row in the same transaction. */
  async function change(actor, context, work, uniqueMessage) {
    try {
      return await withTransaction(POOLS.LOW, async (connection) => {
        const result = await work(connection);
        if (result.audit) {
          await auditService.record(connection, {
            outcome: AUDIT_OUTCOMES.SUCCESS,
            actorType: ACTOR_TYPES.USER,
            actorUserId: actor.userId,
            subjectUserId: actor.userId,
            context,
            ...result.audit,
          });
        }
        return result.value;
      });
    } catch (error) {
      if (uniqueMessage && isUniqueViolation(error)) throw conflict(uniqueMessage);
      throw error;
    }
  }

  /** Runs a bounded batch and writes each audit event in the same transaction. */
  async function changeMany(actor, context, work) {
    return withTransaction(POOLS.LOW, async (connection) => {
      const result = await work(connection);
      for (const event of result.audits) {
        await auditService.record(connection, {
          outcome: AUDIT_OUTCOMES.SUCCESS,
          actorType: ACTOR_TYPES.USER,
          actorUserId: actor.userId,
          subjectUserId: actor.userId,
          context,
          ...event,
        });
      }
      return result.value;
    });
  }

  /** A refusal found by the re-check inside the write transaction (see recheck()). */
  class Recheck extends Error {
    constructor(reasonCode, details = null) {
      super(reasonCode);
      this.reasonCode = reasonCode;
      this.details = details;
    }
  }

  /**
   * The first of `permissions` the actor does not hold for all of `businessUnits` (null = every
   * unit), or undefined. Their permissions are read once, however many are passed on.
   */
  async function firstNotHeld(actor, permissions, businessUnits, connection = undefined) {
    if (!permissions.length) return undefined;
    const own = new Map(
      (await authorizationService.effectivePermissions(actor.userId, { connection })).map((p) => [
        permissionLabel(p),
        p.businessUnits,
      ]),
    );
    return permissions.find((permission) => {
      const key = permissionLabel(permission);
      return !own.has(key) || !coversBusinessUnits(own.get(key), businessUnits);
    });
  }

  /**
   * Re-checks, inside the write transaction and under row locks, what the pre-checks read on
   * other connections: another administrator may have granted the role a new permission, made
   * the target privileged, or revoked the actor's own permission in between. Locking the role
   * (and the target user) serialises this change with concurrent grants and assignments.
   * `roleGrants` re-reads the role's active grants (assigning a role passes on all of them).
   */
  async function recheck(
    c,
    actor,
    { roleId = null, userId = null, permissions = [], roleGrants = false, businessUnits = null },
  ) {
    if (roleId) await repository.lockRole(c, roleId);
    if (userId) {
      await repository.lockUser(c, userId);
      const target = await repository.findUser(c, userId);
      if (!target) throw notFound('user');
      const isProtected =
        isZaid(target) || target.isPrivilegedRoleMember || target.hasSecurityAdministration;
      if (isProtected && !isZaid(actor)) throw new Recheck('PROTECTED_ACCOUNT');
    }
    if (isZaid(actor)) return;
    const toCheck = roleGrants
      ? [...permissions, ...(await repository.listActiveRoleGrantKeys(c, roleId))]
      : permissions;
    const security = toCheck.find((p) => isSecurityModule(p.moduleCode));
    if (security) {
      throw new Recheck('SUPER_ADMINISTRATOR_ONLY', { permission: permissionLabel(security) });
    }
    const missing = await firstNotHeld(actor, toCheck, businessUnits, c);
    if (missing) {
      throw new Recheck('PRIVILEGE_ESCALATION_FORBIDDEN', { permission: permissionLabel(missing) });
    }
  }

  /** change() whose re-check refusals are audited and answered like the pre-check refusals. */
  async function checkedChange(actor, context, denial, work, uniqueMessage) {
    try {
      return await change(actor, context, work, uniqueMessage);
    } catch (error) {
      if (error instanceof Recheck) {
        await refuse(actor, error.reasonCode, context, { ...denial, details: error.details });
      }
      throw error;
    }
  }

  async function loadRole(roleId) {
    const role = await read((c) => repository.findRole(c, roleId));
    if (!role) throw notFound('role');
    return role;
  }

  async function loadPermission(permissionId) {
    const permission = await read((c) => repository.findPermission(c, permissionId));
    if (!permission) throw notFound('permission');
    return permission;
  }

  /** Target account checks shared by role and override administration. */
  async function loadTarget(actor, userId, context, { overrides = false } = {}) {
    const target = await read((c) => repository.findUser(c, userId));
    if (!target) throw notFound('user');
    const denial = { subjectUserId: target.userId, target: { type: 'USER', id: target.userId } };
    if (target.userId === actor.userId) {
      await refuse(actor, 'SELF_MODIFICATION_FORBIDDEN', context, denial);
    }
    if (overrides && isZaid(target)) await refuse(actor, 'PROTECTED_ACCOUNT', context, denial);
    // Same classification as sessions and user administration: an effective protected role or any
    // effective security-administration permission makes the account an administrator account.
    const isProtected =
      isZaid(target) || target.isPrivilegedRoleMember || target.hasSecurityAdministration;
    if (isProtected && !isZaid(actor)) await refuse(actor, 'PROTECTED_ACCOUNT', context, denial);
    return target;
  }

  /**
   * The actor may only pass on permissions they hold, for business units they hold them for;
   * security permissions are Zaid's alone.
   */
  async function assertMayGrant(actor, permissions, context, denial, businessUnits = null) {
    if (isZaid(actor)) return;
    const security = permissions.find((p) => isSecurityModule(p.moduleCode));
    if (security) {
      await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, {
        ...denial,
        details: { permission: permissionLabel(security) },
      });
    }
    const missing = await firstNotHeld(actor, permissions, businessUnits);
    if (missing) {
      await refuse(actor, 'PRIVILEGE_ESCALATION_FORBIDDEN', context, {
        ...denial,
        details: { permission: permissionLabel(missing) },
      });
    }
  }

  async function assertRoleChangeable(actor, role, context) {
    if (PROTECTED_ROLES.has(role.roleCode)) {
      await refuse(actor, 'PROTECTED_ROLE', context, { target: { type: 'ROLE', id: role.roleId } });
    }
  }

  /** Grants on protected roles: SUPER_ADMINISTRATOR/MAIN/ADMINISTRATOR only by Zaid. */
  async function assertRoleGrantsChangeable(actor, role, context) {
    if (PROTECTED_ROLES.has(role.roleCode) && !isZaid(actor)) {
      await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, {
        target: { type: 'ROLE', id: role.roleId },
      });
    }
  }

  return {
    // --- Roles ---------------------------------------------------------------------------------
    listRoles: (page) => read((c) => repository.listRoles(c, page)),

    async createRole(actor, { roleCode, roleName, description }, context) {
      const roleId = await change(
        actor,
        context,
        async (c) => {
          const id = await repository.insertRole(c, {
            roleCode,
            roleName,
            description: description ?? null,
            actorUserId: actor.userId,
          });
          return {
            value: id,
            audit: {
              eventCode: AUDIT_EVENTS.RBAC_ROLE_CREATED,
              target: { type: 'ROLE', id },
              details: { roleCode },
            },
          };
        },
        'A role with this code already exists',
      );
      return loadRole(roleId);
    },

    async updateRole(actor, roleId, changes, context) {
      const role = await loadRole(roleId);
      await assertRoleChangeable(actor, role, context);
      await change(actor, context, async (c) => {
        await repository.updateRole(c, {
          roleId,
          roleName: changes.roleName ?? role.roleName,
          description: changes.description === undefined ? role.description : changes.description,
          actorUserId: actor.userId,
        });
        return {
          audit: {
            eventCode: AUDIT_EVENTS.RBAC_ROLE_UPDATED,
            target: { type: 'ROLE', id: roleId },
            details: { roleCode: role.roleCode, fields: Object.keys(changes).sort() },
          },
        };
      });
      return loadRole(roleId);
    },

    async setRoleActive(actor, roleId, isActive, context) {
      const role = await loadRole(roleId);
      await assertRoleChangeable(actor, role, context);
      await change(actor, context, async (c) => {
        const changed = await repository.setActive(c, {
          entity: 'ROLE',
          id: roleId,
          isActive,
          actorUserId: actor.userId,
        });
        return {
          audit: changed && {
            eventCode: isActive
              ? AUDIT_EVENTS.RBAC_ROLE_ACTIVATED
              : AUDIT_EVENTS.RBAC_ROLE_DEACTIVATED,
            target: { type: 'ROLE', id: roleId },
            details: { roleCode: role.roleCode },
          },
        };
      });
      return loadRole(roleId);
    },

    async deleteRole(actor, roleId, context) {
      const role = await loadRole(roleId);
      await assertRoleChangeable(actor, role, context);

      let deleted;
      try {
        deleted = await change(actor, context, async (c) => {
          const outcome = await repository.deleteRole(c, { roleId });
          if (outcome.status === 'NOT_FOUND') throw notFound('role');
          if (outcome.status === 'ACTIVE') {
            throw conflict('Only inactive roles can be deleted.');
          }
          if (outcome.status === 'REFERENCED') {
            const references = [
              outcome.userAssignments > 0 &&
                `${outcome.userAssignments} active user-role assignment${outcome.userAssignments === 1 ? '' : 's'}`,
              outcome.permissionGrants > 0 &&
                `${outcome.permissionGrants} active role-permission grant${outcome.permissionGrants === 1 ? '' : 's'}`,
            ].filter(Boolean);
            throw conflict(
              `This role still has ${references.join(' and ')}; revoke or unassign them before deleting it.`,
            );
          }

          return {
            value: true,
            audit: {
              eventCode: AUDIT_EVENTS.RBAC_CATALOG_CHANGED,
              target: { type: 'ROLE', id: roleId },
              reasonCode: 'ROLE_DELETED',
              details: {
                roleCode: role.roleCode,
                removedInactiveUserAssignments: outcome.removedReferences?.userAssignments ?? 0,
                removedInactivePermissionGrants: outcome.removedReferences?.permissionGrants ?? 0,
              },
            },
          };
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          throw conflict(
            'This role still has active user assignments or permission grants. Revoke or unassign them before deleting it.',
          );
        }
        throw error;
      }

      return { roleId, deleted };
    },

    // --- Permission catalogue ------------------------------------------------------------------
    getCatalog: () => read((c) => repository.listCatalog(c)),

    async createModule(actor, input, context) {
      const moduleId = await change(
        actor,
        context,
        async (c) => {
          const id = await repository.insertModule(c, {
            moduleCode: input.moduleCode,
            moduleName: input.moduleName,
            description: input.description ?? null,
            displayOrder: input.displayOrder ?? 0,
            actorUserId: actor.userId,
          });
          return {
            value: id,
            audit: {
              eventCode: AUDIT_EVENTS.RBAC_CATALOG_CHANGED,
              target: { type: 'APP_MODULE', id },
              reasonCode: 'MODULE_CREATED',
              details: { moduleCode: input.moduleCode },
            },
          };
        },
        'A module with this code already exists',
      );
      return { moduleId, moduleCode: input.moduleCode };
    },

    async createResource(actor, moduleId, input, context) {
      const module = await read((c) => repository.findModule(c, moduleId));
      if (!module) throw notFound('module');
      if (isSecurityModule(module.moduleCode) && !isZaid(actor)) {
        await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, {
          target: { type: 'APP_MODULE', id: moduleId },
        });
      }
      const resourceId = await change(
        actor,
        context,
        async (c) => {
          const id = await repository.insertResource(c, {
            moduleId,
            resourceCode: input.resourceCode,
            resourceName: input.resourceName,
            description: input.description ?? null,
            actorUserId: actor.userId,
          });
          return {
            value: id,
            audit: {
              eventCode: AUDIT_EVENTS.RBAC_CATALOG_CHANGED,
              target: { type: 'RESOURCE', id },
              reasonCode: 'RESOURCE_CREATED',
              details: { moduleCode: module.moduleCode, resourceCode: input.resourceCode },
            },
          };
        },
        'A resource with this code already exists in the module',
      );
      return { resourceId, moduleCode: module.moduleCode, resourceCode: input.resourceCode };
    },

    async createPermission(actor, resourceId, input, context) {
      const resource = await read((c) => repository.findResource(c, resourceId));
      if (!resource) throw notFound('resource');
      if (isSecurityModule(resource.moduleCode) && !isZaid(actor)) {
        await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, {
          target: { type: 'RESOURCE', id: resourceId },
        });
      }
      const key = { moduleCode: resource.moduleCode, resourceCode: resource.resourceCode };
      const permissionId = await change(
        actor,
        context,
        async (c) => {
          const id = await repository.insertPermission(c, {
            resourceId,
            actionCode: input.actionCode,
            description: input.description ?? null,
            actorUserId: actor.userId,
          });
          return {
            value: id,
            audit: {
              eventCode: AUDIT_EVENTS.RBAC_CATALOG_CHANGED,
              target: { type: 'PERMISSION', id },
              reasonCode: 'PERMISSION_CREATED',
              details: { permission: permissionLabel({ ...key, actionCode: input.actionCode }) },
            },
          };
        },
        'This action already exists for the resource',
      );
      return { permissionId, ...key, actionCode: input.actionCode };
    },

    /** Activates/deactivates a module, resource or permission (never in the security module). */
    async setCatalogActive(actor, entity, id, isActive, context) {
      const lookup = {
        MODULE: () => read((c) => repository.findModule(c, id)),
        RESOURCE: () => read((c) => repository.findResource(c, id)),
        PERMISSION: () => read((c) => repository.findPermission(c, id)),
      }[entity];
      const item = await lookup();
      if (!item) throw notFound(entity.toLowerCase());
      const target = { type: entity === 'MODULE' ? 'APP_MODULE' : entity, id };
      if (isSecurityModule(item.moduleCode)) {
        await refuse(actor, 'PROTECTED_CATALOG', context, { target });
      }
      const changed = await change(actor, context, async (c) => {
        const updated = await repository.setActive(c, {
          entity,
          id,
          isActive,
          actorUserId: actor.userId,
        });
        return {
          value: updated,
          audit: updated && {
            eventCode: AUDIT_EVENTS.RBAC_CATALOG_CHANGED,
            target,
            reasonCode: `${entity}_${isActive ? 'ACTIVATED' : 'DEACTIVATED'}`,
          },
        };
      });
      return { [`${entity.toLowerCase()}Id`]: id, isActive, changed };
    },

    /** Deletes an inactive catalog entry; permission deletion also removes all linked grants and overrides. */
    async deleteCatalogEntry(actor, entity, id, context) {
      const lookup = {
        MODULE: () => read((c) => repository.findModule(c, id)),
        RESOURCE: () => read((c) => repository.findResource(c, id)),
        PERMISSION: () => read((c) => repository.findPermission(c, id)),
      }[entity];
      if (!lookup) throw new Error(`Unsupported catalogue entity ${entity}`);

      const item = await lookup();
      if (!item) throw notFound(entity.toLowerCase());
      const target = { type: entity === 'MODULE' ? 'APP_MODULE' : entity, id };
      if (isSecurityModule(item.moduleCode)) {
        await refuse(actor, 'PROTECTED_CATALOG', context, { target });
      }

      let result;
      try {
        result = await change(actor, context, async (c) => {
          const outcome = await repository.deleteCatalogEntry(c, { entity, id });
          if (outcome.status === 'NOT_FOUND') throw notFound(entity.toLowerCase());
          if (outcome.status === 'ACTIVE') {
            throw conflict(`Only inactive ${entity.toLowerCase()} entries can be deleted.`);
          }
          if (outcome.status === 'REFERENCED') {
            throw conflict(
              `This ${entity.toLowerCase()} still has ${outcome.references}; remove them before deleting it.`,
            );
          }

          const details =
            entity === 'PERMISSION'
              ? {
                  permission: permissionLabel({
                    moduleCode: outcome.entry.moduleCode,
                    resourceCode: outcome.entry.resourceCode,
                    actionCode: outcome.entry.actionCode,
                  }),
                  removedRoleGrantCount: outcome.removedReferences?.roleGrants ?? 0,
                  removedUserOverrideCount: outcome.removedReferences?.userOverrides ?? 0,
                }
              : entity === 'RESOURCE'
                ? {
                    moduleCode: outcome.entry.moduleCode,
                    resourceCode: outcome.entry.resourceCode,
                  }
                : { moduleCode: outcome.entry.moduleCode };

          return {
            value: true,
            audit: {
              eventCode: AUDIT_EVENTS.RBAC_CATALOG_CHANGED,
              target,
              reasonCode: `${entity}_DELETED`,
              details,
            },
          };
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          throw conflict('This catalogue entry still has dependent records and cannot be deleted.');
        }
        throw error;
      }

      return { [`${entity.toLowerCase()}Id`]: id, deleted: result };
    },

    /** Applies a bounded bulk deactivation or deletion to the explicitly selected entries. */
    async bulkCatalogChange(actor, { action, entries }, context) {
      const items = await read(async (c) => {
        const result = [];
        for (const entry of entries) {
          const lookup = {
            MODULE: () => repository.findModule(c, entry.id),
            RESOURCE: () => repository.findResource(c, entry.id),
            PERMISSION: () => repository.findPermission(c, entry.id),
          }[entry.entity];
          const item = await lookup();
          if (!item) throw notFound(entry.entity.toLowerCase());
          result.push({ ...entry, item });
        }
        return result;
      });

      for (const entry of items) {
        if (isSecurityModule(entry.item.moduleCode)) {
          await refuse(actor, 'PROTECTED_CATALOG', context, {
            target: {
              type: entry.entity === 'MODULE' ? 'APP_MODULE' : entry.entity,
              id: entry.id,
            },
          });
        }
      }

      if (action === 'DEACTIVATE') {
        return changeMany(actor, context, async (c) => {
          const audits = [];
          const changedEntries = [];
          for (const entry of items) {
            const changed = await repository.setActive(c, {
              entity: entry.entity,
              id: entry.id,
              isActive: false,
              actorUserId: actor.userId,
            });
            if (!changed) continue;
            changedEntries.push({ entity: entry.entity, id: entry.id });
            audits.push({
              eventCode: AUDIT_EVENTS.RBAC_CATALOG_CHANGED,
              target: {
                type: entry.entity === 'MODULE' ? 'APP_MODULE' : entry.entity,
                id: entry.id,
              },
              reasonCode: `${entry.entity}_DEACTIVATED`,
            });
          }
          return {
            value: { action, changedCount: changedEntries.length, changedEntries },
            audits,
          };
        });
      }

      const deleteOrder = { PERMISSION: 0, RESOURCE: 1, MODULE: 2 };
      const ordered = [...items].sort(
        (left, right) => deleteOrder[left.entity] - deleteOrder[right.entity],
      );
      try {
        return await changeMany(actor, context, async (c) => {
          const audits = [];
          const deletedEntries = [];
          for (const entry of ordered) {
            const outcome = await repository.deleteCatalogEntry(c, {
              entity: entry.entity,
              id: entry.id,
            });
            if (outcome.status === 'NOT_FOUND') throw notFound(entry.entity.toLowerCase());
            if (outcome.status === 'ACTIVE') {
              throw conflict(`Only inactive ${entry.entity.toLowerCase()} entries can be deleted.`);
            }
            if (outcome.status === 'REFERENCED') {
              throw conflict(
                `This ${entry.entity.toLowerCase()} still has ${outcome.references}; remove them before deleting it.`,
              );
            }

            const details =
              entry.entity === 'PERMISSION'
                ? {
                    permission: permissionLabel({
                      moduleCode: outcome.entry.moduleCode,
                      resourceCode: outcome.entry.resourceCode,
                      actionCode: outcome.entry.actionCode,
                    }),
                    removedRoleGrantCount: outcome.removedReferences?.roleGrants ?? 0,
                    removedUserOverrideCount: outcome.removedReferences?.userOverrides ?? 0,
                  }
                : entry.entity === 'RESOURCE'
                  ? {
                      moduleCode: outcome.entry.moduleCode,
                      resourceCode: outcome.entry.resourceCode,
                    }
                  : { moduleCode: outcome.entry.moduleCode };

            deletedEntries.push({ entity: entry.entity, id: entry.id });
            audits.push({
              eventCode: AUDIT_EVENTS.RBAC_CATALOG_CHANGED,
              target: {
                type: entry.entity === 'MODULE' ? 'APP_MODULE' : entry.entity,
                id: entry.id,
              },
              reasonCode: `${entry.entity}_DELETED`,
              details,
            });
          }
          return {
            value: { action, changedCount: deletedEntries.length, changedEntries: deletedEntries },
            audits,
          };
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          throw conflict(
            'A selected catalogue entry still has dependent records and cannot be deleted.',
          );
        }
        throw error;
      }
    },

    // --- Role permissions --------------------------------------------------------------------------
    async listRolePermissions(roleId) {
      await loadRole(roleId);
      return read((c) => repository.listRolePermissions(c, roleId));
    },

    async grantRolePermission(actor, roleId, permissionId, context) {
      const role = await loadRole(roleId);
      const permission = await loadPermission(permissionId);
      await assertRoleGrantsChangeable(actor, role, context);
      if (!role.isActive) throw inactive('role');
      if (!permission.chainActive) throw inactive('permission');
      // Security permissions on a non-protected role would create privileged users outside the
      // administrator hierarchy: Zaid only (assertMayGrant).
      const roleDenial = { target: { type: 'ROLE', id: roleId } };
      await assertMayGrant(actor, [permission], context, roleDenial);

      const changed = await checkedChange(actor, context, roleDenial, async (c) => {
        await recheck(c, actor, { roleId, permissions: [permission] });
        const granted = await repository.grantRolePermission(c, {
          roleId,
          permissionId,
          actorUserId: actor.userId,
        });
        return {
          value: granted,
          audit: granted && {
            eventCode: AUDIT_EVENTS.RBAC_PERMISSION_GRANTED,
            target: { type: 'ROLE', id: roleId },
            details: { roleCode: role.roleCode, permission: permissionLabel(permission) },
          },
        };
      });
      return { roleId, permissionId, granted: true, changed };
    },

    async revokeRolePermission(actor, roleId, permissionId, context) {
      const role = await loadRole(roleId);
      const permission = await loadPermission(permissionId);
      // The Super Administrator must never lose security administration (lockout protection).
      if (role.roleCode === SUPER && isSecurityModule(permission.moduleCode)) {
        await refuse(actor, 'PROTECTED_ROLE', context, { target: { type: 'ROLE', id: roleId } });
      }
      await assertRoleGrantsChangeable(actor, role, context);
      if (isSecurityModule(permission.moduleCode) && !isZaid(actor)) {
        await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, {
          target: { type: 'ROLE', id: roleId },
        });
      }

      const changed = await change(actor, context, async (c) => {
        const revoked = await repository.revokeRolePermission(c, {
          roleId,
          permissionId,
          actorUserId: actor.userId,
        });
        return {
          value: revoked,
          audit: revoked && {
            eventCode: AUDIT_EVENTS.RBAC_PERMISSION_REVOKED,
            target: { type: 'ROLE', id: roleId },
            details: { roleCode: role.roleCode, permission: permissionLabel(permission) },
          },
        };
      });
      return { roleId, permissionId, granted: false, changed };
    },

    async bulkRevokeRolePermissions(actor, roleId, permissionIds, context) {
      const role = await loadRole(roleId);
      const permissions = await read(async (c) => {
        const result = [];
        for (const permissionId of permissionIds) {
          const permission = await repository.findPermission(c, permissionId);
          if (!permission) throw notFound('permission');
          result.push(permission);
        }
        return result;
      });

      if (
        role.roleCode === SUPER &&
        permissions.some((permission) => isSecurityModule(permission.moduleCode))
      ) {
        await refuse(actor, 'PROTECTED_ROLE', context, { target: { type: 'ROLE', id: roleId } });
      }
      await assertRoleGrantsChangeable(actor, role, context);
      if (
        !isZaid(actor) &&
        permissions.some((permission) => isSecurityModule(permission.moduleCode))
      ) {
        await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, {
          target: { type: 'ROLE', id: roleId },
        });
      }

      return changeMany(actor, context, async (c) => {
        await repository.lockRole(c, roleId);
        const audits = [];
        const changedPermissionIds = [];
        for (let index = 0; index < permissionIds.length; index += 1) {
          const permissionId = permissionIds[index];
          const permission = permissions[index];
          const revoked = await repository.revokeRolePermission(c, {
            roleId,
            permissionId,
            actorUserId: actor.userId,
          });
          if (!revoked) continue;
          changedPermissionIds.push(permissionId);
          audits.push({
            eventCode: AUDIT_EVENTS.RBAC_PERMISSION_REVOKED,
            target: { type: 'ROLE', id: roleId },
            details: { roleCode: role.roleCode, permission: permissionLabel(permission) },
          });
        }
        return {
          value: {
            roleId,
            changedCount: changedPermissionIds.length,
            unchangedCount: permissionIds.length - changedPermissionIds.length,
            changedPermissionIds,
          },
          audits,
        };
      });
    },

    // --- User roles --------------------------------------------------------------------------------
    async listUserRoles(userId) {
      const user = await read((c) => repository.findUser(c, userId));
      if (!user) throw notFound('user');
      return read((c) => repository.listUserRoles(c, userId));
    },

    async assignUserRole(
      actor,
      userId,
      roleId,
      { expiresAt = null, businessUnits = null },
      context,
    ) {
      const role = await loadRole(roleId);
      const denial = { target: { type: 'ROLE', id: roleId }, subjectUserId: userId };
      if (role.roleCode === SUPER) await refuse(actor, 'PROTECTED_ROLE', context, denial);
      if (PROTECTED_ROLES.has(role.roleCode) && !isZaid(actor)) {
        await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, denial);
      }
      const target = await loadTarget(actor, userId, context);
      if (!role.isActive) throw inactive('role');
      if (businessUnits && !role.usesBusinessUnits) {
        throw conflict('This role has no permissions that can be limited to business units.');
      }

      // Assigning a role passes on all of its permissions: the actor must hold every one.
      const grants = await read((c) => repository.listActiveRoleGrantKeys(c, roleId));
      await assertMayGrant(actor, grants, context, denial, businessUnits);

      await checkedChange(actor, context, denial, async (c) => {
        await recheck(c, actor, {
          roleId,
          userId: target.userId,
          roleGrants: true,
          businessUnits,
        });
        await repository.assignUserRole(c, {
          userId: target.userId,
          roleId,
          expiresAt,
          businessUnits,
          actorUserId: actor.userId,
        });
        return {
          audit: {
            eventCode: AUDIT_EVENTS.RBAC_ROLE_ASSIGNED,
            subjectUserId: target.userId,
            target: { type: 'ROLE', id: roleId },
            details: {
              roleCode: role.roleCode,
              expiresAt: expiresAt?.toISOString() ?? null,
              businessUnits,
            },
          },
        };
      });
      return {
        userId: target.userId,
        roleId,
        roleCode: role.roleCode,
        assigned: true,
        expiresAt,
        businessUnits,
      };
    },

    async unassignUserRole(actor, userId, roleId, context) {
      const role = await loadRole(roleId);
      const denial = { target: { type: 'ROLE', id: roleId }, subjectUserId: userId };
      if (role.roleCode === SUPER) await refuse(actor, 'PROTECTED_ROLE', context, denial);
      if (PROTECTED_ROLES.has(role.roleCode) && !isZaid(actor)) {
        await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, denial);
      }
      const target = await loadTarget(actor, userId, context);

      const changed = await checkedChange(actor, context, denial, async (c) => {
        await recheck(c, actor, { userId: target.userId });
        const removed = await repository.unassignUserRole(c, {
          userId: target.userId,
          roleId,
          actorUserId: actor.userId,
        });
        return {
          value: removed,
          audit: removed && {
            eventCode: AUDIT_EVENTS.RBAC_ROLE_UNASSIGNED,
            subjectUserId: target.userId,
            target: { type: 'ROLE', id: roleId },
            details: { roleCode: role.roleCode },
          },
        };
      });
      return { userId: target.userId, roleId, assigned: false, changed };
    },

    // --- Overrides -----------------------------------------------------------------------------------
    async listUserOverrides(userId) {
      const user = await read((c) => repository.findUser(c, userId));
      if (!user) throw notFound('user');
      return read((c) => repository.listUserOverrides(c, userId));
    },

    async setOverride(
      actor,
      userId,
      permissionId,
      { effect, justification, expiresAt = null },
      context,
    ) {
      const permission = await loadPermission(permissionId);
      const target = await loadTarget(actor, userId, context, { overrides: true });
      const denial = {
        target: { type: 'PERMISSION', id: permissionId },
        subjectUserId: target.userId,
      };
      if (isSecurityModule(permission.moduleCode) && !isZaid(actor)) {
        await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, denial);
      }
      if (effect === 'ALLOW') await assertMayGrant(actor, [permission], context, denial);

      await checkedChange(actor, context, denial, async (c) => {
        await recheck(c, actor, {
          userId: target.userId,
          permissions: effect === 'ALLOW' ? [permission] : [],
        });
        await repository.setOverride(c, {
          userId: target.userId,
          permissionId,
          effect,
          justification: String(justification ?? '').trim() || null,
          expiresAt,
          actorUserId: actor.userId,
        });
        return {
          audit: {
            eventCode: AUDIT_EVENTS.RBAC_OVERRIDE_SET,
            subjectUserId: target.userId,
            target: { type: 'PERMISSION', id: permissionId },
            details: {
              permission: permissionLabel(permission),
              effect,
              expiresAt: expiresAt?.toISOString() ?? null,
            },
          },
        };
      });
      return { userId: target.userId, permissionId, effect, expiresAt, isActive: true };
    },

    async revokeOverride(actor, userId, permissionId, context) {
      const permission = await loadPermission(permissionId);
      const target = await loadTarget(actor, userId, context, { overrides: true });
      const denial = {
        target: { type: 'PERMISSION', id: permissionId },
        subjectUserId: target.userId,
      };
      if (isSecurityModule(permission.moduleCode) && !isZaid(actor)) {
        await refuse(actor, 'SUPER_ADMINISTRATOR_ONLY', context, denial);
      }
      // Removing a DENY restores access, so it is held to the same no-escalation rule as an ALLOW.
      const current = (await read((c) => repository.listUserOverrides(c, target.userId))).find(
        (item) => item.permissionId === permissionId && item.isActive,
      );
      if (current?.effect === 'DENY') await assertMayGrant(actor, [permission], context, denial);

      const changed = await checkedChange(actor, context, denial, async (c) => {
        await recheck(c, actor, {
          userId: target.userId,
          permissions: current?.effect === 'DENY' ? [permission] : [],
        });
        const revoked = await repository.revokeOverride(c, {
          userId: target.userId,
          permissionId,
          actorUserId: actor.userId,
        });
        return {
          value: revoked,
          audit: revoked && {
            eventCode: AUDIT_EVENTS.RBAC_OVERRIDE_REVOKED,
            subjectUserId: target.userId,
            target: { type: 'PERMISSION', id: permissionId },
            details: { permission: permissionLabel(permission), effect: current?.effect ?? null },
          },
        };
      });
      return { userId: target.userId, permissionId, isActive: false, changed };
    },

    // --- Effective permissions -----------------------------------------------------------------------
    async effectivePermissionsOf(userId) {
      const user = await read((c) => repository.findUser(c, userId));
      if (!user) throw notFound('user');
      return authorizationService.effectivePermissions(userId);
    },
  };
}
