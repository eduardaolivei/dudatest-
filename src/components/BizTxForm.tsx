import { useState, type FormEvent } from 'react';
import { useStore } from '../store/StoreContext';
import type { BizTx, BizTxKind, Person } from '../domain/types';
import { GST_FREE_BY_DEFAULT, bizCategoriesFor, bizSubcategoriesFor, gstOf } from '../domain/business';
import { centsToInput, formatMoney, parseMoney } from '../domain/money';
import { today } from '../domain/dates';
import { PAYMENT_METHODS } from '../domain/categories';
import { addBizCategory, addBizSubcategory, removeBizTx, saveBizTx, upsertBizAccount } from '../store/actions';
import { uid } from '../store/id';
import { ConfirmButton, Field, Modal, Segmented } from './ui';

const KIND_LABEL: Record<BizTxKind, string> = { income: 'Income', expense: 'Cost', drawing: 'Owner drawing', contribution: 'Owner money in' };

/** Add or edit one business entry. GST is worked out from the GST-inclusive amount (1/11). */
export interface BizPreset {
  kind?: BizTxKind;
  category?: string;
  subcategory?: string;
  jobId?: string;
  description?: string;
}

export function BizTxForm({ initial, onDone, preset }: { initial?: BizTx; onDone: () => void; preset?: BizPreset }) {
  const { data, update, personName } = useStore();
  const b = data.business!;
  const gstOn = b.profile.gstRegistered;
  const [kind, setKind] = useState<BizTxKind>(initial?.kind ?? preset?.kind ?? 'expense');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount) : '');
  const [description, setDescription] = useState(initial?.description ?? preset?.description ?? '');
  const [category, setCategory] = useState(initial?.category ?? preset?.category ?? (preset?.kind === 'income' ? 'Services' : 'Supplies & materials'));
  const [date, setDate] = useState(initial?.date ?? today());
  const [accountId, setAccountId] = useState(initial?.accountId ?? b.accounts[0]?.id ?? '');
  const [newAcc, setNewAcc] = useState<{ name: string; balance: string } | null>(null); // creating an account on the spot
  const [party, setParty] = useState(initial?.party ?? '');
  const [paymentMethod, setPaymentMethod] = useState(initial?.paymentMethod ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [hasGst, setHasGst] = useState(initial ? initial.gst > 0 : true);
  const [gstText, setGstText] = useState(initial && initial.gst ? centsToInput(initial.gst) : '');
  const householdAccounts = data.accounts;
  const canMirror = kind === 'drawing' && householdAccounts.length > 0 && (data.settings.appMode ?? 'household') !== 'business';
  const [mirror, setMirror] = useState(initial ? !!initial.householdTxId : true);
  const linked = initial?.householdTxId ? data.transactions.find((t) => t.id === initial.householdTxId) : undefined;
  const [homeAccount, setHomeAccount] = useState(linked?.accountId ?? householdAccounts.find((a) => a.type !== 'savings')?.id ?? '');
  const [homePerson, setHomePerson] = useState<Person>(linked?.person ?? 'joint');
  const [err, setErr] = useState('');

  const cats = kind === 'income' || kind === 'expense' ? bizCategoriesFor(b, kind) : [];
  const [newCat, setNewCat] = useState<string | null>(null);
  const [subcategory, setSubcategory] = useState(initial?.subcategory ?? preset?.subcategory ?? '');
  const [jobId, setJobId] = useState(initial?.jobId ?? preset?.jobId ?? '');
  const jobs = [...(b.jobs ?? [])].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 50);
  const [newSub, setNewSub] = useState<string | null>(null);
  const subs = bizSubcategoriesFor(b, category);
  const cents = parseMoney(amount);
  const autoGst = cents && cents > 0 ? gstOf(cents) : 0;
  const gstApplies = gstOn && (kind === 'income' || kind === 'expense');

  function changeKind(k: BizTxKind) {
    setKind(k);
    setNewCat(null);
    setSubcategory('');
    setNewSub(null);
    if (k === 'income') setCategory('Services');
    else if (k === 'expense') setCategory('Supplies & materials');
    else setCategory(k === 'drawing' ? 'Owner drawing' : 'Owner contribution');
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (cents === null || cents <= 0) return setErr('Enter an amount greater than $0');
    if (kind !== 'drawing' && kind !== 'contribution' && !description.trim()) return setErr('Add a short description (client, invoice or what you bought)');
    let gst = 0;
    if (gstApplies && hasGst) {
      const manual = gstText.trim() ? parseMoney(gstText) : autoGst;
      if (manual === null || manual < 0 || manual > cents) return setErr('GST amount looks wrong');
      gst = manual;
    }
    if (canMirror && mirror && !homeAccount) return setErr('Choose the household account the money went to');
    if (newAcc !== null && !newAcc.name.trim()) return setErr('Give the new business account a nickname');
    const accBalance = newAcc ? (newAcc.balance.trim() ? parseMoney(newAcc.balance) : 0) : 0;
    if (accBalance === null) return setErr('Check the account balance (numbers only, e.g. 1500)');
    const createdAccId = newAcc ? uid() : null;
    if (newCat !== null && !newCat.trim()) return setErr('Type a name for the new category');
    if (newSub !== null && !newSub.trim()) return setErr('Type a name for the new subcategory');
    // Brand-new category / subcategory typed in the form: use it and keep it for next time.
    const typedCat = newCat?.trim();
    const finalCat = typedCat ? cats.find((c) => c.toLowerCase() === typedCat.toLowerCase()) ?? typedCat : category;
    const typedSub = newSub?.trim();
    const catSubs = bizSubcategoriesFor(b, finalCat);
    const finalSub = typedSub ? catSubs.find((c) => c.toLowerCase() === typedSub.toLowerCase()) ?? typedSub : subcategory || undefined;
    const tx: BizTx = {
      id: initial?.id ?? uid(),
      kind,
      amount: cents,
      gst,
      description: description.trim() || KIND_LABEL[kind],
      date,
      category: finalCat,
      subcategory: kind === 'income' || kind === 'expense' ? finalSub : undefined,
      jobId: (kind === 'income' || kind === 'expense') && jobId ? jobId : undefined,
      accountId: createdAccId ?? (accountId || undefined),
      party: party.trim() || undefined,
      paymentMethod: paymentMethod || undefined,
      notes: notes.trim() || undefined,
      householdTxId: initial?.householdTxId,
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    };
    update((d) => {
      let next = d;
      if (newAcc && createdAccId) next = upsertBizAccount(next, { id: createdAccId, name: newAcc.name.trim(), openingBalance: accBalance });
      if (typedCat && (kind === 'income' || kind === 'expense') && !cats.includes(finalCat)) next = addBizCategory(next, kind, finalCat);
      if (finalSub && !catSubs.includes(finalSub)) next = addBizSubcategory(next, finalCat, finalSub);
      return saveBizTx(next, tx, canMirror && mirror ? { householdAccountId: homeAccount, person: homePerson } : null);
    }, initial ? 'Changes saved' : `${KIND_LABEL[kind]} saved`);
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <Segmented
        size="sm"
        value={kind}
        onChange={changeKind}
        options={(['income', 'expense', 'drawing', 'contribution'] as const).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
      />
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      <Field label={gstApplies ? 'Amount (GST included)' : 'Amount'}>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg muted">$</span>
          <input autoFocus inputMode="decimal" className="input pl-7 text-2xl font-semibold" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Business amount" />
        </div>
      </Field>
      {gstApplies && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-2.5 text-sm dark:bg-slate-800/60">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={hasGst} onChange={(e) => setHasGst(e.target.checked)} aria-label="Includes GST" />
            Includes GST
          </label>
          {hasGst && (
            <label className="flex items-center gap-1.5 text-xs muted">
              GST
              <input className="input w-24 py-1 text-right text-sm" inputMode="decimal" placeholder={centsToInput(autoGst)} value={gstText} onChange={(e) => setGstText(e.target.value)} aria-label="GST amount" />
              <span>(auto: {formatMoney(autoGst)})</span>
            </label>
          )}
        </div>
      )}
      <Field label="Description">
        <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={kind === 'income' ? 'e.g. Invoice #102 – end of lease clean' : kind === 'expense' ? 'e.g. Cleaning products – Bunnings' : 'Optional'} aria-label="Business description" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {cats.length > 0 && (
          <Field label="Category">
            <select
              className="input"
              value={newCat !== null ? '__new__' : category}
              onChange={(e) => {
                setSubcategory('');
                setNewSub(null);
                if (e.target.value === '__new__') return setNewCat('');
                setNewCat(null);
                setCategory(e.target.value);
                if (gstOn) setHasGst(!GST_FREE_BY_DEFAULT.includes(e.target.value));
              }}
              aria-label="Business category"
            >
              {cats.map((c) => <option key={c}>{c}</option>)}
              {!cats.includes(category) && <option value={category}>{category}</option>}
              <option value="__new__">+ New category…</option>
            </select>
          </Field>
        )}
        {cats.length > 0 && newCat === null && (
          <Field label="Subcategory">
            <select className="input" value={newSub !== null ? '__new__' : subcategory} onChange={(e) => { if (e.target.value === '__new__') setNewSub(''); else { setNewSub(null); setSubcategory(e.target.value); } }} aria-label="Business subcategory">
              <option value="">—</option>
              {subs.map((x) => <option key={x}>{x}</option>)}
              {subcategory && !subs.includes(subcategory) && <option value={subcategory}>{subcategory}</option>}
              <option value="__new__">+ New subcategory…</option>
            </select>
          </Field>
        )}
        <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Business date" /></Field>
        <Field label="Business account">
          <select className="input" value={newAcc !== null ? '__new__' : accountId} onChange={(e) => { if (e.target.value === '__new__') setNewAcc({ name: '', balance: '' }); else { setNewAcc(null); setAccountId(e.target.value); } }} aria-label="Business account">
            <option value="">{b.accounts.length ? '— none —' : '— no business account yet —'}</option>
            {b.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            <option value="__new__">+ New business account…</option>
          </select>
        </Field>
        {(kind === 'income' || kind === 'expense') && jobs.length > 0 && (
          <Field label="Job (optional)">
            <select className="input" value={jobId} onChange={(e) => setJobId(e.target.value)} aria-label="Job">
              <option value="">— not linked —</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.name} · {j.date.slice(8, 10)}/{j.date.slice(5, 7)}</option>)}
            </select>
          </Field>
        )}
        {(kind === 'income' || kind === 'expense') && (
          <Field label={kind === 'income' ? 'Client' : 'Supplier'}><input className="input" value={party} onChange={(e) => setParty(e.target.value)} aria-label="Client or supplier" /></Field>
        )}
        {kind === 'expense' && (
          <Field label="Paid with">
            <select className="input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              <option value="">—</option>
              {PAYMENT_METHODS.map((p) => <option key={p}>{p}</option>)}
            </select>
          </Field>
        )}
      </div>
      {newAcc !== null && (
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <Field label="New business account"><input autoFocus className="input" value={newAcc.name} onChange={(e) => setNewAcc({ ...newAcc, name: e.target.value })} placeholder="e.g. ANZ Business" aria-label="New business account name" /></Field>
          <Field label="Balance today (before this entry)"><input className="input" inputMode="decimal" value={newAcc.balance} onChange={(e) => setNewAcc({ ...newAcc, balance: e.target.value })} placeholder="0.00" aria-label="New business account balance" /></Field>
          <p className="col-span-2 text-xs muted">🔒 A nickname is enough — never the BSB or account number.</p>
        </div>
      )}
      {newCat !== null && (
        <Field label={kind === 'income' ? 'New income category' : 'New cost category'}>
          <input autoFocus className="input" value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder={kind === 'income' ? 'e.g. End of lease cleans' : 'e.g. Uniforms, Parking'} aria-label="New business category name" />
        </Field>
      )}
      {newSub !== null && (
        <Field label={`New subcategory in ${category}`}>
          <input autoFocus className="input" value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder="e.g. Bunnings, Microfibre cloths" aria-label="New business subcategory name" />
        </Field>
      )}
      {canMirror && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} aria-label="Also add to household" />
            Also add it as income in our household
          </label>
          {mirror && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Into household account">
                <select className="input" value={homeAccount} onChange={(e) => setHomeAccount(e.target.value)} aria-label="Household account">
                  {householdAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="For">
                <select className="input" value={homePerson} onChange={(e) => setHomePerson(e.target.value as Person)}>
                  <option value="joint">Joint</option><option value="me">{personName('me')}</option><option value="patrick">{personName('patrick')}</option>
                </select>
              </Field>
            </div>
          )}
          <p className="text-xs muted">The business records it as a drawing (not a cost); the household receives it as income. Counted once on each side.</p>
        </div>
      )}
      {kind === 'drawing' && !canMirror && <p className="text-xs muted">Money you take out for yourselves. It is not a business cost.</p>}
      {kind === 'contribution' && <p className="text-xs muted">Your own money put into the business. It is not business income.</p>}
      <Field label="Notes"><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <div className="flex gap-2">
        <button className="btn-primary flex-1 py-3">{initial ? 'Save changes' : 'Save'}</button>
        {initial && <ConfirmButton onConfirm={() => { update((d) => removeBizTx(d, initial.id), 'Deleted'); onDone(); }} />}
      </div>
    </form>
  );
}

/** The + button's sheet when the Business space is active. */
export function BizQuickAdd() {
  const { bizAdd, setBizAdd, data } = useStore();
  if (!bizAdd || !data.business) return null;
  return (
    <Modal open onClose={() => setBizAdd(false)} title="Add business entry">
      <BizTxForm onDone={() => setBizAdd(false)} />
    </Modal>
  );
}
