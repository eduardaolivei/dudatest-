import { useMemo, useState } from 'react';
import { useStore } from '../../store/StoreContext';
import { basQuarter, costsByCategory, fyOf, previousQuarter, profitAndLoss } from '../../domain/business';
import { addMonths, formatDate, today } from '../../domain/dates';
import { Money, PageHeader, Section } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { downloadCSV } from '../../components/exporters';
import { BusinessStart } from './Start';
import { AccountantNotes } from './Forecast';

export default function BusinessTax() {
  const { data, month } = useStore();
  const b = data.business;
  const [fyOffset, setFyOffset] = useState(0);
  const ref = today();
  const m = useMemo(() => {
    if (!b) return null;
    const fy = fyOf(addMonths(month, fyOffset * 12, 1));
    const fr = { start: fy.start, end: fy.end };
    const quarters = [0, 3, 6, 9].map((o) => basQuarter(addMonths(fy.start, o, 1)));
    return {
      fy,
      fyPl: profitAndLoss(b, fr),
      cats: costsByCategory(b, fr),
      quarters: quarters.map((q) => ({ q, pl: profitAndLoss(b, { start: q.start, end: q.end }), sales: b.transactions.filter((t) => t.kind === 'income' && t.date >= q.start && t.date <= q.end).reduce((a, t) => a + t.amount, 0) })),
      current: basQuarter(ref),
      last: previousQuarter(ref),
    };
  }, [b, month, fyOffset, ref]);
  if (!b || !m) return <BusinessStart />;
  const gst = b.profile.gstRegistered;

  const exportCSV = () =>
    downloadCSV(`${b.profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${m.fy.label.replace(/\s+/g, '').toLowerCase()}-profit-and-loss.csv`, ['Item', 'Amount (AUD)'], [
      ['Business', b.profile.name],
      ['Financial year', `${m.fy.label} (${formatDate(m.fy.start)} – ${formatDate(m.fy.end)})`],
      ['Revenue (ex GST)', (m.fyPl.revenue / 100).toFixed(2)],
      ...m.cats.map((c) => [`Cost: ${c.category} (ex GST)`, (c.amount / 100).toFixed(2)]),
      ['Total costs (ex GST)', (m.fyPl.costs / 100).toFixed(2)],
      ['Profit', (m.fyPl.profit / 100).toFixed(2)],
      ['Owner drawings', (m.fyPl.drawings / 100).toFixed(2)],
      ['GST collected', (m.fyPl.gstCollected / 100).toFixed(2)],
      ['GST paid (credits)', (m.fyPl.gstPaid / 100).toFixed(2)],
      [`Suggested tax set-aside (${b.profile.taxReservePercent}%)`, (m.fyPl.taxReserve / 100).toFixed(2)],
    ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tax & BAS"
        subtitle="Summaries to take to your accountant — not lodged with the ATO."
        actions={
          <>
            <button className="btn-secondary" onClick={exportCSV}><Icon name="download" className="h-4 w-4" />CSV</button>
            <button className="btn-secondary" onClick={() => window.print()}><Icon name="download" className="h-4 w-4" />PDF</button>
          </>
        }
      />

      <a href="#/business/forecast" className="card flex items-center justify-between gap-3 hover:border-brand-500">
        <div>
          <div className="font-semibold">📈 Forecast for the year</div>
          <div className="text-xs muted">Projected turnover, when you'd pass the $75k GST threshold, and how much tax to set aside.</div>
        </div>
        <span className="text-brand-600">→</span>
      </a>

      {gst ? (
        <Section title="BAS — GST by quarter">
          <p className="mb-3 text-sm">
            Current quarter: <b>{m.current.label}</b> ({formatDate(m.current.start)} – {formatDate(m.current.end)}), due <b>{formatDate(m.current.due)}</b>. Last quarter ({m.last.label}) was due {formatDate(m.last.due)}.
          </p>
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs muted dark:border-slate-700">
                  <th className="py-2 pr-4 font-medium">Quarter</th>
                  <th className="py-2 pr-4 text-right font-medium">Total sales (G1, incl GST)</th>
                  <th className="py-2 pr-4 text-right font-medium">GST on sales (1A)</th>
                  <th className="py-2 pr-4 text-right font-medium">GST on purchases (1B)</th>
                  <th className="py-2 pr-4 text-right font-medium">Net GST</th>
                  <th className="py-2 pr-4 font-medium">Due</th>
                </tr>
              </thead>
              <tbody>
                {m.quarters.map(({ q, pl, sales }) => (
                  <tr key={q.label} className={`border-b border-slate-100 dark:border-slate-800 ${q.label === m.current.label ? 'font-semibold' : ''}`}>
                    <td className="py-2 pr-4">{q.label}</td>
                    <td className="py-2 pr-4 text-right"><Money cents={sales} /></td>
                    <td className="py-2 pr-4 text-right"><Money cents={pl.gstCollected} /></td>
                    <td className="py-2 pr-4 text-right"><Money cents={pl.gstPaid} /></td>
                    <td className="py-2 pr-4 text-right"><Money cents={pl.gstNet} /></td>
                    <td className="py-2 pr-4">{formatDate(q.due)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs muted">Positive net GST = amount to pay the ATO; negative = refund. Dates shown are the usual quarterly due dates; your tax agent may have later ones.</p>
        </Section>
      ) : (
        <Section title="GST">
          <p className="text-sm muted">You're set as <b>not registered for GST</b>. If your turnover reaches the GST threshold ($75,000 a year by default) you generally need to register — check with your accountant. You can switch GST on in Setup.</p>
        </Section>
      )}

      <AccountantNotes />

      <Section
        title={`Profit & loss — ${m.fy.label}`}
        action={
          <div className="flex items-center gap-1 no-print">
            <button className="btn-ghost px-2" aria-label="Previous financial year" onClick={() => setFyOffset((o) => o - 1)}><Icon name="chevronLeft" className="h-4 w-4" /></button>
            <button className="btn-ghost px-2" aria-label="Next financial year" onClick={() => setFyOffset((o) => o + 1)}><Icon name="chevronRight" className="h-4 w-4" /></button>
          </div>
        }
      >
        <table className="w-full text-sm">
          <tbody>
            <tr className="border-b border-slate-100 dark:border-slate-800"><td className="py-2">Revenue{gst ? ' (ex GST)' : ''}</td><td className="py-2 text-right font-medium"><Money cents={m.fyPl.revenue} /></td></tr>
            {m.cats.map((c) => (
              <tr key={c.category} className="border-b border-slate-100 text-slate-600 dark:border-slate-800 dark:text-slate-300"><td className="py-1.5 pl-4">{c.category}</td><td className="py-1.5 text-right"><Money cents={-c.amount} /></td></tr>
            ))}
            <tr className="border-b border-slate-100 dark:border-slate-800"><td className="py-2">Total costs</td><td className="py-2 text-right font-medium"><Money cents={-m.fyPl.costs} /></td></tr>
            <tr><td className="py-2 font-semibold">Profit</td><td className="py-2 text-right text-lg font-bold"><Money cents={m.fyPl.profit} /></td></tr>
            <tr className="text-slate-600 dark:text-slate-300"><td className="py-1.5">Owner drawings (not a cost)</td><td className="py-1.5 text-right"><Money cents={m.fyPl.drawings} /></td></tr>
            <tr className="text-slate-600 dark:text-slate-300"><td className="py-1.5">Suggested to set aside for tax ({b.profile.taxReservePercent}%)</td><td className="py-1.5 text-right"><Money cents={m.fyPl.taxReserve} /></td></tr>
          </tbody>
        </table>
        <p className="mt-3 text-xs muted">
          {b.profile.structure === 'company'
            ? 'For a company, profit is taxed in the company; money paid to you is wages or dividends — your accountant will advise.'
            : 'For a sole trader, business profit is added to your personal taxable income (with any salary). The set-aside % is only a guide.'}
        </p>
      </Section>
    </div>
  );
}
