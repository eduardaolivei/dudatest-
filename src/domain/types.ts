// All money values are integer CENTS (e.g. $12.34 => 1234).
// All dates are ISO strings "YYYY-MM-DD" (displayed as DD/MM/YYYY).

export type Cents = number;
export type ISODate = string;

export type Person = 'me' | 'patrick' | 'joint';
export type PersonFilter = Person | 'all';

export type Frequency = 'one-time' | 'weekly' | 'fortnightly' | 'monthly' | 'quarterly' | 'yearly';

export type TxKind =
  | 'income' // money in to a bank/cash account
  | 'expense' // money out of a bank/cash account (counts as spending)
  | 'transfer' // between our own accounts (NOT income, NOT spending)
  | 'card_purchase' // bought on a credit card (counts as spending, adds card debt)
  | 'card_charge' // interest / fees on a card (counts as spending, adds card debt)
  | 'card_payment'; // pays a card from a bank account (NOT spending; lowers bank AND card debt)

export type TxStatus = 'paid' | 'pending';

export interface Account {
  id: string;
  name: string;
  type: 'bank' | 'savings' | 'cash';
  owner: Person;
  openingBalance: Cents;
  demo?: boolean;
}

export interface Card {
  id: string;
  name: string;
  bank: string;
  owner: Person;
  limit: Cents;
  openingBalance: Cents; // debt already on the card when added
  closingDay: number; // statement closes on this day of month (1-28)
  dueDay: number; // payment due on this day of month (1-28)
  minPaymentPercent: number; // e.g. 2 (%)
  minPaymentFloor: Cents; // e.g. 2500 ($25)
  annualFee: Cents;
  interestRate: number; // purchase APR %
  closed?: boolean; // cancelled card: hidden from lists, history kept
  demo?: boolean;
}

export interface Transaction {
  id: string;
  kind: TxKind;
  amount: Cents; // always positive; kind defines direction
  description: string;
  date: ISODate; // date it happened / was paid (or due date when pending)
  dueDate?: ISODate; // for bills
  category: string; // category group, e.g. "Housing"
  subcategory?: string; // e.g. "Rent"
  person: Person;
  status: TxStatus; // pending = a bill not yet paid
  paymentMethod?: string;
  accountId?: string; // bank account (income/expense/transfer from/card_payment from)
  toAccountId?: string; // transfer destination
  cardId?: string; // card_purchase / card_charge / card_payment target
  incomeSource?: string;
  notes?: string;
  recurringId?: string; // created from a recurring rule
  occurrence?: ISODate; // which occurrence of the rule this settles
  groupId?: string; // instalment group
  instalment?: { n: number; of: number };
  demo?: boolean;
  createdAt: string;
}

export interface RecurringRule {
  id: string;
  kind: 'income' | 'expense';
  description: string;
  amount: Cents;
  frequency: Exclude<Frequency, 'one-time'>;
  startDate: ISODate;
  endDate?: ISODate;
  category: string;
  subcategory?: string;
  person: Person;
  accountId?: string;
  cardId?: string; // expense charged to a card (subscription)
  incomeSource?: string;
  paymentMethod?: string;
  notes?: string;
  skipped?: ISODate[]; // occurrences the user chose to skip
  demo?: boolean;
}

export interface Goal {
  id: string;
  name: string;
  target: Cents;
  current: Cents;
  deadline?: ISODate;
  monthlyContribution: Cents;
  person: Person;
  demo?: boolean;
}

export interface PlannedPurchase {
  id: string;
  name: string;
  price: Cents;
  saved: Cents;
  priority: 'high' | 'medium' | 'low';
  person: Person;
  deadline?: ISODate;
  category: string;
  status: 'planned' | 'saving' | 'purchased';
  paymentMethod: string;
  demo?: boolean;
}

/** Budget period aligned to when we get paid (e.g. weekly from Thursday). */
export interface BudgetCycle {
  frequency: 'weekly' | 'fortnightly' | 'monthly';
  anchor: ISODate; // any payday; cycles start on this date and repeat
  incomeRuleId?: string; // optional: follow a recurring income's schedule
}

export interface Settings {
  myName: string;
  partnerName: string;
  theme: 'light' | 'dark' | 'system';
  budgets: Record<string, Cents>; // budget per category group, PER CYCLE (see budgetCycle)
  budgetCycle?: BudgetCycle;
  customSubcategories?: Record<string, string[]>; // our own subcategories, per category
  hiddenSubcategories?: Record<string, string[]>; // subcategories removed (built-in or ours)
  wishlistCategories?: string[]; // our own categories for Things We Want to Buy
  customCategories?: { name: string; emoji?: string }[]; // our own expense categories
  removedCategories?: string[]; // our categories that were removed (so sync doesn't bring them back)
  appMode?: 'household' | 'business' | 'both'; // what this copy of the app is used for
}

// ---------------------------------------------------------------------------
// Business module (kept separate from the household numbers)
// ---------------------------------------------------------------------------
export type BizStructure = 'sole_trader' | 'partnership' | 'company' | 'trust';

export interface BusinessProfile {
  name: string;
  structure: BizStructure;
  gstRegistered: boolean;
  taxReservePercent: number; // % of profit to set aside for tax (agree it with your accountant)
  kmRateCents?: number; // vehicle cost per km for job estimates (e.g. ATO cents-per-km rate)
  rules?: TaxRules; // editable tax settings (defaults = Australian rules)
  accountantNotes?: string; // our accountant's recommendations, shown on Forecast and Tax & BAS
}

/** Editable rules so the app stays right when the ATO changes them. */
export interface TaxRules {
  gstThreshold: Cents;
  medicarePct: number;
  companyRatePct: number;
  brackets?: { from: number; ratePct: number }[]; // custom individual tax brackets (dollars, %); empty = Australian default
}

export interface BizAccount {
  id: string;
  name: string;
  openingBalance: Cents;
  demo?: boolean;
}

export type BizTxKind =
  | 'income' // money from clients (counts as revenue)
  | 'expense' // operating cost (counts as cost)
  | 'drawing' // owner takes money out (NOT a business cost)
  | 'contribution'; // owner puts money in (NOT revenue)

export interface BizTx {
  id: string;
  kind: BizTxKind;
  amount: Cents; // total paid/received, GST included
  gst: Cents; // GST part of `amount` (0 when not registered or GST-free)
  description: string;
  date: ISODate;
  category: string;
  accountId?: string;
  party?: string; // client or supplier
  paymentMethod?: string;
  notes?: string;
  householdTxId?: string; // drawing mirrored as household income
  jobId?: string; // linked to a job
  subcategory?: string;
  demo?: boolean;
  createdAt: string;
}

/** One piece of work (a clean, a client visit…), to see what it really earned per hour. */
export interface Job {
  id: string;
  name: string;
  client?: string;
  date: ISODate;
  minutes: number; // time spent (incl. travel if you want it counted)
  km?: number; // km driven for this job (optional estimate of vehicle cost)
  notes?: string;
  demo?: boolean;
  createdAt: string;
}

/** Inputs for the yearly forecast (Business → Forecast). */
export interface ForecastSettings {
  method: 'actuals' | 'plan'; // average of recent months, or our own plan
  lookbackMonths: number; // for 'actuals'
  planRevenueMonthly: Cents; // ex GST, for 'plan'
  planCostsMonthly: Cents; // ex GST, for 'plan'
  growthPct: number; // expected growth for next financial year
  taxMethod?: 'rate' | 'tables'; // simple % per person (default) or full Australian tax tables
  personRates?: { me: number; patrick: number }; // % of each person's profit share to set aside
  lastYearIncome?: { me: Cents; patrick: Cents }; // total taxable income last year (helper to suggest the %)
  medicareExempt?: { me: boolean; patrick: boolean }; // Medicare Entitlement Statement (e.g. temporary visa) → no Medicare levy
  includeSalaries?: boolean; // add TFN salaries for a more accurate estimate (off = business only)
  salaries: { me: Cents; patrick: Cents }; // yearly salary BEFORE tax (TFN jobs)
  share: { me: number; patrick: number }; // % of business profit taxed in each person's name
}

export interface BusinessData {
  profile: BusinessProfile;
  accounts: BizAccount[];
  transactions: BizTx[];
  customCategories?: { income: string[]; expense: string[] }; // our own business categories
  subcategories?: Record<string, string[]>; // per business category
  removedCategories?: string[]; // hidden business categories (built-in or ours)
  jobs?: Job[];
  forecast?: ForecastSettings;
}

export interface AppData {
  version: 1;
  accounts: Account[];
  cards: Card[];
  transactions: Transaction[];
  recurring: RecurringRule[];
  goals: Goal[];
  purchases: PlannedPurchase[];
  settings: Settings;
  deletedIds?: string[]; // tombstones so a deletion isn't undone by syncing with the other device
  business?: BusinessData; // optional business module
}
