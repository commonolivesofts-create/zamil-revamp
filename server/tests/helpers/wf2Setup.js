/*
 * Shared Workflow Manager V2 test setup: the real Express app over the auth/RBAC doubles and the
 * in-memory V2 repositories, with a few signed-in users holding different V2 roles.
 */
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createFormHandlerRegistry } from '../../src/modules/workflow-manager-v2/integration/formHandlers.js';
import { createAuthStore, testAuthConfig } from './authFakes.js';
import { installRbac, signIn } from './rbacFakes.js';
import { installWf2, installWf2Catalog } from './wf2Fakes.js';

export const BASE = '/api/v1/workflow-v2';

/**
 * @param {object} [options]
 * @param {Record<string, string[]|'ALL'>} [options.roles] role code → permission keys
 * @param {object[]} [options.handlers] form handlers to register
 */
export async function setupWf2({ roles = {}, handlers = [], delivery } = {}) {
  const store = createAuthStore();
  const rbac = installRbac(store, { syncPrivilegeFlags: true });
  rbac.addModule('HR_FORMS', { moduleName: 'HR Forms' });
  rbac.addModule('RETIRED_MODULE', { isActive: false });
  rbac.addModule('SECURITY_ADMINISTRATION');
  rbac.addModule('WORKFLOW_MANAGER');
  const catalog = installWf2Catalog(rbac);
  const wf2 = installWf2(store);
  const formHandlers = createFormHandlerRegistry(handlers);

  let employeeNumber = 3000;
  const users = {};
  const sessions = {};
  // Synthetic display names. The fixture keys double as role handles, so a key such as
  // "mahmood" must not leak into a person's name.
  const displayNames = {
    zaid: 'Requester User',
    mahmood: 'Manager User',
    bader: 'Supervisor User',
    carol: 'Colleague User',
  };
  const allRoles = {
    admin: 'ALL',
    viewer: ['OVERVIEW:VIEW', 'FORMS:VIEW', 'MAPPINGS:VIEW', 'WORKFLOWS:VIEW', 'TEMPLATES:VIEW'],
    nobody: [],
    ...roles,
  };
  for (const [name, keys] of Object.entries(allRoles)) {
    employeeNumber += 1;
    const number = String(employeeNumber);
    store.addEmployee({
      employeeNumber: number,
      username: `user.${number}`,
      fullName: displayNames[name] ?? `${name[0].toUpperCase()}${name.slice(1)} User`,
    });
    const user = store.addUser(number, { passwordHash: 'argon2-hash-placeholder' });
    if (keys.length || keys === 'ALL')
      rbac.assign(user, catalog.role(`WF2_${name.toUpperCase()}`, keys));
    users[name] = user;
    sessions[name] = await signIn(store, user);
  }

  const app = createApp(testAuthConfig(), {
    checkReadiness: async () => ({ LOW: true, HIGH: true }),
    api: {
      db: store.db,
      authRepository: store.authRepository,
      sessionRepository: store.sessionRepository,
      auditRepository: store.auditRepository,
      authorizationRepository: store.authorizationRepository,
      rbacRepository: store.rbacRepository,
      wf2Repositories: wf2.repositories,
      employeeDirectoryRepository: wf2.repositories.directory,
      wf2FormHandlers: formHandlers,
      // Tests check the e-mails right after each step.
      wf2EmailsInBackground: false,
      ...(delivery ? { delivery } : {}),
    },
  });

  const get = (path, as = 'admin') =>
    request(app).get(`${BASE}${path}`).set('Cookie', sessions[as].cookie);
  const send = (method, path, body, as = 'admin') =>
    request(app)
      [method](`${BASE}${path}`)
      .set('Cookie', sessions[as].cookie)
      .set('X-CSRF-Token', sessions[as].csrf)
      .send(body);

  return { store, rbac, wf2, app, users, sessions, get, send, formHandlers };
}
