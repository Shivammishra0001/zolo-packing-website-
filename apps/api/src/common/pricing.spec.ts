import { gstFor, quantityProblem, splitGst, unitPriceFor } from './pricing.js';

describe('unitPriceFor', () => {
  const tiers = [
    { minQty: 1000, unitPriceMinor: 1800 },
    { minQty: 500, unitPriceMinor: 2000 },
  ];
  it('uses the base price below the first tier', () => expect(unitPriceFor(2200, tiers, 499)).toBe(2200));
  it('uses the tier at its exact minimum', () => expect(unitPriceFor(2200, tiers, 500)).toBe(2000));
  it('uses the highest tier reached, whatever the order', () => expect(unitPriceFor(2200, tiers, 5000)).toBe(1800));
});

describe('quantityProblem', () => {
  it('rejects below MOQ', () => expect(quantityProblem(99, 100, 1)?.code).toBe('MOQ_NOT_MET'));
  it('rejects a quantity that is not a whole pack', () =>
    expect(quantityProblem(150, 100, 100)?.code).toBe('PACK_SIZE_MISMATCH'));
  it('accepts whole packs at or above MOQ', () => expect(quantityProblem(200, 100, 100)).toBeNull());
});

describe('GST', () => {
  it('rounds to the nearest paisa', () => expect(gstFor(1005, 1800)).toBe(181));
  it('splits same-state supply into CGST and SGST that add up', () => {
    expect(splitGst(181, 'DL', 'dl')).toEqual({
      cgstMinor: 90,
      sgstMinor: 91,
      igstMinor: 0,
    });
  });
  it('charges IGST across states', () =>
    expect(splitGst(181, 'DL', 'MH')).toEqual({
      cgstMinor: 0,
      sgstMinor: 0,
      igstMinor: 181,
    }));
});
