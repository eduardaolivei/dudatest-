import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store/StoreContext';
import type { BizAccount, BizStructure } from '../../domain/types';
import { DEFAULT_KM_RATE_CENTS, bizAccountBalance } from '../../domain/business';
import { centsToInput, formatMoney, parseMoney } from '../../domain/money';
import { bracketsFor, rulesOf } from '../../domain/tax';
import { fyStartYear, today } from '../../domain/dates';
import { disableBusiness, removeBizAccount, updateBizProfile, upsertBizAccount } from '../../store/actions';
import { uid } from '../../store/id';
import { ConfirmButton, Field, Modal, Money, PageHeader, Section } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { BusinessStart } from './Start';

export default function BusinessSetup() {
  const { data, update, setSpace } = useStore();
  const b = data.business;
  const nav = useNavigate();
  const [editing, setEditing] = useState<BizAccount | 'new' | null>(null);
  if (!b) return <BusinessStart />;
  const p = b.profile;
  const mode = data.settings.appMode ?? 'both';

  return (
    <div className="space-y-4">
      <PageHeader title="Business setup" subtitle="Details used for GST, tax set-aside and reports." />
      <ProfileForm key={JSON.stringify(p)} />

      <Section title="Business bank accounts" action={<button className="btn-primary text-xs" onClick={() => setEditing('new')}>+ Add account</button>}>
        {b.accounts.length === 0 ? (
          <p className="text-sm muted">Add the account(s) the business uses, with today's balance. Keep business money separate from personal — it makes tax time much easier.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {b.accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 py-2.5">
                <span className="font-medium">{a.name}</span>
                <span className="flex items-center gap-2">
                  <Money cents={bizAccountBalance(a, b.transactions)} className="font-semibold" />
                  <button className="btn-ghost p-1.5" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`}><Icon name="edit" className="h-4 w-4" /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <TaxRulesForm key={JSON.stringify(p.rules ?? {})} />

      <Section title="Categories">
        <p className="mb-2 text-sm muted">Create your own income and cost categories, with subcategories (e.g. Supplies → Bunnings, Microfibre).</p>
        <a className="btn-secondary text-xs" href="#/categories">Manage categories</a>
      </Section>

      <Section title="How this app is used">
        <div className="space-y-2 text-sm">
          {([
            ['both', '🏠 + 🏢 Household and business', 'Switch between Home and Business at the top.'],
            ['business', '🏢 Business only', 'Hides the household screens — for people who only want to track a business.'],
          ] as const).map(([value, label, desc]) => (
            <label key={value} className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 p-2.5 dark:border-slate-700">
              <input type="radio" name="mode" className="mt-1" checked={mode === value} onChange={() => update((d) => ({ ...d, settings: { ...d.settings, appMode: value } }), 'Saved')} />
              <span><b>{label}</b><br /><span className="text-xs muted">{desc}</span></span>
            </label>
          ))}
          <button className="text-xs font-medium text-brand-600 underline" onClick={() => { update((d) => ({ ...d, settings: { ...d.settings, appMode: 'household' } }), 'Business hidden — your data is kept'); setSpace('home'); nav('/'); }}>
            Hide the business module (keeps its data)
          </button>
        </div>
      </Section>

      <Section title="Danger zone">
        <p className="mb-2 text-sm muted">Delete all business entries and accounts. Household data is not affected. Download a backup first.</p>
        <ConfirmButton label="Delete all business data" confirmLabel="Tap again to delete business data" onConfirm={() => { update((d) => ({ ...disableBusiness(d), settings: { ...d.settings, appMode: 'household' } }), 'Business data deleted'); setSpace('home'); nav('/'); }} />
      </Section>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add business account' : 'Edit business account'}>
        {editing && (
          <AccountForm
            initial={editing === 'new' ? undefined : editing}
            onSave={(a) => { update((d) => upsertBizAccount(d, a), 'Account saved'); setEditing(null); }}
            onDelete={editing !== 'new' && !b.transactions.some((t) => t.accountId === editing.id) ? () => { update((d) => removeBizAccount(d, editing.id), 'Account deleted'); setEditing(null); } : undefined}
          />
        )}
      </Modal>
    </div>
  );
}

function ProfileForm() {
  const { data, update } = useStore();
  const p = data.business!.profile;
  const [name, setName] = useState(p.name);
  const [structure, setStructure] = useState<BizStructure>(p.structure);
  const [gst, setGst] = useState(p.gstRegistered);
  const [pct, setPct] = useState(String(p.taxReservePercent));
  const [km, setKm] = useState(((p.kmRateCents ?? DEFAULT_KM_RATE_CENTS) / 100).toFixed(2));
  const [err, setErr] = useState('');
  function save(e: FormEvent) {
    e.preventDefault();
    const n = Number(pct);
    if (!name.trim()) return setErr('Business name is required');
    if (!(n >= 0 && n <= 60)) return setErr('Tax set-aside must be between 0 and 60%');
    const kmc = Math.round(Number(km) * 100);
    if (!(kmc >= 0 && kmc <= 500)) return setErr('Cost per km must be between $0.00 and $5.00');
    setErr('');
    update((d) => updateBizProfile(d, { name: name.trim(), structure, gstRegistered: gst, taxReservePercent: n, kmRateCents: kmc }), 'Business details saved');
  }
  return (
    <form onSubmit={save}>
      <Section title="Business details">
        {err && <p className="mb-2 text-sm text-red-600" role="alert">{err}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Business name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="Business name" /></Field>
          <Field label="Structure">
            <select className="input" value={structure} onChange={(e) => setStructure(e.target.value as BizStructure)} aria-label="Business structure">
              <option value="sole_trader">Sole trader (ABN in your name)</option>
              <option value="partnership">Partnership</option>
              <option value="company">Company (Pty Ltd)</option>
              <option value="trust">Trust</option>
            </select>
          </Field>
          <Field label="Set aside for tax (% of profit)"><input className="input" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} aria-label="Tax set-aside percent" /></Field>
          <Field label="Vehicle cost per km (for jobs)"><input className="input" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} aria-label="Cost per km" /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" checked={gst} onChange={(e) => setGst(e.target.checked)} aria-label="Registered for GST" /> Registered for GST
          </label>
        </div>
        <p className="mt-2 text-xs muted">The cost per km is used to estimate travel on each job (the ATO cents-per-km rate was $0.88 for 2024–25 — check the current rate). Not sure about the % or GST? Ask your accountant — many sole traders set aside 20–30% of profit.</p>
        <button className="btn-primary mt-3">Save details</button>
      </Section>
    </form>
  );
}

function AccountForm({ initial, onSave, onDelete }: { initial?: BizAccount; onSave: (a: BizAccount) => void; onDelete?: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [bal, setBal] = useState(initial ? centsToInput(initial.openingBalance) : '');
  const [err, setErr] = useState('');
  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const c = parseMoney(bal || '0');
        if (!name.trim()) return setErr('Give it a nickname');
        if (c === null) return setErr('Enter a valid balance');
        onSave({ id: initial?.id ?? uid(), name: name.trim(), openingBalance: c });
      }}
    >
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      <Field label="Nickname"><input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. ANZ Business" aria-label="Business account name" /></Field>
      <Field label={initial ? 'Opening balance' : "Today's balance"}><input className="input" inputMode="decimal" value={bal} onChange={(e) => setBal(e.target.value)} placeholder="0.00" aria-label="Business account balance" /></Field>
      <p className="text-xs muted">🔒 Never store BSB or account numbers — a nickname is enough.</p>
      <div className="flex gap-2"><button className="btn-primary flex-1">Save</button>{onDelete && <ConfirmButton onConfirm={onDelete} />}</div>
    </form>
  );
}

/** Editable tax rules — defaults are Australian; change them if the ATO changes the rules. */
function TaxRulesForm() {
  const { data, update } = useStore();
  const p = data.business!.profile;
  const rules = rulesOf(p.rules);
  const fy = fyStartYear(today());
  const defaults = bracketsFor(fy).map((b) => ({ from: String(b.from), rate: String(Math.round(b.rate * 1000) / 10) }));
  const [open, setOpen] = useState(false);
  const [gst, setGst] = useState(String(rules.gstThreshold / 100));
  const [medicare, setMedicare] = useState(String(rules.medicarePct));
  const [company, setCompany] = useState(String(rules.companyRatePct));
  const [rows, setRows] = useState(p.rules?.brackets?.length ? p.rules.brackets.map((b) => ({ from: String(b.from), rate: String(b.ratePct) })) : defaults);
  const [err, setErr] = useState('');
  const custom = !!p.rules?.brackets?.length;

  function save(e: FormEvent) {
    e.preventDefault();
    const g = Number(gst), m = Number(medicare), c = Number(company);
    if (!(g >= 0 && g <= 10_000_000)) return setErr('GST threshold looks wrong');
    if (!(m >= 0 && m <= 10) || !(c >= 0 && c <= 60)) return setErr('Check the percentages');
    const brackets = rows.map((r) => ({ from: Number(r.from), ratePct: Number(r.rate) }));
    if (brackets.some((b) => !(b.from >= 0) || !(b.ratePct >= 0 && b.ratePct <= 100))) return setErr('Each bracket needs a starting amount and a rate between 0 and 100%');
    const same = JSON.stringify(brackets) === JSON.stringify(defaults.map((d) => ({ from: Number(d.from), ratePct: Number(d.rate) })));
    setErr('');
    update((d) => updateBizProfile(d, { ...d.business!.profile, rules: { gstThreshold: Math.round(g * 100), medicarePct: m, companyRatePct: c, brackets: same ? undefined : brackets } }), 'Tax rules saved');
    setOpen(false);
  }

  return (
    <Section title="Tax rules (editable)" action={!open && <button className="btn-secondary text-xs" onClick={() => setOpen(true)}>Edit</button>}>
      {!open ? (
        <p className="text-sm muted">
          GST threshold {formatMoney(rules.gstThreshold, { short: true })} · Medicare levy {rules.medicarePct}% · company tax {rules.companyRatePct}% · income tax brackets: {custom ? 'your own' : `Australian FY ${fy}–${String(fy + 1).slice(2)}`}. These start with the Australian rules; change them if the ATO changes them.
        </p>
      ) : (
        <form onSubmit={save} className="space-y-3" noValidate>
          {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="GST registration threshold ($)"><input className="input" inputMode="decimal" value={gst} onChange={(e) => setGst(e.target.value)} aria-label="GST threshold" /></Field>
            <Field label="Medicare levy (%)"><input className="input" inputMode="decimal" value={medicare} onChange={(e) => setMedicare(e.target.value)} aria-label="Medicare percent" /></Field>
            <Field label="Company tax rate (%)"><input className="input" inputMode="decimal" value={company} onChange={(e) => setCompany(e.target.value)} aria-label="Company tax percent" /></Field>
          </div>
          <div>
            <span className="label">Individual income tax brackets (income from $ → rate %)</span>
            <ul className="space-y-2">
              {rows.map((r, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="text-xs muted">from $</span>
                  <input className="input w-28 py-1.5" inputMode="numeric" value={r.from} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} aria-label={`Bracket ${i + 1} from`} />
                  <input className="input w-20 py-1.5" inputMode="decimal" value={r.rate} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))} aria-label={`Bracket ${i + 1} rate`} />
                  <span className="text-xs muted">%</span>
                  {rows.length > 1 && <button type="button" className="btn-ghost p-1 text-xs" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove bracket ${i + 1}`}>✕</button>}
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="btn-secondary text-xs" onClick={() => setRows([...rows, { from: '', rate: '' }])}>+ Add bracket</button>
              <button type="button" className="btn-ghost text-xs" onClick={() => { setRows(defaults); setGst('75000'); setMedicare('2'); setCompany('25'); }}>Reset to Australian defaults</button>
            </div>
          </div>
          <p className="text-xs muted">Used by the Forecast. With the Australian defaults, the brackets follow each financial year automatically (15% bracket in 2026–27, 14% from 2027–28).</p>
          <div className="flex gap-2"><button className="btn-primary flex-1">Save tax rules</button><button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      )}
    </Section>
  );
}
