// Permission keys shared by the hub APIs and web apps. Security Administration (the main Zamil
// server) is the only place permissions are granted; a hub only reads the effective permissions
// of the signed-in user for its own module (see zamil.ts) and checks them here.
//
// Pure TypeScript with erasable syntax only: no runtime dependencies, so every hub (Node and
// browser) can import it and `node --test` runs it without a build step.

/** The Security Administration module code of each hub (XX_ZRV_APP_MODULES.MODULE_CODE). */
export const HUB_MODULES = ['TRAINING_HUB', 'EXPENSE_HUB', 'ATTENDANCE'] as const;
export type HubModule = (typeof HUB_MODULES)[number];

/** Error detail `reason` when the user is signed in to Zamil but has no access to this hub. */
export const NO_HUB_ACCESS = 'NO_HUB_ACCESS';

const CODE = '[A-Z][A-Z0-9_]*';
const PERMISSION_KEY = new RegExp(`^${CODE}\\.${CODE}:${CODE}$`);

/** `MODULE.RESOURCE:ACTION`, the same key format as the main server (authorization.service.js). */
export function permissionKey(module: HubModule, resource: string, action: string): string {
  const key = `${module}.${resource}:${action}`;
  if (!PERMISSION_KEY.test(key)) throw new Error(`Invalid permission key: ${key}`);
  return key;
}

/** The permission that lets a user open the hub at all (resource HUB, action VIEW). */
export const hubAccessPermission = (module: HubModule): string =>
  permissionKey(module, 'HUB', 'VIEW');

/** Whether a well-formed key belongs to the given hub module. */
export const isModulePermission = (module: HubModule, key: unknown): key is string =>
  typeof key === 'string' && PERMISSION_KEY.test(key) && key.startsWith(`${module}.`);

/** Deny by default: only an exact key in the list allows. */
export function hasPermission(permissions: readonly string[] | undefined, key: string): boolean {
  return Array.isArray(permissions) && permissions.includes(key);
}
