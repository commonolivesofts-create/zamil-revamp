import { describe, expect, it } from 'vitest';
import { normalizeBusinessUnitCode } from './business-units';

describe('normalizeBusinessUnitCode', () => {
  it.each([
    ['IPP', 'AAP'],
    ['FPP', 'PKG'],
    ['AAP', 'AAP'],
    ['PKG', 'PKG'],
    ['APP', 'APP'],
  ])('maps %s to %s', (value, expected) => {
    expect(normalizeBusinessUnitCode(value)).toBe(expected);
  });

  it('keeps null values null and leaves unrelated codes intact', () => {
    expect(normalizeBusinessUnitCode(null)).toBeNull();
    expect(normalizeBusinessUnitCode('OPS')).toBe('OPS');
  });
});
