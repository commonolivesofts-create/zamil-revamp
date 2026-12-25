import { describe, expect, it } from './support/spec.js';
import {
  BUSINESS_UNITS,
  businessUnitsMatch,
  legacyBusinessUnitFor,
  normalizeBusinessUnit,
} from '../../src/modules/expense-hub/shared/reference.js';

describe('business unit rename compatibility', () => {
  it('uses only AAP, PKG and APP as canonical codes', () => {
    expect(BUSINESS_UNITS).toEqual(['AAP', 'PKG', 'APP']);
  });

  it.each([
    ['IPP', 'AAP'],
    ['FPP', 'PKG'],
    ['AAP', 'AAP'],
    ['PKG', 'PKG'],
    ['APP', 'APP'],
  ])('normalizes %s to %s', (oldCode, newCode) => {
    expect(normalizeBusinessUnit(oldCode)).toBe(newCode);
  });

  it('matches legacy and current codes while keeping APP distinct', () => {
    expect(businessUnitsMatch('IPP', 'AAP')).toBe(true);
    expect(businessUnitsMatch('FPP', 'PKG')).toBe(true);
    expect(businessUnitsMatch('IPP', 'PKG')).toBe(false);
    expect(businessUnitsMatch(null, null)).toBe(true);
    expect(legacyBusinessUnitFor('AAP')).toBe('IPP');
    expect(legacyBusinessUnitFor('APP')).toBeUndefined();
  });

  it('rejects unknown values instead of silently assigning a BU', () => {
    expect(() => normalizeBusinessUnit('OTHER')).toThrow('Unknown business unit: OTHER');
  });
});
