import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../store/StoreContext';
import type { ForecastSettings } from '../../domain/types';
import { defaultForecast, forecastFY } from '../../domain/forecast';
import { GST_THRESHOLD } from '../../domain/tax';
import { fyStartYear, monthLabel, today } from '../../domain/dates';
import { centsToInput, formatMoney, parseMoney } from '../../domain/money';
import { saveForecastSettings } from '../../store/actions';
import { Field, Money, PageHeader, Section, Segmented, Stat } from '../../components/ui';
import { IncomeExpenseChart, LinesChart } from '../../components/charts';
import { BusinessStart } from './Start';

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

export default function BusinessForecast() {
  const { data, personName } = useStore();
  const b = data.business;
  const ref = today();
  const currentFy = fyStartYear(ref);
  const [which, setWhich] = useState<'current' | 'next'>('next');
  const [editing, setEditing] = useState(!b?.forecast);
  const f = useMemo(() => (b ? forecastFY(b, which === 'current' ? currentFy : currentFy + 1, ref) : null), [b, which, currentFy, ref]);
  if (!b || !f) return <BusinessStart />;
  const settings = { ...defaultForecast(), ...(b.forecast ?? {}) };
  const company = b.profile.structure === 'company';
  const cumulative = f.months.map((m) => ({ key: m.key, turnover: m.cumulativeRevenue, threshold: GST_THRESHOLD }));

  return (
    <div className="space-y-4">
      <PageHeader title="Forecast" subtitle="How much the business will make in a financial year — and what to plan for tax and GST." />
      <Segmented
        value={which}
        onChange={setWhich}
        options={[
          { value: 'current', label: `This year (FY ${currentFy}–${String(currentFy + 1).slice(2)})` },
          { value: 'next', label: `Next year (FY ${currentFy + 1}–${String(currentFy + 2).slice(2)})` },
        ]}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Turnover · ${f.label}`} value={f.revenue} tone="good" icon="arrowDown" hint={which === 'current' ? `${formatMoney(f.actualToDate, { short: true })} already earned` : 'Excluding GST'} />
        <Stat label="Costs" value={f.costs} icon="arrowUp" hint="Excluding GST" />
        <Stat label="Profit" value={f.profit} tone={f.profit >= 0 ? 'good' : 'bad'} icon="chart" />
        <Stat label="Tax to plan for" value={f.tax.totalExtra} tone="warn" icon="wallet" hint={`≈ ${formatMoney(f.tax.perWeek)}/week · ${formatMoney(f.tax.perMonth)}/month`} />
      </div>

      {/* GST */}
      <Section title="GST">
        {f.gst.registered ? (
          <div className="space-y-1 text-sm">
            <p>✅ You're registered for GST. Estimated GST to pay for {f.label}: <b><Money cents={f.gst.estimatedNetGst} /></b> (GST on sales minus GST credits on costs, approx.).</p>
            <p className="muted">That's about <Money cents={Math.round(f.gst.estimatedNetGst / 4)} /> per quarter — keep it aside, it isn't your money.</p>
          </div>
        ) : f.gst.over ? (
          <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <p>⚠️ Projected turnover <b><Money cents={f.gst.projectedTurnover} /></b> is above the <b>$75,000</b> GST threshold.</p>
            {f.gst.crossMonth && <p>At this pace you'd pass $75,000 around <b>{monthLabel(f.gst.crossMonth)}</b>.</p>}
            <p>You generally must register within <b>21 days</b> of reaching (or expecting to reach) the threshold, and then charge 10% GST on your prices. Estimated GST you'd pay for the year once registered: <b><Money cents={f.gst.estimatedNetGst} /></b>. Talk to your accountant before you get there — consider whether your prices should include GST.</p>
          </div>
        ) : (
          <div className="space-y-1 text-sm">
            <p>✅ Projected turnover <b><Money cents={f.gst.projectedTurnover} /></b> — <b><Money cents={GST_THRESHOLD - f.gst.projectedTurnover} /></b> below the $75,000 GST threshold.</p>
            <p className="muted">You don't need to register yet. The app warns you here if the forecast passes $75,000.</p>
          </div>
        )}
        <div className="mt-3">
          <LinesChart
            data={cumulative}
            series={[{ key: 'turnover', name: 'Turnover so far (cumulative)', color: 'var(--s1)' }, { key: 'threshold', name: 'GST threshold $75k', color: 'var(--s8)' }]}
            height={200}
          />
        </div>
      </Section>

      {/* Income tax */}
      <Section title="Income tax estimate">
        {company ? (
          <div className="space-y-1 text-sm">
            <p>Company tax (base rate entity, 25%) on <Money cents={f.profit} /> profit: <b><Money cents={f.tax.company} /></b>.</p>
            <p className="muted">Money you pay yourselves as wages or dividends is taxed separately in your personal returns — your accountant will plan this.</p>
          </div>
        ) : f.tax.people.length === 0 ? (
          <p className="text-sm muted">Set who the business profit belongs to in the settings below to see the tax estimate.</p>
        ) : (
          <>
            {f.tax.includeSalaries ? (
              <div className="-mx-4 overflow-x-auto px-4">
                <table className="w-full min-w-max text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs muted dark:border-slate-700">
                      <th className="py-2 pr-4 font-medium">Person</th>
                      <th className="py-2 pr-4 text-right font-medium">Salary (TFN)</th>
                      <th className="py-2 pr-4 text-right font-medium">Business profit</th>
                      <th className="py-2 pr-4 text-right font-medium">Total tax</th>
                      <th className="py-2 pr-4 text-right font-medium">Already taken from wages*</th>
                      <th className="py-2 pr-4 text-right font-medium">Extra to plan for</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.tax.people.map((p) => (
                      <tr key={p.person} className="border-b border-slate-100 dark:border-slate-800">
                        <td className="py-2 pr-4 font-medium">{personName(p.person)}</td>
                        <td className="py-2 pr-4 text-right"><Money cents={p.salary} /></td>
                        <td className="py-2 pr-4 text-right"><Money cents={p.businessShare} /></td>
                        <td className="py-2 pr-4 text-right"><Money cents={p.withBusiness.total} /></td>
                        <td className="py-2 pr-4 text-right"><Money cents={p.salaryOnly.total} /></td>
                        <td className="py-2 pr-4 text-right font-semibold"><Money cents={p.extra} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="-mx-4 overflow-x-auto px-4">
                <table className="w-full min-w-max text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs muted dark:border-slate-700">
                      <th className="py-2 pr-4 font-medium">Person</th>
                      <th className="py-2 pr-4 text-right font-medium">Business profit</th>
                      <th className="py-2 pr-4 text-right font-medium">Tax on the business (incl. Medicare)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.tax.people.map((p) => (
                      <tr key={p.person} className="border-b border-slate-100 dark:border-slate-800">
                        <td className="py-2 pr-4 font-medium">{personName(p.person)}</td>
                        <td className="py-2 pr-4 text-right"><Money cents={p.businessShare} /></td>
                        <td className="py-2 pr-4 text-right font-semibold"><Money cents={p.extra} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!f.tax.includeSalaries && (
              <p className="mt-2 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                Business only — the tax on your TFN salary is already taken by your employer, so it's not included. ⚠️ If you also earn a salary, the business profit is taxed <b>on top</b> of it at a higher rate, so the real tax is usually higher than this. For a safer number, edit the settings below and turn on <b>Include our salaries</b>.
              </p>
            )}
            <p className="mt-2 text-sm">
              Plan to set aside <b><Money cents={f.tax.totalExtra} /></b> for {f.label} — about <b><Money cents={f.tax.perWeek} />/week</b>. That's {pct(f.tax.effectiveRate)} of the profit.
              {Math.abs(f.tax.effectiveRate * 100 - b.profile.taxReservePercent) >= 3 && (
                <> Your set-aside in Setup is {b.profile.taxReservePercent}% — <Link className="font-medium text-brand-600 underline" to="/business/settings">consider changing it to about {Math.round(f.tax.effectiveRate * 100)}%</Link>.</>
              )}
            </p>
            <p className="mt-1 text-xs muted">{f.tax.includeSalaries ? '*Assumes your employers withhold the right tax from wages. ' : ''}Includes the 2% Medicare levy and the low income tax offset; ignores deductions and other offsets.</p>
          </>
        )}
        <p className="mt-2 text-xs muted">After your first year with business income, the ATO may put you on quarterly PAYG instalments (paying tax during the year instead of all at once).</p>
      </Section>

      <Section title="Month by month">
        <IncomeExpenseChart data={f.months.map((m) => ({ key: m.key, income: m.revenue, spending: m.costs }))} labels={['Turnover', 'Costs']} />
        <p className="mt-1 text-xs muted">Past months use what you recorded; future months use: {f.base.source} ({formatMoney(f.base.revenue)} turnover / {formatMoney(f.base.costs)} costs per month){which === 'next' && settings.growthPct ? `, plus ${settings.growthPct}% growth` : ''}.</p>
      </Section>

      <Section title="Forecast settings" action={!editing && <button className="btn-secondary text-xs" onClick={() => setEditing(true)}>Edit</button>}>
        {editing ? <SettingsForm initial={settings} onDone={() => setEditing(false)} /> : (
          <p className="text-sm muted">
            {settings.method === 'plan' ? `Plan: ${formatMoney(settings.planRevenueMonthly)} turnover and ${formatMoney(settings.planCostsMonthly)} costs per month` : `Based on the last ${settings.lookbackMonths} months`}
            {settings.growthPct ? ` · ${settings.growthPct}% growth next year` : ''}
            {!company && (settings.includeSalaries ? ` · salaries included (${formatMoney(settings.salaries.me, { short: true })} / ${formatMoney(settings.salaries.patrick, { short: true })})` : ' · business only (salaries not included)')}{!company && ` · profit split ${settings.share.me}% / ${settings.share.patrick}%`}
          </p>
        )}
      </Section>

      <p className="text-xs muted">A planning estimate using the legislated resident tax rates (15% bracket from 1 July 2026, 14% from 1 July 2027) — not tax advice. Rules change; confirm with your accountant or the ATO.</p>
    </div>
  );
}

function SettingsForm({ initial, onDone }: { initial: ForecastSettings; onDone: () => void }) {
  const { data, update, personName } = useStore();
  const company = data.business!.profile.structure === 'company';
  const [method, setMethod] = useState(initial.method);
  const [lookback, setLookback] = useState(String(initial.lookbackMonths));
  const [rev, setRev] = useState(initial.planRevenueMonthly ? centsToInput(initial.planRevenueMonthly) : '');
  const [cost, setCost] = useState(initial.planCostsMonthly ? centsToInput(initial.planCostsMonthly) : '');
  const [growth, setGrowth] = useState(String(initial.growthPct));
  const [salMe, setSalMe] = useState(initial.salaries.me ? centsToInput(initial.salaries.me) : '');
  const [salP, setSalP] = useState(initial.salaries.patrick ? centsToInput(initial.salaries.patrick) : '');
  const [shareMe, setShareMe] = useState(String(initial.share.me));
  const [withSalaries, setWithSalaries] = useState(!!initial.includeSalaries);
  const [err, setErr] = useState('');

  function save(e: FormEvent) {
    e.preventDefault();
    const m = (v: string) => (v.trim() ? parseMoney(v) : 0);
    const vals = [m(rev), m(cost), m(salMe), m(salP)];
    if (vals.some((v) => v === null || (v as number) < 0)) return setErr('Check the amounts (numbers only, e.g. 65000)');
    const g = Number(growth || 0), sm = Number(shareMe), lb = Number(lookback);
    if (!(g >= -90 && g <= 500)) return setErr('Growth should be between -90% and 500%');
    if (!(sm >= 0 && sm <= 100)) return setErr('Profit share must be between 0 and 100%');
    const [r, c, s1, s2] = vals as number[];
    update((d) => saveForecastSettings(d, { method, lookbackMonths: lb, planRevenueMonthly: r, planCostsMonthly: c, growthPct: g, includeSalaries: withSalaries, salaries: { me: s1, patrick: s2 }, share: { me: sm, patrick: 100 - sm } }), 'Forecast updated');
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-3" noValidate>
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      <Segmented value={method} onChange={setMethod} options={[{ value: 'actuals', label: 'Use our recent months' }, { value: 'plan', label: 'Type our own plan' }]} />
      {method === 'actuals' ? (
        <Field label="Average of the last…">
          <select className="input" value={lookback} onChange={(e) => setLookback(e.target.value)} aria-label="Months to average">
            <option value="3">3 months</option><option value="6">6 months</option><option value="12">12 months</option>
          </select>
        </Field>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Turnover per month (ex GST)"><input className="input" inputMode="decimal" value={rev} onChange={(e) => setRev(e.target.value)} placeholder="e.g. 6500" aria-label="Planned turnover per month" /></Field>
          <Field label="Costs per month (ex GST)"><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="e.g. 1200" aria-label="Planned costs per month" /></Field>
        </div>
      )}
      <Field label="Expected growth next year (%)"><input className="input" inputMode="decimal" value={growth} onChange={(e) => setGrowth(e.target.value)} aria-label="Growth percent" /></Field>
      {!company && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <div className="text-sm font-medium">For the income tax estimate</div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Business profit in ${personName('me')}'s name (%)`}><input className="input" inputMode="numeric" value={shareMe} onChange={(e) => setShareMe(e.target.value)} aria-label="My profit share" /></Field>
            <div className="self-end pb-2 text-sm muted">{personName('patrick')}: {Math.max(0, 100 - Number(shareMe || 0))}%</div>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={withSalaries} onChange={(e) => setWithSalaries(e.target.checked)} aria-label="Include our salaries" />
            <span><b>Include our salaries</b> (more accurate) — business profit is taxed on top of your salary, so the tax on the business is usually higher. Leave off to see the business on its own.</span>
          </label>
          {withSalaries && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={`${personName('me')} — yearly salary before tax (TFN)`}><input className="input" inputMode="decimal" value={salMe} onChange={(e) => setSalMe(e.target.value)} placeholder="e.g. 65000" aria-label="My yearly salary" /></Field>
              <Field label={`${personName('patrick')} — yearly salary before tax (TFN)`}><input className="input" inputMode="decimal" value={salP} onChange={(e) => setSalP(e.target.value)} placeholder="e.g. 70000" aria-label="Partner yearly salary" /></Field>
            </div>
          )}
          <p className="text-xs muted">Sole trader: 100% to the person whose ABN it is. Partnership: the split in your partnership agreement. Salaries are only used for this estimate.</p>
        </div>
      )}
      <button className="btn-primary w-full">Save forecast settings</button>
    </form>
  );
}
