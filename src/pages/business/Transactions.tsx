import { useMemo, useState } from 'react';
import { useStore } from '../../store/StoreContext';
import type { BizTx, BizTxKind } from '../../domain/types';
import { endOfMonth, formatDate, startOfMonth } from '../../domain/dates';
import { sum } from '../../domain/money';
import { Badge, Empty, Modal, Money, PageHeader } from '../../components/ui';
import { BizTxForm } from '../../components/BizTxForm';
import { Icon } from '../../components/Icon';
import { downloadCSV } from '../../components/exporters';
import { BusinessStart } from './Start';

const LABEL: Record<BizTxKind, string> = { income: 'Income', expense: 'Cost', drawing: 'Drawing', contribution: 'Money in' };

export default function BusinessTransactions() {
  const { data, month, setBizAdd } = useStore();
  const b = data.business;
  const [kind, setKind] = useState<BizTxKind | 'all'>('all');
  const [q, setQ] = useState('');
  const [allTime, setAllTime] = useState(false);
  const [editing, setEditing] = useState<BizTx | null>(null);

  const list = useMemo(() => {
    if (!b) return [];
    const s = q.trim().toLowerCase();
    const start = startOfMonth(month), end = endOfMonth(month);
    return b.transactions
      .filter((t) => allTime || (t.date >= start && t.date <= end))
      .filter((t) => kind === 'all' || t.kind === kind)
      .filter((t) => !s || [t.description, t.party, t.category, t.notes].some((x) => x?.toLowerCase().includes(s)))
      .sort((a, c) => c.date.localeCompare(a.date) || c.createdAt.localeCompare(a.createdAt));
  }, [b, month, kind, q, allTime]);
  if (!b) return <BusinessStart />;
  const accName = new Map(b.accounts.map((a) => [a.id, a.name]));

  const exportCSV = () =>
    downloadCSV(`${b.profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-transactions.csv`,
      ['Date', 'Type', 'Description', 'Category', 'Client/Supplier', 'Account', 'Amount incl GST', 'GST', 'Amount ex GST', 'Notes'],
      list.map((t) => [formatDate(t.date), LABEL[t.kind], t.description, t.category, t.party ?? '', accName.get(t.accountId ?? '') ?? '', (t.amount / 100).toFixed(2), (t.gst / 100).toFixed(2), ((t.amount - t.gst) / 100).toFixed(2), t.notes ?? '']));

  return (
    <div className="space-y-3">
      <PageHeader
        title="Business activity"
        subtitle={allTime ? 'All time' : 'Selected month'}
        actions={
          <>
            <button className="btn-secondary" onClick={exportCSV} disabled={!list.length}><Icon name="download" className="h-4 w-4" />CSV</button>
            <button className="btn-primary" onClick={() => setBizAdd(true)}>+ Add</button>
          </>
        }
      />
      <div className="card space-y-2">
        <input className="input" placeholder="Search client, supplier, description…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search business entries" />
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto py-1.5 text-sm" value={kind} onChange={(e) => setKind(e.target.value as BizTxKind | 'all')} aria-label="Business entry type">
            <option value="all">All types</option><option value="income">Income</option><option value="expense">Costs</option><option value="drawing">Drawings</option><option value="contribution">Money in</option>
          </select>
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={allTime} onChange={(e) => setAllTime(e.target.checked)} /> All time</label>
        </div>
        <div className="flex gap-4 text-sm">
          <span>In: <Money cents={sum(list.filter((t) => t.kind === 'income').map((t) => t.amount))} className="font-semibold text-emerald-600" /></span>
          <span>Costs: <Money cents={sum(list.filter((t) => t.kind === 'expense').map((t) => t.amount))} className="font-semibold" /></span>
          <span className="muted">{list.length} items</span>
        </div>
      </div>
      {list.length === 0 ? (
        <div className="card"><Empty title="Nothing here" text="Add client payments and business costs with the + button." action={<button className="btn-primary" onClick={() => setBizAdd(true)}>Add entry</button>} /></div>
      ) : (
        <ul className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
          {list.map((t) => {
            const positive = t.kind === 'income' || t.kind === 'contribution';
            return (
              <li key={t.id}>
                <button className="flex w-full items-center gap-3 px-4 py-2.5 text-left" onClick={() => setEditing(t)} aria-label={`Edit ${t.description}`}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{t.description}</div>
                    <div className="flex flex-wrap items-center gap-1 text-xs muted">
                      <span>{formatDate(t.date)}</span>·<span>{t.category}{t.subcategory ? ` › ${t.subcategory}` : ''}</span>{t.party && <>·<span>{t.party}</span></>}
                      {t.kind !== 'income' && t.kind !== 'expense' && <Badge>{LABEL[t.kind]}</Badge>}
                      {t.gst > 0 && <Badge>GST <Money cents={t.gst} /></Badge>}
                      {t.householdTxId && <Badge>also in household</Badge>}
                    </div>
                  </div>
                  <Money cents={positive ? t.amount : -t.amount} signed className={`font-semibold ${positive ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit business entry">
        {editing && <BizTxForm key={editing.id} initial={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}
