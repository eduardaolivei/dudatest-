import type { Cents, TaxRules } from './types';

/**
 * Australian resident individual income tax — a PLANNING ESTIMATE, not tax advice.
 * Brackets as legislated (Stage 3 from 1 July 2024; the 16% rate becomes 15% from
 * 1 July 2026 and 14% from 1 July 2027). Includes the 2% Medicare levy and the
 * Low Income Tax Offset. Ignores deductions, other offsets, HELP debts, the Medicare
 * levy surcharge and low-income Medicare shading.
 */
interface Bracket {
  from: number; // dollars
  rate: number;
}

const STAGE3: Bracket[] = [
  { from: 0, rate: 0 },
  { from: 18200, rate: 0.16 },
  { from: 45000, rate: 0.3 },
  { from: 135000, rate: 0.37 },
  { from: 190000, rate: 0.45 },
];
const withLowRate = (r: number): Bracket[] => STAGE3.map((b) => (b.rate === 0.16 ? { ...b, rate: r } : b));

/** FY start year → brackets (e.g. 2026 = FY 2026–27). Later years use the latest known table. */
export function bracketsFor(fyStart: number): Bracket[] {
  if (fyStart <= 2025) return STAGE3;
  if (fyStart === 2026) return withLowRate(0.15);
  return withLowRate(0.14);
}

export const DEFAULT_RULES: TaxRules = { gstThreshold: 75000_00, medicarePct: 2, companyRatePct: 25 };
export const rulesOf = (r?: Partial<TaxRules>): TaxRules => ({ ...DEFAULT_RULES, ...(r ?? {}) });

/** Brackets to use: custom ones from Setup if set, otherwise the Australian table for that year. */
export function activeBrackets(fyStart: number, rules?: Partial<TaxRules>): Bracket[] {
  const custom = rules?.brackets?.filter((b) => Number.isFinite(b.from) && Number.isFinite(b.ratePct));
  if (custom && custom.length) return [...custom].sort((a, b) => a.from - b.from).map((b) => ({ from: b.from, rate: b.ratePct / 100 }));
  return bracketsFor(fyStart);
}

const MEDICARE_RATE = 0.02;
const MEDICARE_THRESHOLD = 27222; // below this (single, approx.) no Medicare levy in this estimate

/** Low Income Tax Offset (dollars). */
export function lito(taxable: number): number {
  if (taxable <= 37500) return 700;
  if (taxable <= 45000) return Math.max(0, 700 - 0.05 * (taxable - 37500));
  if (taxable <= 66667) return Math.max(0, 325 - 0.015 * (taxable - 45000));
  return 0;
}

export interface TaxBreakdown {
  taxable: Cents;
  incomeTax: Cents; // after LITO
  medicare: Cents;
  total: Cents;
  marginalRate: number;
}

/** Tax for one resident individual on `taxableCents` in a financial year. */
export function individualTax(taxableCents: Cents, fyStart: number, rules?: Partial<TaxRules>): TaxBreakdown {
  const income = Math.max(0, taxableCents / 100);
  const brackets = activeBrackets(fyStart, rules);
  const medicareRate = rules?.medicarePct !== undefined ? rules.medicarePct / 100 : MEDICARE_RATE;
  let tax = 0;
  let marginal = 0;
  for (let i = 0; i < brackets.length; i++) {
    const lo = brackets[i].from;
    const hi = brackets[i + 1]?.from ?? Infinity;
    if (income > lo) {
      tax += (Math.min(income, hi) - lo) * brackets[i].rate;
      marginal = brackets[i].rate;
    }
  }
  tax = Math.max(0, tax - lito(income));
  const medicare = income > MEDICARE_THRESHOLD ? income * medicareRate : 0;
  const c = (d: number) => Math.round(d * 100);
  return { taxable: Math.round(taxableCents), incomeTax: c(tax), medicare: c(medicare), total: c(tax) + c(medicare), marginalRate: marginal + (income > MEDICARE_THRESHOLD ? medicareRate : 0) };
}

/** Company tax for a base rate entity (small company): 25% of taxable profit. */
export const COMPANY_RATE = 0.25;
export const companyTax = (profitCents: Cents, ratePct = COMPANY_RATE * 100): Cents => Math.max(0, Math.round((profitCents * ratePct) / 100));

/**
 * Suggested % to set aside on extra (business) income for someone whose total
 * taxable income was `incomeCents`: their marginal rate incl. Medicare.
 */
export function suggestedRatePct(incomeCents: Cents, fyStart: number, rules?: Partial<TaxRules>): number {
  // tax on the next $1,000 earned on top of that income (includes LITO phase-out and Medicare)
  const step = 1000_00;
  const extra = individualTax(incomeCents + step, fyStart, rules).total - individualTax(incomeCents, fyStart, rules).total;
  return Math.round((extra / step) * 1000) / 10;
}

/** GST registration threshold (GST turnover, excluding GST). */
export const GST_THRESHOLD: Cents = 75000_00;
