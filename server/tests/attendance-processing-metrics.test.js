// Golden test: outputs recorded from CI3 ProcessAttendanceModel (PHP 8.5) for 6,000 generated
// employee-days, plus its time and overtime-cap parsers. Any difference fails the build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  calculateMetrics,
  formatHours,
  parseOvertimeCapHours,
  timeToMinutes,
} from '../src/modules/attendance/domain/processing/metrics.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/attendance/ci3-metrics.json', import.meta.url), 'utf8'),
);

describe('CI3 golden: attendance metrics', () => {
  it('timeToMinutes matches CI3 time_to_minutes', () => {
    for (const [input, expected] of fixture.times) {
      assert.deepEqual([input, timeToMinutes(input)], [input, expected]);
    }
  });

  it('parseOvertimeCapHours matches CI3 parse_overtime_cap_hours', () => {
    for (const [input, expected] of fixture.caps) {
      const actual = parseOvertimeCapHours(input);
      if (expected === null) assert.deepEqual([input, actual], [input, null]);
      else assert.ok(Math.abs(actual - expected) < 5e-11, `${input}: ${actual} vs ${expected}`);
    }
  });

  it(`calculateMetrics matches CI3 for all ${fixture.metrics.length} cases`, () => {
    assert.equal(fixture.metrics.length, 6000);
    const mismatches = [];
    for (const [values, expected] of fixture.metrics) {
      const input = Object.fromEntries(fixture.keys.map((key, i) => [key, values[i]]));
      const m = calculateMetrics(input);
      const actual = [m.TOTAL_MINUTES, m.LATE, m.EARLY, m.OVERTIME];
      if (actual.join('|') !== expected.join('|')) mismatches.push({ input, expected, actual });
    }
    assert.deepEqual(mismatches.slice(0, 5), []);
  });

  it('formats hours like PHP number_format with trailing zeros removed', () => {
    assert.equal(formatHours(90), '1.5');
    assert.equal(formatHours(60), '1');
    assert.equal(formatHours(0), '0');
    assert.equal(formatHours(100), '1.67');
    assert.equal(formatHours(600, 8), '8');
    assert.equal(formatHours(600, 1 + 20 / 60), '1.33');
  });
});
