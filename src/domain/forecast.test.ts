import { describe, expect, it } from 'vitest';
import { emptyData } from '../store/storage';
import { enableBusiness, saveBizTx, saveForecastSettings } from '../store/actions';
import { defaultForecast, forecastFY } from './forecast';
import { individualTax, suggestedRatePct } from './tax';
import type { AppData, BizTx } from './types';

const tx = (p: Partial<BizTx> & Pick<BizTx, 'kind' | 'amount' | 'date'>): BizTx => ({ id: Math.random().toString(36).slice(2), gst: 0, description: 'x', category: 'Services', createdAt: '', ...p });
const REF = '2026-11-29';

function biz(): AppData {
  let d = enableBusiness(emptyData(), 'Purify');
  for (const m of ['2026-08-10', '2026-09-10', '2026-10-10']) {
    d = saveBizTx(d, tx({ kind: 'income', amount: 500000, date: m }));
    d = saveBizTx(d, tx({ kind: 'expense', amount: 100000, date: m, category: 'Supplies & materials' }));
  }
  return d;
}

describe('yearly forecast', () => {
  it('current FY = actual months + average of recent months for the rest', () => {
    const f = forecastFY(biz().business!, 2026, REF);
    expect(f.base.revenue).toBe(500000); // $5,000/month
    expect(f.months.filter((m) => m.actual).map((m) => m.key)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10']);
    // Jul 0 + Aug–Oct 15,000 + Nov (1 day left of 30 ≈ $166.67) + Dec–Jun 7 × 5,000
    expect(f.revenue).toBe(1500000 + Math.round(500000 / 30) + 3500000);
    expect(f.gst.over).toBe(false);
  });

  it('next FY with growth crosses the GST threshold and shows when', () => {
    let d = biz();
    d = saveForecastSettings(d, { ...defaultForecast(), growthPct: 50 });
    const f = forecastFY(d.business!, 2027, REF);
    expect(f.revenue).toBe(12 * 750000); // $90,000
    expect(f.gst.over).toBe(true);
    expect(f.gst.crossMonth).toBe('2028-05'); // cumulative passes $75,000 in the 11th month
  });

  it('sole trader: extra tax = tax on salary + profit − tax on salary alone', () => {
    let d = biz();
    d = saveForecastSettings(d, { ...defaultForecast(), taxMethod: 'tables', includeSalaries: true, salaries: { me: 6000000, patrick: 0 }, share: { me: 100, patrick: 0 } });
    const f = forecastFY(d.business!, 2027, REF);
    expect(f.profit).toBe(12 * 400000); // $48,000
    const expected = individualTax(6000000 + 4800000, 2027).total - individualTax(6000000, 2027).total;
    expect(f.tax.totalExtra).toBe(expected);
    expect(f.tax.perWeek).toBe(Math.round(expected / 52));
  });

  it('tax tables, business only: salaries are ignored even if typed', () => {
    let d = biz();
    d = saveForecastSettings(d, { ...defaultForecast(), taxMethod: 'tables', salaries: { me: 6000000, patrick: 0 }, share: { me: 100, patrick: 0 } });
    const f = forecastFY(d.business!, 2027, REF);
    expect(f.tax.includeSalaries).toBe(false);
    expect(f.tax.totalExtra).toBe(individualTax(4800000, 2027).total);
  });

  it('partnership split and company tax', () => {
    let d = biz();
    d = saveForecastSettings(d, { ...defaultForecast(), taxMethod: 'tables', salaries: { me: 5000000, patrick: 7000000 }, share: { me: 50, patrick: 50 } });
    const f = forecastFY(d.business!, 2027, REF);
    expect(f.tax.people.map((p) => p.businessShare)).toEqual([2400000, 2400000]);
    d.business!.profile.structure = 'company';
    expect(forecastFY(d.business!, 2027, REF).tax.totalExtra).toBe(Math.round(4800000 * 0.25));
  });

  it('plan method uses the numbers you type', () => {
    let d = enableBusiness(emptyData(), 'New biz');
    d = saveForecastSettings(d, { ...defaultForecast(), method: 'plan', planRevenueMonthly: 700000, planCostsMonthly: 150000 });
    const f = forecastFY(d.business!, 2027, REF);
    expect(f.revenue).toBe(8400000);
    expect(f.gst.over).toBe(true);
    expect(f.gst.crossMonth).toBe('2028-05');
  });
});

describe('simple % per person (default) and editable rules', () => {
  it('partnership defaults to 50/50 and each partner sets aside their own %', () => {
    let d = biz();
    d.business!.profile.structure = 'partnership';
    let f = forecastFY(d.business!, 2027, REF);
    expect(f.tax.method).toBe('rate');
    expect(f.tax.people.map((p) => p.businessShare)).toEqual([2400000, 2400000]);
    d = saveForecastSettings(d, { ...defaultForecast(), share: { me: 50, patrick: 50 }, personRates: { me: 31.5, patrick: 32 } });
    f = forecastFY(d.business!, 2027, REF);
    expect(f.tax.people.map((p) => p.extra)).toEqual([756000, 768000]); // 31.5% and 32% of $24,000
    expect(f.tax.totalExtra).toBe(1524000);
  });
  it('suggests the % from last year income, with or without the Medicare levy', () => {
    expect(suggestedRatePct(4600000, 2026)).toBe(33.5); // 30% + LITO phase-out 1.5% + Medicare 2%
    expect(suggestedRatePct(4600000, 2026, { medicarePct: 0 })).toBe(31.5); // Medicare Entitlement Statement
    expect(suggestedRatePct(6800000, 2026)).toBe(32);
  });
  it('Medicare exemption per person in the tax-table method', () => {
    let d = biz();
    d = saveForecastSettings(d, { ...defaultForecast(), taxMethod: 'tables', share: { me: 100, patrick: 0 }, medicareExempt: { me: true, patrick: false } });
    const f = forecastFY(d.business!, 2027, REF);
    expect(f.tax.totalExtra).toBe(individualTax(4800000, 2027, { medicarePct: 0 }).total);
    expect(f.tax.people[0].withBusiness.medicare).toBe(0);
  });
  it('editable GST threshold, company rate and brackets', () => {
    let d = biz();
    d.business!.profile.rules = { gstThreshold: 40000_00, medicarePct: 2, companyRatePct: 30, brackets: [{ from: 0, ratePct: 10 }] };
    let f = forecastFY(d.business!, 2027, REF);
    expect(f.gst.over).toBe(true); // $60,000 > custom $40,000
    d = saveForecastSettings(d, { ...defaultForecast(), taxMethod: 'tables', share: { me: 100, patrick: 0 } });
    f = forecastFY(d.business!, 2027, REF);
    expect(f.tax.people[0].withBusiness.incomeTax).toBe(480000 - 28000); // flat 10% custom bracket minus LITO $280 at $48k
    expect(forecastFY({ ...d.business!, profile: { ...d.business!.profile, structure: 'company' } }, 2027, REF).tax.company).toBe(Math.round(4800000 * 0.3));
  });
});
