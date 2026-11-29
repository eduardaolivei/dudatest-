import type { AppData, BizAccount, BizTx, BusinessData, Cents, ISODate, Job } from './types';
import { addMonths, endOfMonth, fyRange, fyStartYear, inRange, monthKey, startOfMonth } from './dates';
import { sum } from './money';

// Categories close to how an accountant / the ATO groups business income and costs.
export const BIZ_INCOME_CATEGORIES = ['Services', 'Sales', 'Other income'];
export const BIZ_EXPENSE_CATEGORIES = [
  'Supplies & materials',
  'Equipment & tools',
  'Vehicle & fuel',
  'Phone & internet',
  'Software & subscriptions',
  'Insurance',
  'Advertising & marketing',
  'Subcontractors',
  'Wages & super',
  'Rent & utilities',
  'Bank & merchant fees',
  'Accounting & legal',
  'Training',
  'Travel',
  'Other costs',
];
/** Usually no GST is charged on these, so GST defaults to off for them. */
export const GST_FREE_BY_DEFAULT = ['Wages & super', 'Bank & merchant fees', 'Insurance'];

export const emptyBusiness = (name = 'Our Business'): BusinessData => ({
  profile: { name, structure: 'sole_trader', gstRegistered: false, taxReservePercent: 25 },
  accounts: [],
  transactions: [],
});

/** GST included in a GST-inclusive price (1/11 in Australia), rounded to the cent. */
export const gstOf = (amountIncl: Cents) => Math.round(amountIncl / 11);

export interface BizRange {
  start: ISODate;
  end: ISODate;
}

const inR = (t: BizTx, r: BizRange) => inRange(t.date, r.start, r.end);

export function bizAccountBalance(acc: BizAccount, txs: BizTx[], asOf?: ISODate): Cents {
  let b = acc.openingBalance;
  for (const t of txs) {
    if (t.accountId !== acc.id || (asOf && t.date > asOf)) continue;
    b += t.kind === 'income' || t.kind === 'contribution' ? t.amount : -t.amount;
  }
  return b;
}

export function bizCash(b: BusinessData): Cents {
  return sum(b.accounts.map((a) => bizAccountBalance(a, b.transactions)));
}

export interface ProfitAndLoss {
  revenue: Cents; // ex-GST
  costs: Cents; // ex-GST
  profit: Cents;
  gstCollected: Cents;
  gstPaid: Cents; // GST credits
  gstNet: Cents; // payable (+) or refund (−)
  drawings: Cents;
  contributions: Cents;
  taxReserve: Cents; // suggested, never negative
}

/** Profit & loss for a period. Drawings and contributions are not revenue or costs. */
export function profitAndLoss(b: BusinessData, r: BizRange): ProfitAndLoss {
  const txs = b.transactions.filter((t) => inR(t, r));
  const inc = txs.filter((t) => t.kind === 'income');
  const exp = txs.filter((t) => t.kind === 'expense');
  const revenue = sum(inc.map((t) => t.amount - t.gst));
  const costs = sum(exp.map((t) => t.amount - t.gst));
  const gstCollected = sum(inc.map((t) => t.gst));
  const gstPaid = sum(exp.map((t) => t.gst));
  const profit = revenue - costs;
  return {
    revenue,
    costs,
    profit,
    gstCollected,
    gstPaid,
    gstNet: gstCollected - gstPaid,
    drawings: sum(txs.filter((t) => t.kind === 'drawing').map((t) => t.amount)),
    contributions: sum(txs.filter((t) => t.kind === 'contribution').map((t) => t.amount)),
    taxReserve: Math.max(0, Math.round((profit * b.profile.taxReservePercent) / 100)),
  };
}

export function costsByCategory(b: BusinessData, r: BizRange) {
  const out: Record<string, Cents> = {};
  for (const t of b.transactions) if (t.kind === 'expense' && inR(t, r)) out[t.category] = (out[t.category] ?? 0) + (t.amount - t.gst);
  return Object.entries(out).map(([category, amount]) => ({ category, amount })).sort((a, b2) => b2.amount - a.amount);
}

export function bizMonthlySeries(b: BusinessData, ref: ISODate, months: number) {
  const out: { key: string; income: number; spending: number; profit: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = addMonths(startOfMonth(ref), -i, 1);
    const pl = profitAndLoss(b, { start: m, end: endOfMonth(m) });
    out.push({ key: monthKey(m), income: pl.revenue, spending: pl.costs, profit: pl.profit });
  }
  return out;
}

/**
 * Australian BAS quarters (quarterly lodgers): Jul–Sep due 28 Oct, Oct–Dec due 28 Feb,
 * Jan–Mar due 28 Apr, Apr–Jun due 28 Jul. (Agents may get later dates.)
 */
export function basQuarter(ref: ISODate) {
  const y = Number(ref.slice(0, 4));
  const m = Number(ref.slice(5, 7));
  const q = m >= 7 && m <= 9 ? 1 : m >= 10 ? 2 : m <= 3 ? 3 : 4; // FY quarter number
  const startMonth = [7, 10, 1, 4][q - 1];
  const start = `${y}-${String(startMonth).padStart(2, '0')}-01`;
  const end = endOfMonth(addMonths(start, 2, 1));
  const dueMonth = [10, 2, 4, 7][q - 1];
  const dueYear = q === 2 ? y + 1 : y;
  const fy = fyRange(fyStartYear(ref));
  return { q, start, end, due: `${dueYear}-${String(dueMonth).padStart(2, '0')}-28`, label: `Q${q} ${fy.label}` };
}

export function previousQuarter(ref: ISODate) {
  return basQuarter(addMonths(basQuarter(ref).start, -1, 1));
}

export const fyOf = (ref: ISODate) => fyRange(fyStartYear(ref));

export const hasBusiness = (d: AppData) => !!d.business;

/** Business categories for a kind: built-in + ours, minus removed ones. */
export function bizCategoriesFor(b: BusinessData, kind: 'income' | 'expense'): string[] {
  const base = kind === 'income' ? BIZ_INCOME_CATEGORIES : BIZ_EXPENSE_CATEGORIES;
  const removed = new Set(b.removedCategories ?? []);
  return [...new Set([...base, ...(b.customCategories?.[kind] ?? [])])].filter((c) => !removed.has(c));
}
/** Ready-made subcategories (used until you change that category's list). */
export const BIZ_DEFAULT_SUBCATEGORIES: Record<string, string[]> = {
  Travel: ['Taxi / Uber', 'Parking', 'Tolls', 'Public transport'],
  'Vehicle & fuel': ['Fuel', 'Servicing', 'Registration'],
};
export const bizSubcategoriesFor = (b: BusinessData, category: string) => b.subcategories?.[category] ?? BIZ_DEFAULT_SUBCATEGORIES[category] ?? [];
export const isBuiltInBizCategory = (c: string) => BIZ_INCOME_CATEGORIES.includes(c) || BIZ_EXPENSE_CATEGORIES.includes(c);

// ---------------------------------------------------------------------------
// Job costing: what a job really earned, per hour
// ---------------------------------------------------------------------------
export const DEFAULT_KM_RATE_CENTS = 88; // ATO cents-per-km rate used for 2024–25; check the current year's rate
const MATERIAL_CATS = ['Supplies & materials', 'Equipment & tools'];
const TRAVEL_CATS = ['Vehicle & fuel', 'Travel'];
export type JobCostGroup = 'materials' | 'travel' | 'other';
export const jobCostGroup = (category: string): JobCostGroup => (MATERIAL_CATS.includes(category) ? 'materials' : TRAVEL_CATS.includes(category) ? 'travel' : 'other');

export interface JobSummary {
  revenue: Cents; // ex GST
  materials: Cents; // ex GST
  travel: Cents; // actual travel costs (taxi/Uber, fuel, parking, tolls), ex GST
  kmCost: Cents; // km × rate (estimate)
  other: Cents;
  costs: Cents; // all of the above
  profit: Cents;
  tax: Cents; // suggested set-aside on this job's profit
  net: Cents; // profit after tax set-aside
  hours: number;
  perHourGross: Cents | null; // revenue per hour
  perHourNet: Cents | null; // what you really kept per hour
  entries: BizTx[];
}

export function jobSummary(b: BusinessData, job: Job): JobSummary {
  const entries = b.transactions.filter((t) => t.jobId === job.id);
  const exGst = (t: BizTx) => t.amount - t.gst;
  const revenue = sum(entries.filter((t) => t.kind === 'income').map(exGst));
  const costTx = entries.filter((t) => t.kind === 'expense');
  const by = (g: JobCostGroup) => sum(costTx.filter((t) => jobCostGroup(t.category) === g).map(exGst));
  const materials = by('materials');
  const travel = by('travel');
  const other = by('other');
  const kmCost = Math.round((job.km ?? 0) * (b.profile.kmRateCents ?? DEFAULT_KM_RATE_CENTS));
  const costs = materials + travel + other + kmCost;
  const profit = revenue - costs;
  const tax = Math.max(0, Math.round((profit * b.profile.taxReservePercent) / 100));
  const net = profit - tax;
  const hours = job.minutes / 60;
  return {
    revenue, materials, travel, kmCost, other, costs, profit, tax, net, hours,
    perHourGross: hours > 0 ? Math.round(revenue / hours) : null,
    perHourNet: hours > 0 ? Math.round(net / hours) : null,
    entries,
  };
}

/** Totals over several jobs, with the average earned per hour. */
export function jobsTotals(b: BusinessData, jobs: Job[]) {
  const list = jobs.map((j) => jobSummary(b, j));
  const hours = list.reduce((a, s) => a + s.hours, 0);
  const revenue = sum(list.map((s) => s.revenue));
  const net = sum(list.map((s) => s.net));
  return {
    count: jobs.length,
    hours,
    revenue,
    costs: sum(list.map((s) => s.costs)),
    profit: sum(list.map((s) => s.profit)),
    net,
    perHourGross: hours > 0 ? Math.round(revenue / hours) : null,
    perHourNet: hours > 0 ? Math.round(net / hours) : null,
  };
}

export const jobsInRange = (b: BusinessData, r: BizRange) => (b.jobs ?? []).filter((j) => inRange(j.date, r.start, r.end));

export function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
}
