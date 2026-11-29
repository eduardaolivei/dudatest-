import { useMemo, useState, type FormEvent } from 'react';
import { useStore } from '../../store/StoreContext';
import type { BizTx, Job } from '../../domain/types';
import { DEFAULT_KM_RATE_CENTS, formatHours, gstOf, jobSummary, jobsInRange, jobsTotals, type JobSummary } from '../../domain/business';
import { endOfMonth, formatDate, monthKey, monthLabel, startOfMonth, today } from '../../domain/dates';
import { formatMoney, parseMoney } from '../../domain/money';
import { removeJob, saveBizTx, upsertJob } from '../../store/actions';
import { uid } from '../../store/id';
import { Badge, ConfirmButton, Empty, Field, Modal, Money, PageHeader, Stat } from '../../components/ui';
import { BizTxForm, type BizPreset } from '../../components/BizTxForm';
import { Icon } from '../../components/Icon';
import { BusinessStart } from './Start';

const perHour = (c: number | null) => (c === null ? '—' : `${formatMoney(c)}/h`);

export default function BusinessJobs() {
  const { data, month } = useStore();
  const b = data.business;
  const [allTime, setAllTime] = useState(false);
  const [editing, setEditing] = useState<Job | 'new' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<BizPreset | null>(null);
  const [editingTx, setEditingTx] = useState<BizTx | null>(null);

  const jobs = useMemo(() => {
    if (!b) return [];
    const list = allTime ? b.jobs ?? [] : jobsInRange(b, { start: startOfMonth(month), end: endOfMonth(month) });
    return [...list].sort((x, y) => y.date.localeCompare(x.date) || y.createdAt.localeCompare(x.createdAt));
  }, [b, month, allTime]);
  if (!b) return <BusinessStart />;
  const totals = jobsTotals(b, jobs);
  const open = openId ? (b.jobs ?? []).find((j) => j.id === openId) : undefined;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Jobs"
        subtitle={`What each job really earned per hour · ${allTime ? 'all time' : monthLabel(monthKey(month))}`}
        actions={<button className="btn-primary" onClick={() => setEditing('new')}>+ New job</button>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Jobs" value={0} display={String(totals.count)} icon="bag" hint={formatHours(Math.round(totals.hours * 60)) + ' worked'} />
        <Stat label="Revenue" value={totals.revenue} tone="good" icon="arrowDown" hint={b.profile.gstRegistered ? 'Excluding GST' : undefined} />
        <Stat label="Earned per hour" value={0} display={perHour(totals.perHourGross)} icon="chart" hint="Before costs" />
        <Stat label="Kept per hour" value={0} display={perHour(totals.perHourNet)} tone={totals.perHourNet !== null && totals.perHourNet < 0 ? 'bad' : 'good'} icon="wallet" hint="After costs & tax set-aside" />
      </div>
      <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={allTime} onChange={(e) => setAllTime(e.target.checked)} /> Show all jobs (not just this month)</label>

      {jobs.length === 0 ? (
        <div className="card">
          <Empty icon="bag" title="No jobs yet" text="Add a job with the time it took, what you charged, and costs like materials, taxi/Uber, parking or km driven — you'll see what you really earned per hour." action={<button className="btn-primary" onClick={() => setEditing('new')}>New job</button>} />
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {jobs.map((j) => {
            const s = jobSummary(b, j);
            return (
              <li key={j.id}>
                <button className="card w-full space-y-2 text-left hover:border-brand-500" onClick={() => setOpenId(j.id)} aria-label={`Open job ${j.name}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{j.name}</div>
                      <div className="text-xs muted">{formatDate(j.date)} · {formatHours(j.minutes)}{j.client ? ` · ${j.client}` : ''}{j.km ? ` · ${j.km} km` : ''}</div>
                    </div>
                    <div className="text-right">
                      <div className={`text-lg font-bold tabular-nums ${s.perHourNet !== null && s.perHourNet < 0 ? 'text-red-600' : 'text-emerald-600 dark:text-emerald-400'}`}>{perHour(s.perHourNet)}</div>
                      <div className="text-[11px] muted">kept per hour</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div><div className="muted">Revenue</div><Money cents={s.revenue} className="font-semibold" /></div>
                    <div><div className="muted">Costs</div><Money cents={s.costs} className="font-semibold" /></div>
                    <div><div className="muted">Net</div><Money cents={s.net} className="font-semibold" /></div>
                  </div>
                  {s.revenue === 0 && <p className="text-xs text-amber-700 dark:text-amber-300">No income linked yet — add what you charged.</p>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs muted">“Kept per hour” = (revenue − materials − travel − other costs − tax set-aside) ÷ hours. Revenue and costs exclude GST. A guide, not tax advice.</p>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New job' : 'Edit job'}>
        {editing && <JobForm initial={editing === 'new' ? undefined : editing} onDone={(id) => { setEditing(null); if (id) setOpenId(id); }} />}
      </Modal>

      <Modal open={!!open && !editing && !adding && !editingTx} onClose={() => setOpenId(null)} title={open?.name ?? ''} wide>
        {open && <JobDetail job={open} summary={jobSummary(b, open)} onEdit={() => setEditing(open)} onAdd={setAdding} onEditTx={setEditingTx} onDeleted={() => setOpenId(null)} />}
      </Modal>

      <Modal open={!!adding} onClose={() => setAdding(null)} title="Add to job">
        {adding && <BizTxForm preset={adding} onDone={() => setAdding(null)} />}
      </Modal>
      <Modal open={!!editingTx} onClose={() => setEditingTx(null)} title="Edit entry">
        {editingTx && <BizTxForm key={editingTx.id} initial={editingTx} onDone={() => setEditingTx(null)} />}
      </Modal>
    </div>
  );
}

function Row({ label, value, strong, muted, negative }: { label: string; value: number; strong?: boolean; muted?: boolean; negative?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1 ${muted ? 'muted' : ''}`}>
      <span className={strong ? 'font-semibold' : ''}>{label}</span>
      <Money cents={negative ? -value : value} className={strong ? 'text-lg font-bold' : 'font-medium'} />
    </div>
  );
}

function JobDetail({ job, summary: s, onEdit, onAdd, onEditTx, onDeleted }: { job: Job; summary: JobSummary; onEdit: () => void; onAdd: (p: BizPreset) => void; onEditTx: (t: BizTx) => void; onDeleted: () => void }) {
  const { data, update } = useStore();
  const kmRate = data.business!.profile.kmRateCents ?? DEFAULT_KM_RATE_CENTS;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 text-xs">
        <Badge>{formatDate(job.date)}</Badge><Badge>{formatHours(job.minutes)}</Badge>
        {job.client && <Badge>{job.client}</Badge>}{job.km ? <Badge>{job.km} km</Badge> : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><div className="text-xs muted">Earned per hour</div><div className="text-xl font-bold tabular-nums">{perHour(s.perHourGross)}</div></div>
        <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/40"><div className="text-xs muted">Kept per hour</div><div className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{perHour(s.perHourNet)}</div></div>
      </div>
      <div className="text-sm">
        <Row label="Revenue (what you charged)" value={s.revenue} />
        <Row label="Materials" value={s.materials} negative muted />
        <Row label="Travel (taxi/Uber, fuel, parking, tolls)" value={s.travel} negative muted />
        {s.kmCost > 0 && <Row label={`Vehicle: ${job.km} km × ${formatMoney(kmRate)}`} value={s.kmCost} negative muted />}
        <Row label="Other costs" value={s.other} negative muted />
        <div className="border-t border-slate-200 dark:border-slate-700"><Row label="Profit on this job" value={s.profit} strong /></div>
        <Row label={`Set aside for tax (${data.business!.profile.taxReservePercent}%)`} value={s.tax} negative muted />
        <Row label="What you really kept" value={s.net} strong />
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary text-xs" onClick={() => onAdd({ kind: 'income', category: 'Services', jobId: job.id, description: job.name })}>+ Income</button>
        <button className="btn-secondary text-xs" onClick={() => onAdd({ kind: 'expense', category: 'Supplies & materials', jobId: job.id, description: `Materials – ${job.name}` })}>+ Materials</button>
        <button className="btn-secondary text-xs" onClick={() => onAdd({ kind: 'expense', category: 'Travel', subcategory: 'Taxi / Uber', jobId: job.id, description: `Travel – ${job.name}` })}>+ Travel / taxi</button>
        <button className="btn-secondary text-xs" onClick={() => onAdd({ kind: 'expense', category: 'Other costs', jobId: job.id, description: job.name })}>+ Other cost</button>
      </div>

      <div>
        <div className="mb-1 text-xs font-semibold muted">ENTRIES LINKED TO THIS JOB</div>
        {s.entries.length === 0 ? <p className="text-sm muted">Nothing linked yet.</p> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {s.entries.map((t) => (
              <li key={t.id}>
                <button className="flex w-full items-center justify-between gap-2 py-2 text-left text-sm" onClick={() => onEditTx(t)} aria-label={`Edit ${t.description}`}>
                  <span className="min-w-0 truncate">{t.description} <span className="text-xs muted">· {t.category}{t.subcategory ? ` › ${t.subcategory}` : ''}</span></span>
                  <Money cents={t.kind === 'income' ? t.amount : -t.amount} signed className={t.kind === 'income' ? 'font-medium text-emerald-600' : 'font-medium'} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        <button className="btn-secondary text-xs" onClick={onEdit}><Icon name="edit" className="h-3.5 w-3.5" />Edit job</button>
        <ConfirmButton label="Delete job" confirmLabel="Tap again (entries are kept)" onConfirm={() => { update((d) => removeJob(d, job.id), 'Job deleted — its entries were kept'); onDeleted(); }} />
      </div>
    </div>
  );
}

function JobForm({ initial, onDone }: { initial?: Job; onDone: (openId?: string) => void }) {
  const { data, update } = useStore();
  const b = data.business!;
  const gstOn = b.profile.gstRegistered;
  const [name, setName] = useState(initial?.name ?? '');
  const [client, setClient] = useState(initial?.client ?? '');
  const [date, setDate] = useState(initial?.date ?? today());
  const [hours, setHours] = useState(initial ? String(Math.floor(initial.minutes / 60)) : '');
  const [mins, setMins] = useState(initial ? String(initial.minutes % 60) : '0');
  const [km, setKm] = useState(initial?.km ? String(initial.km) : '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  // quick money fields (new jobs only) — each becomes a linked business entry
  const [charged, setCharged] = useState('');
  const [materials, setMaterials] = useState('');
  const [travel, setTravel] = useState('');
  const [err, setErr] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const h = Number(hours || 0), m = Number(mins || 0), k = km.trim() ? Number(km) : undefined;
    if (!name.trim()) return setErr('Name the job, e.g. “Bond clean – Bondi”');
    if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || m < 0 || m >= 60 || h * 60 + m <= 0) return setErr('Enter the time it took (hours and minutes)');
    if (k !== undefined && !(k >= 0 && k < 10000)) return setErr('Km must be a number');
    const money = [charged, materials, travel].map((v) => (v.trim() ? parseMoney(v) : 0));
    if (money.some((v) => v === null || (v as number) < 0)) return setErr('Check the amounts (numbers only, e.g. 150 or 32.50)');
    const job: Job = { id: initial?.id ?? uid(), name: name.trim(), client: client.trim() || undefined, date, minutes: Math.round(h * 60 + m), km: k || undefined, notes: notes.trim() || undefined, createdAt: initial?.createdAt ?? new Date().toISOString() };
    const accountId = b.accounts[0]?.id;
    const entry = (kind: 'income' | 'expense', amount: number, category: string, description: string, subcategory?: string): BizTx => ({
      id: uid(), kind, amount, gst: gstOn ? gstOf(amount) : 0, description, date, category, subcategory, accountId, party: kind === 'income' ? job.client : undefined, jobId: job.id, createdAt: new Date().toISOString(),
    });
    update((d) => {
      let next = upsertJob(d, job);
      if (!initial) {
        const [c, mat, tr] = money as number[];
        if (c > 0) next = saveBizTx(next, entry('income', c, 'Services', job.name));
        if (mat > 0) next = saveBizTx(next, entry('expense', mat, 'Supplies & materials', `Materials – ${job.name}`));
        if (tr > 0) next = saveBizTx(next, entry('expense', tr, 'Travel', `Travel – ${job.name}`, 'Taxi / Uber'));
      }
      return next;
    }, initial ? 'Job saved' : 'Job added');
    onDone(job.id);
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      <Field label="Job"><input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bond clean – Bondi" aria-label="Job name" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Client"><input className="input" value={client} onChange={(e) => setClient(e.target.value)} aria-label="Job client" /></Field>
        <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Job date" /></Field>
        <Field label="Hours"><input className="input" inputMode="numeric" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="3" aria-label="Hours" /></Field>
        <Field label="Minutes"><input className="input" inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} placeholder="30" aria-label="Minutes" /></Field>
        <Field label="Km driven (optional)"><input className="input" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} placeholder="e.g. 18" aria-label="Km driven" /></Field>
      </div>
      {!initial && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
          <div className="text-sm font-medium">Money for this job (optional — you can add more later)</div>
          <div className="grid grid-cols-3 gap-2">
            <Field label={gstOn ? 'Charged (incl GST)' : 'Charged'}><input className="input" inputMode="decimal" value={charged} onChange={(e) => setCharged(e.target.value)} placeholder="0.00" aria-label="Amount charged" /></Field>
            <Field label="Materials"><input className="input" inputMode="decimal" value={materials} onChange={(e) => setMaterials(e.target.value)} placeholder="0.00" aria-label="Materials cost" /></Field>
            <Field label="Taxi / Uber / parking"><input className="input" inputMode="decimal" value={travel} onChange={(e) => setTravel(e.target.value)} placeholder="0.00" aria-label="Travel cost" /></Field>
          </div>
          <p className="text-xs muted">Each amount is saved as a business entry linked to this job{gstOn ? ' (GST worked out automatically)' : ''}.</p>
        </div>
      )}
      <Field label="Notes"><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <button className="btn-primary w-full py-3">{initial ? 'Save job' : 'Add job'}</button>
      {initial && <p className="text-xs muted">To change amounts, open the job and tap an entry.</p>}
    </form>
  );
}
