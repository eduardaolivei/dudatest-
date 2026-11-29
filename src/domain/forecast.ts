import type { BusinessData, Cents, ForecastSettings, ISODate } from './types';
import { addMonths, diffDays, endOfMonth, fyRange, fyStartYear, monthKey, startOfMonth } from './dates';
import { profitAndLoss } from './business';
import { COMPANY_RATE, GST_THRESHOLD, companyTax, individualTax, type TaxBreakdown } from './tax';
import { sum } from './money';

export const defaultForecast = (): ForecastSettings => ({
  method: 'actuals',
  lookbackMonths: 3,
  planRevenueMonthly: 0,
  planCostsMonthly: 0,
  growthPct: 0,
  includeSalaries: false,
  salaries: { me: 0, patrick: 0 },
  share: { me: 100, patrick: 0 },
});

export interface ForecastMonth {
  key: string;
  revenue: Cents; // ex GST
  costs: Cents; // ex GST
  actual: boolean; // fully in the past
  cumulativeRevenue: Cents;
}

export interface PersonTax {
  person: 'me' | 'patrick';
  salary: Cents;
  businessShare: Cents;
  withBusiness: TaxBreakdown;
  salaryOnly: TaxBreakdown;
  extra: Cents; // tax caused by the business income (the part not withheld from wages)
}

export interface Forecast {
  fyStart: number;
  label: string;
  months: ForecastMonth[];
  revenue: Cents;
  costs: Cents;
  profit: Cents;
  actualToDate: Cents; // revenue already earned in this FY
  base: { revenue: Cents; costs: Cents; source: string }; // monthly level used for future months
  gst: {
    registered: boolean;
    projectedTurnover: Cents;
    over: boolean;
    crossMonth: string | null; // YYYY-MM when cumulative turnover passes $75k
    estimatedNetGst: Cents; // if registered/required: GST on sales − GST credits (approx.)
  };
  tax: {
    includeSalaries: boolean;
    structure: BusinessData['profile']['structure'];
    people: PersonTax[];
    company: Cents; // company tax (company structure only)
    totalExtra: Cents; // tax to plan for because of the business
    effectiveRate: number; // totalExtra ÷ profit
    perWeek: Cents;
    perMonth: Cents;
  };
}

const monthRange = (m: ISODate) => ({ start: startOfMonth(m), end: endOfMonth(m) });

/** Monthly revenue/cost level used for future months. */
function baseLevel(b: BusinessData, f: ForecastSettings, ref: ISODate) {
  if (f.method === 'plan') return { revenue: f.planRevenueMonthly, costs: f.planCostsMonthly, source: 'Your plan' };
  const n = Math.max(1, f.lookbackMonths);
  const months = Array.from({ length: n }, (_, i) => addMonths(startOfMonth(ref), -(i + 1), 1));
  const pls = months.map((m) => profitAndLoss(b, monthRange(m)));
  const withData = pls.filter((p) => p.revenue || p.costs);
  if (withData.length) {
    return {
      revenue: Math.round(sum(pls.map((p) => p.revenue)) / n),
      costs: Math.round(sum(pls.map((p) => p.costs)) / n),
      source: `Average of the last ${n} complete month${n === 1 ? '' : 's'}`,
    };
  }
  // No complete months yet: scale up this month so far.
  const start = startOfMonth(ref);
  const days = diffDays(ref, start) + 1;
  const total = diffDays(endOfMonth(ref), start) + 1;
  const cur = profitAndLoss(b, { start, end: ref });
  return { revenue: Math.round((cur.revenue * total) / days), costs: Math.round((cur.costs * total) / days), source: 'This month so far, scaled to a full month' };
}

/** Project a whole financial year: actual months so far + forecast for the rest. */
export function forecastFY(b: BusinessData, fyStart: number, ref: ISODate): Forecast {
  const f = { ...defaultForecast(), ...(b.forecast ?? {}) };
  const fy = fyRange(fyStart);
  const base = baseLevel(b, f, ref);
  const currentFy = fyStartYear(ref);
  const growth = fyStart > currentFy ? Math.pow(1 + f.growthPct / 100, fyStart - currentFy) : 1;
  const months: ForecastMonth[] = [];
  let cum = 0;
  for (let i = 0; i < 12; i++) {
    const m = addMonths(fy.start, i, 1);
    const r = monthRange(m);
    let revenue: number, costs: number, actual = false;
    if (r.end < ref) {
      const pl = profitAndLoss(b, r);
      revenue = pl.revenue; costs = pl.costs; actual = true;
    } else if (r.start <= ref) {
      // current month: actual so far + forecast for the remaining days
      const pl = profitAndLoss(b, { start: r.start, end: ref });
      const total = diffDays(r.end, r.start) + 1;
      const left = diffDays(r.end, ref) / total;
      revenue = pl.revenue + Math.round(base.revenue * left);
      costs = pl.costs + Math.round(base.costs * left);
    } else {
      revenue = Math.round(base.revenue * growth);
      costs = Math.round(base.costs * growth);
    }
    cum += revenue;
    months.push({ key: monthKey(m), revenue, costs, actual, cumulativeRevenue: cum });
  }
  const revenue = sum(months.map((m) => m.revenue));
  const costs = sum(months.map((m) => m.costs));
  const profit = revenue - costs;
  const actualToDate = profitAndLoss(b, { start: fy.start, end: ref < fy.end ? ref : fy.end }).revenue * (fy.start <= ref ? 1 : 0);

  // GST: approximate credits using the share of costs that carried GST so far.
  const hist = profitAndLoss(b, { start: '2000-01-01', end: ref });
  const creditRatio = hist.costs > 0 ? hist.gstPaid / hist.costs : 0.1 * 0.7;
  const crossing = months.find((m) => m.cumulativeRevenue > GST_THRESHOLD);
  const gst = {
    registered: b.profile.gstRegistered,
    projectedTurnover: revenue,
    over: revenue > GST_THRESHOLD,
    crossMonth: crossing?.key ?? null,
    estimatedNetGst: Math.max(0, Math.round(revenue * 0.1 - costs * creditRatio)),
  };

  // Income tax
  const structure = b.profile.structure;
  let people: PersonTax[] = [];
  let company = 0;
  if (structure === 'company') {
    company = companyTax(profit);
  } else {
    const total = Math.max(0, f.share.me + f.share.patrick) || 100;
    people = (['me', 'patrick'] as const)
      .map((p) => {
        const salary = f.includeSalaries ? f.salaries[p] ?? 0 : 0; // business-only: TFN salary tax is withheld by the employer
        const businessShare = Math.round((profit * (f.share[p] ?? 0)) / total);
        const withBusiness = individualTax(salary + businessShare, fyStart);
        const salaryOnly = individualTax(salary, fyStart);
        return { person: p, salary, businessShare, withBusiness, salaryOnly, extra: Math.max(0, withBusiness.total - salaryOnly.total) };
      })
      .filter((p) => p.salary > 0 || p.businessShare !== 0 || (f.share[p.person] ?? 0) > 0);
  }
  const totalExtra = structure === 'company' ? company : sum(people.map((p) => p.extra));
  return {
    fyStart,
    label: fy.label,
    months,
    revenue,
    costs,
    profit,
    actualToDate,
    base,
    gst,
    tax: {
      includeSalaries: !!f.includeSalaries,
      structure,
      people,
      company,
      totalExtra,
      effectiveRate: profit > 0 ? totalExtra / profit : structure === 'company' ? COMPANY_RATE : 0,
      perWeek: Math.round(totalExtra / 52),
      perMonth: Math.round(totalExtra / 12),
    },
  };
}
