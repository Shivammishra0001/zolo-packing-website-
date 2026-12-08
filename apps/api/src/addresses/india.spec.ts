import { gstinState, normalizeIndianMobile } from './india.js';

describe('gstinState', () => {
  it('accepts valid GSTINs and returns the registration state', () => {
    expect(gstinState('27AAPFU0939F1ZV')).toBe('MH');
    expect(gstinState('29AAGCB7383J1Z4')).toBe('KA');
  });

  it('rejects a wrong check character, a bad format and an unknown state code', () => {
    expect(gstinState('27AAPFU0939F1ZW')).toBeNull();
    expect(gstinState('27AAPFU0939F1Z')).toBeNull();
    expect(gstinState('99AAPFU0939F1ZV')).toBeNull();
    expect(gstinState('27aapfu0939f1zv')).toBeNull(); // callers upper-case first
  });
});

describe('normalizeIndianMobile', () => {
  it('normalises common formats to E.164', () => {
    expect(normalizeIndianMobile('+91 98765 43210')).toBe('+919876543210');
    expect(normalizeIndianMobile('09876543210')).toBe('+919876543210');
    expect(normalizeIndianMobile('12345')).toBeNull();
  });
});
