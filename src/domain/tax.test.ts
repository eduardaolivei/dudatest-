import { describe, expect, it } from 'vitest';
import { individualTax, lito } from './tax';

describe('Australian individual tax (estimate)', () => {
  it('FY 2025–26 (16% rate)', () => {
    const t = individualTax(100000_00, 2025);
    expect(t.incomeTax).toBe(20788_00); // 4,288 + 30% × 55,000
    expect(t.medicare).toBe(2000_00);
    expect(t.total).toBe(22788_00);
  });
  it('FY 2026–27 (15% rate)', () => {
    expect(individualTax(100000_00, 2026).incomeTax).toBe(20520_00); // 4,020 + 16,500
    expect(individualTax(45000_00, 2026).incomeTax).toBe(4020_00 - 325_00); // LITO $325 at $45k
  });
  it('FY 2027–28 (14% rate)', () => {
    expect(individualTax(100000_00, 2027).incomeTax).toBe(20252_00); // 3,752 + 16,500
  });
  it('tax-free threshold and LITO', () => {
    expect(individualTax(18000_00, 2026).total).toBe(0);
    expect(lito(30000)).toBe(700);
    expect(lito(80000)).toBe(0);
  });
  it('top brackets', () => {
    expect(individualTax(200000_00, 2026).incomeTax).toBe(51370_00 + 4500_00); // 51,370 + 45% × 10,000
  });
});
