import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../store/StoreContext';
import { basQuarter, bizCash, bizMonthlySeries, costsByCategory, formatHours, fyOf, jobsInRange, jobsTotals, profitAndLoss } from '../../domain/business';
import { formatMoney } from '../../domain/money';
import { endOfMonth, formatDate, monthKey, monthLabel, startOfMonth } from '../../domain/dates';
import { Empty, Money, PageHeader, Section, Stat } from '../../components/ui';
import { CategoryChart, IncomeExpenseChart } from '../../components/charts';
import { BusinessStart } from './Start';

const STRUCTURE = { sole_trader: 'Sole trader', partnership: 'Partnership', company: 'Company (Pty Ltd)', trust: 'Trust' };

export default function BusinessOverview() {
  const { data, month, setBizAdd } = useStore();
  const b = data.business;
  const m = useMemo(() => {
    if (!b) return null;
    const r = { start: startOfMonth(month), end: endOfMonth(month) };
    const fy = fyOf(month);
    const q = basQuarter(month);
    return {
      pl: profitAndLoss(b, r),
      fy,
      fyPl: profitAndLoss(b, { start: fy.start, end: fy.end }),
      q,
      qPl: profitAndLoss(b, { start: q.start, end: q.end }),
      cash: bizCash(b),
      series: bizMonthlySeries(b, month, 6),
      cats: costsByCategory(b, r),
      jobs: jobsTotals(b, jobsInRange(b, r)),
    };
  }, [b, month]);
  if (!b || !m) return <BusinessStart />;
  const p = b.profile;
  const ml = monthLabel(monthKey(month));

  return (
    <div className="space-y-4">
      <PageHeader
        title={p.name}
        subtitle={`${STRUCTURE[p.structure]} · ${p.gstRegistered ? 'GST registered' : 'Not registered for GST'} · ${ml}`}
        actions={<button className="btn-primary" onClick={() => setBizAdd(true)}>+ Add entry</button>}
      />

      {b.transactions.length === 0 ? (
        <div className="card">
          <Empty icon="chart" title="No business entries yet" text="Add your first client payment or business cost. Tip: set up your business bank account in Setup first." action={<button className="btn-primary" onClick={() => setBizAdd(true)}>Add entry</button>} />
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Revenue · ${monthLabel(monthKey(month), true)}`} value={m.pl.revenue} tone="good" icon="arrowDown" hint={p.gstRegistered ? 'Excluding GST' : undefined} />
        <Stat label="Operating costs" value={m.pl.costs} icon="arrowUp" hint={p.gstRegistered ? 'Excluding GST' : undefined} />
        <Stat label="Profit" value={m.pl.profit} tone={m.pl.profit >= 0 ? 'good' : 'bad'} icon="chart" hint="Revenue − costs" />
        <Stat label="Business cash" value={m.cash} icon="bank" hint={b.accounts.length ? `${b.accounts.length} business account${b.accounts.length === 1 ? '' : 's'}` : <Link className="text-brand-600" to="/business/settings">Add an account →</Link>} />
        <Stat label="Set aside for tax" value={m.fyPl.taxReserve} tone="warn" icon="wallet" hint={`${p.taxReservePercent}% of ${m.fy.label} profit (suggested)`} />
        {p.gstRegistered && <Stat label={`GST to pay · ${m.q.label.split(' ')[0]}`} value={m.qPl.gstNet} tone={m.qPl.gstNet > 0 ? 'warn' : 'good'} icon="calendar" hint={`BAS due ${formatDate(m.q.due)}`} />}
        <Stat label={`Profit · ${m.fy.label}`} value={m.fyPl.profit} tone={m.fyPl.profit >= 0 ? 'good' : 'bad'} icon="chart" hint="Financial year so far" />
        <Stat label="Owner drawings (month)" value={m.pl.drawings} icon="swap" hint="Not a business cost" />
        <Stat
          label="Kept per hour (jobs)"
          value={0}
          display={m.jobs.perHourNet === null ? '—' : `${formatMoney(m.jobs.perHourNet)}/h`}
          tone={m.jobs.perHourNet !== null && m.jobs.perHourNet < 0 ? 'bad' : 'good'}
          icon="bag"
          hint={m.jobs.count ? <Link className="text-brand-600" to="/business/jobs">{m.jobs.count} job{m.jobs.count === 1 ? '' : 's'} · {formatHours(Math.round(m.jobs.hours * 60))} →</Link> : <Link className="text-brand-600" to="/business/jobs">Add your first job →</Link>}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Revenue vs costs (6 months)">
          <IncomeExpenseChart data={m.series} labels={['Revenue', 'Costs']} />
        </Section>
        <Section title={`Costs by category — ${ml}`}>
          {m.cats.length ? <CategoryChart data={m.cats} /> : <p className="text-sm muted">No costs recorded this month.</p>}
        </Section>
      </div>

      <a href="#/business/forecast" className="card flex items-center justify-between gap-3 hover:border-brand-500">
        <div>
          <div className="font-semibold">📈 Forecast: this year and next</div>
          <div className="text-xs muted">How much you'll make, tax to plan for, and when GST kicks in.</div>
        </div>
        <span className="text-brand-600">→</span>
      </a>

      <Section title={`${m.fy.label} so far`}>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div><dt className="muted">Revenue</dt><dd><Money cents={m.fyPl.revenue} className="font-semibold" /></dd></div>
          <div><dt className="muted">Costs</dt><dd><Money cents={m.fyPl.costs} className="font-semibold" /></dd></div>
          <div><dt className="muted">Profit</dt><dd><Money cents={m.fyPl.profit} className="font-semibold" /></dd></div>
          <div><dt className="muted">Drawings</dt><dd><Money cents={m.fyPl.drawings} className="font-semibold" /></dd></div>
        </dl>
        <p className="mt-3 text-xs muted">A guide to help you stay organised — not tax advice. Confirm deductions, GST and how much to set aside with your accountant.</p>
      </Section>
    </div>
  );
}
