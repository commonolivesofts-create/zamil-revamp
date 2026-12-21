import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { businessUnitDisplay } from '../src/modules/hr/shared/businessUnitDisplay.js';

describe('HR business unit display compatibility', () => {
  it('shows renamed labels for current and historical BU codes and names', () => {
    assert.equal(businessUnitDisplay('IPP'), 'AAP BU');
    assert.equal(businessUnitDisplay(' ipp bu '), 'AAP BU');
    assert.equal(businessUnitDisplay('FPP'), 'PKG BU');
    assert.equal(businessUnitDisplay('FPP BU'), 'PKG BU');
    assert.equal(businessUnitDisplay('APP'), 'APP BU');
  });

  it('preserves unknown labels, numeric IDs and non-string values', () => {
    assert.equal(businessUnitDisplay('Shared Services'), 'Shared Services');
    assert.equal(businessUnitDisplay('300000003618177'), '300000003618177');
    assert.equal(businessUnitDisplay(null), null);
  });
});
