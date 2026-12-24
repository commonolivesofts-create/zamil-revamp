// The describe / it / expect style of the standalone hub's tests, on node:test and node:assert, so
// its specs run here unchanged. Only the matchers those specs use.
import assert from 'node:assert/strict';
import test from 'node:test';
import { format, isDeepStrictEqual } from 'node:util';

export { afterEach, before as beforeAll, beforeEach, describe } from 'node:test';

const TIMEOUT = 60_000;
export const it = (name, fn, timeout = TIMEOUT) => test(name, { timeout }, () => fn());
it.each =
  (rows) =>
  (name, fn, timeout = TIMEOUT) => {
    for (const row of rows) {
      const args = Array.isArray(row) ? row : [row];
      test(format(name, ...args), { timeout }, () => fn(...args));
    }
  };

class Asymmetric {
  constructor(test, label) {
    this.test = test;
    this.label = label;
  }
}
/** Deep equality that honours expect.any()…; `subset` = toMatchObject on plain objects. */
function matches(actual, expected, subset) {
  if (expected instanceof Asymmetric) return expected.test(actual);
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((e, i) => matches(actual[i], e, subset))
    );
  }
  if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
    if (!actual || typeof actual !== 'object') return false;
    const defined = (o) => Object.keys(o).filter((k) => o[k] !== undefined);
    if (!subset && defined(actual).some((k) => expected[k] === undefined)) return false;
    return Object.keys(expected).every((k) => matches(actual[k], expected[k], subset));
  }
  return isDeepStrictEqual(actual, expected);
}
const contains = (actual, item) =>
  typeof actual === 'string' ? actual.includes(item) : [...actual].includes(item);
const thrown = (error, expected) => {
  if (expected === undefined) return true;
  if (typeof expected === 'function') return error instanceof expected;
  const message = String(error?.message ?? error);
  return expected instanceof RegExp ? expected.test(message) : message.includes(expected);
};

const MATCHERS = {
  toBe: (a, e) => Object.is(a, e),
  toEqual: (a, e) => matches(a, e, false),
  toMatchObject: (a, e) => matches(a, e, true),
  toHaveLength: (a, e) => a?.length === e,
  toContain: (a, e) => contains(a, e),
  toContainEqual: (a, e) => [...a].some((x) => matches(x, e, false)),
  toBeUndefined: (a) => a === undefined,
  toBeDefined: (a) => a !== undefined,
  toBeNull: (a) => a === null,
  toBeNaN: (a) => Number.isNaN(a),
  toBeTruthy: (a) => Boolean(a),
  toBeInstanceOf: (a, e) => a instanceof e,
  toBeGreaterThan: (a, e) => a > e,
  toBeGreaterThanOrEqual: (a, e) => a >= e,
  toBeLessThan: (a, e) => a < e,
  toMatch: (a, e) => (e instanceof RegExp ? e.test(a) : a.includes(e)),
  toHaveProperty: (a, e) => e in Object(a),
  toHaveBeenCalledTimes: (a, e) => a.mock.calls.length === e,
  toThrow: (a, e) => {
    try {
      a();
    } catch (error) {
      return thrown(error, e);
    }
    return false;
  },
};

function check(actual, label, negate) {
  return Object.fromEntries(
    Object.entries(MATCHERS).map(([name, matcher]) => [
      name,
      (expected) => {
        if (matcher(actual, expected) === negate) {
          assert.fail(
            format(
              '%sexpected %O %s%s %O',
              label ? `${label}: ` : '',
              actual,
              negate ? 'not ' : '',
              name,
              expected,
            ),
          );
        }
      },
    ]),
  );
}

export function expect(actual, label) {
  const settle = (wantRejection) =>
    Object.fromEntries(
      Object.keys(MATCHERS).map((name) => [
        name,
        async (expected) => {
          let value;
          let failed = false;
          try {
            value = await (typeof actual === 'function' ? actual() : actual);
          } catch (error) {
            failed = true;
            value = error;
          }
          assert.equal(
            failed,
            wantRejection,
            wantRejection ? 'expected a rejection' : String(value),
          );
          if (name === 'toThrow') assert.ok(thrown(value, expected), format('%O', value));
          else check(value, label, false)[name](expected);
        },
      ]),
    );
  return {
    ...check(actual, label, false),
    not: check(actual, label, true),
    rejects: settle(true),
    resolves: settle(false),
  };
}
expect.any = (type) =>
  new Asymmetric((v) => v !== undefined && v !== null && Object(v) instanceof type, type.name);
expect.arrayContaining = (items) =>
  new Asymmetric(
    (v) => Array.isArray(v) && items.every((i) => v.some((x) => matches(x, i, false))),
  );
expect.objectContaining = (o) => new Asymmetric((v) => matches(v, o, true));
expect.stringContaining = (s) => new Asymmetric((v) => typeof v === 'string' && v.includes(s));
expect.stringMatching = (r) =>
  new Asymmetric((v) => typeof v === 'string' && new RegExp(r).test(v));
expect.unreachable = (message = 'should not be reached') => assert.fail(message);

export const vi = {
  fn: (impl) => {
    const fn = (...args) => {
      fn.mock.calls.push(args);
      return impl?.(...args);
    };
    fn.mock = { calls: [] };
    return fn;
  },
};
