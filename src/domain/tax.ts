import type { Cents } from './types';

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
export function individualTax(taxableCents: Cents, fyStart: number): TaxBreakdown {
  const income = Math.max(0, taxableCents / 100);
  const brackets = bracketsFor(fyStart);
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
  const medicare = income > MEDICARE_THRESHOLD ? income * MEDICARE_RATE : 0;
  const c = (d: number) => Math.round(d * 100);
  return { taxable: Math.round(taxableCents), incomeTax: c(tax), medicare: c(medicare), total: c(tax) + c(medicare), marginalRate: marginal + (income > MEDICARE_THRESHOLD ? MEDICARE_RATE : 0) };
}

/** Company tax for a base rate entity (small company): 25% of taxable profit. */
export const COMPANY_RATE = 0.25;
export const companyTax = (profitCents: Cents): Cents => Math.max(0, Math.round(profitCents * COMPANY_RATE));

/** GST registration threshold (GST turnover, excluding GST). */
export const GST_THRESHOLD: Cents = 75000_00;
