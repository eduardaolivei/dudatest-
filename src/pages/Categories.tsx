import { useState, type FormEvent } from 'react';
import { useStore } from '../store/StoreContext';
import { categoriesFor, isBuiltInCategory, isBuiltInSubcategory, subcategoriesFor, themeFor } from '../domain/categories';
import { bizCategoriesFor, bizSubcategoriesFor, isBuiltInBizCategory } from '../domain/business';
import {
  addBizCategory,
  addBizSubcategory,
  addCategory,
  addSubcategory,
  categoryUsage,
  removeBizCategory,
  removeBizSubcategory,
  removeCategory,
  removeSubcategory,
  renameBizCategory,
  renameBizSubcategory,
  renameCategory,
  renameSubcategory,
  subcategoryUsage,
} from '../store/actions';
import { Badge, ConfirmButton, Field, Modal, PageHeader, Segmented } from '../components/ui';
import { Icon } from '../components/Icon';

type Editing =
  | { scope: 'home'; type: 'category'; category: string }
  | { scope: 'home'; type: 'sub'; category: string; name: string }
  | { scope: 'biz'; type: 'category'; kind: 'income' | 'expense'; category: string }
  | { scope: 'biz'; type: 'sub'; category: string; name: string };

const validName = (n: string, existing: string[]) => {
  if (!n.trim()) return 'Type a name';
  if (n.includes('›')) return 'Please don’t use the › character';
  if (existing.some((x) => x.toLowerCase() === n.trim().toLowerCase())) return `“${n.trim()}” already exists`;
  return '';
};

/** Manage categories and subcategories — for the household and, if switched on, the business. */
export default function Categories() {
  const { data, space } = useStore();
  const [tab, setTab] = useState<'home' | 'biz'>(space === 'business' && data.business ? 'biz' : 'home');
  const [editing, setEditing] = useState<Editing | null>(null);
  const businessOnly = data.settings.appMode === 'business';
  const current = businessOnly ? 'biz' : tab;

  return (
    <div className="space-y-4">
      <PageHeader title="Categories" subtitle="Create your own categories and subcategories, rename or remove them." />
      {data.business && !businessOnly && (
        <Segmented value={tab} onChange={setTab} options={[{ value: 'home', label: '🏠 Household categories' }, { value: 'biz', label: '🏢 Business categories' }]} />
      )}
      {current === 'home' ? <HouseholdCategories onEdit={setEditing} /> : data.business ? <BusinessCategories onEdit={setEditing} /> : null}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? (editing.type === 'sub' ? editing.name : editing.category) : ''}>
        {editing && <EditDialog editing={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Household
// ---------------------------------------------------------------------------
function HouseholdCategories({ onEdit }: { onEdit: (e: Editing) => void }) {
  const { data, update } = useStore();
  const cats = categoriesFor(data.settings);
  return (
    <>
      <NewCategory existing={cats} withEmoji onAdd={(name, emoji) => update((d) => addCategory(d, name, emoji), `Category “${name}” created`)} label="New household category" />
      <div className="grid gap-3 md:grid-cols-2">
        {cats.map((c) => {
          const t = themeFor(c, data.settings);
          const subs = subcategoriesFor(c, data.settings);
          const hidden = (data.settings.hiddenSubcategories?.[c] ?? []).filter((x) => isBuiltInSubcategory(c, x));
          return (
            <section key={c} className={`rounded-2xl border p-4 ${t.card}`}>
              <div className="mb-3 flex items-center gap-3">
                <span className={`grid h-8 w-8 place-items-center rounded-xl text-base ${t.chip}`} aria-hidden>{t.emoji}</span>
                <h2 className={`text-base font-semibold ${t.title}`}>{c}</h2>
                <span className={`rounded-full px-1.5 text-[11px] font-semibold ${t.chip}`}>{subs.length}</span>
                {!isBuiltInCategory(c) && (
                  <button className="btn-ghost ml-auto p-1.5" onClick={() => onEdit({ scope: 'home', type: 'category', category: c })} aria-label={`Edit category ${c}`}><Icon name="edit" className="h-4 w-4" /></button>
                )}
              </div>
              <Chips items={subs} chipClass={t.sub} onPick={(s) => onEdit({ scope: 'home', type: 'sub', category: c, name: s })} category={c} />
              <AddInline placeholder="New subcategory…" ariaLabel={`New subcategory in ${c}`} buttonLabel={`Add subcategory to ${c}`} buttonClass={t.button} existing={subs} onAdd={(name) => update((d) => addSubcategory(d, c, name), `“${name}” added to ${c}`)} />
              {hidden.length > 0 && (
                <p className="mt-2 text-xs muted">
                  Removed: {hidden.map((h, i) => (
                    <span key={h}>{i > 0 && ', '}<button className="underline" onClick={() => update((d) => addSubcategory(d, c, h), `“${h}” restored`)}>{h}</button></span>
                  ))} — tap to bring back
                </p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Business
// ---------------------------------------------------------------------------
function BusinessCategories({ onEdit }: { onEdit: (e: Editing) => void }) {
  const { data, update } = useStore();
  const b = data.business!;
  const removed = (b.removedCategories ?? []).filter(isBuiltInBizCategory);
  return (
    <>
      {(['expense', 'income'] as const).map((kind) => {
        const cats = bizCategoriesFor(b, kind);
        const all = [...bizCategoriesFor(b, 'income'), ...bizCategoriesFor(b, 'expense')];
        return (
          <section key={kind} className="card space-y-3">
            <h2 className="h-section">{kind === 'expense' ? '💸 Operating cost categories' : '💰 Income categories'}</h2>
            <NewCategory existing={all} onAdd={(name) => update((d) => addBizCategory(d, kind, name), `Category “${name}” created`)} label={kind === 'expense' ? 'New cost category' : 'New income category'} />
            <ul className="space-y-2">
              {cats.map((c) => {
                const subs = bizSubcategoriesFor(b, c);
                return (
                  <li key={c} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{c}</span>
                      {subs.length > 0 && <Badge>{subs.length}</Badge>}
                      <button className="btn-ghost ml-auto p-1.5" onClick={() => onEdit({ scope: 'biz', type: 'category', kind, category: c })} aria-label={`Edit category ${c}`}><Icon name="edit" className="h-4 w-4" /></button>
                    </div>
                    {subs.length > 0 && <div className="mt-2"><Chips items={subs} chipClass="bg-slate-50 border-slate-200 dark:bg-slate-800 dark:border-slate-700" onPick={(s) => onEdit({ scope: 'biz', type: 'sub', category: c, name: s })} category={c} /></div>}
                    <AddInline placeholder="New subcategory…" ariaLabel={`New subcategory in ${c}`} buttonLabel={`Add subcategory to ${c}`} buttonClass="btn-secondary" existing={subs} onAdd={(name) => update((d) => addBizSubcategory(d, c, name), `“${name}” added to ${c}`)} />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {removed.length > 0 && (
        <p className="text-xs muted">
          Removed: {removed.map((h, i) => (
            <span key={h}>{i > 0 && ', '}<button className="underline" onClick={() => update((d) => addBizCategory(d, (b.customCategories?.income ?? []).includes(h) || ['Services', 'Sales', 'Other income'].includes(h) ? 'income' : 'expense', h), `“${h}” restored`)}>{h}</button></span>
          ))} — tap to bring back
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------
function Chips({ items, chipClass, onPick, category }: { items: string[]; chipClass: string; onPick: (s: string) => void; category: string }) {
  if (!items.length) return <p className="text-sm muted">No subcategories yet.</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((s) => (
        <li key={s}>
          <button className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${chipClass} hover:opacity-80`} onClick={() => onPick(s)} aria-label={`Edit ${s} in ${category}`}>
            {s}<Icon name="edit" className="h-3 w-3 opacity-50" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function AddInline({ placeholder, ariaLabel, buttonLabel, buttonClass, existing, onAdd }: { placeholder: string; ariaLabel: string; buttonLabel: string; buttonClass: string; existing: string[]; onAdd: (name: string) => void }) {
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const problem = validName(name, existing);
    if (problem) return setErr(problem);
    onAdd(name.trim());
    setName('');
    setErr('');
  }
  return (
    <form onSubmit={submit} className="mt-3" noValidate>
      <div className="flex gap-2">
        <input className="input py-1.5 text-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} aria-label={ariaLabel} />
        <button className={`btn shrink-0 px-3 py-1.5 text-xs ${buttonClass}`} aria-label={buttonLabel}><Icon name="plus" className="h-3.5 w-3.5" />Add</button>
      </div>
      {err && <p className="mt-1 text-xs text-red-600" role="alert">{err}</p>}
    </form>
  );
}

const EMOJIS = ['🏷️', '👶', '🐶', '⛪', '💍', '🎮', '🏋️', '🎓', '✈️', '🎁', '🍷', '🧾', '🩺', '🌱', '🛠️', '🧹'];

function NewCategory({ existing, onAdd, label, withEmoji }: { existing: string[]; onAdd: (name: string, emoji?: string) => void; label: string; withEmoji?: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🏷️');
  const [err, setErr] = useState('');
  if (!open) return <button className="btn-primary text-sm" onClick={() => setOpen(true)}><Icon name="plus" className="h-4 w-4" />{label}</button>;
  return (
    <form
      className="card space-y-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const problem = validName(name, existing);
        if (problem) return setErr(problem);
        onAdd(name.trim(), withEmoji ? emoji : undefined);
        setName('');
        setErr('');
        setOpen(false);
      }}
    >
      <Field label={label} error={err}><input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kids, Pets, Church, Wedding, Cleaning jobs" aria-label="Category name" /></Field>
      {withEmoji && (
        <div>
          <span className="label">Icon</span>
          <div className="flex flex-wrap gap-1.5">
            {EMOJIS.map((x) => (
              <button type="button" key={x} onClick={() => setEmoji(x)} className={`grid h-9 w-9 place-items-center rounded-xl text-lg ${emoji === x ? 'bg-brand-600/15 ring-2 ring-brand-500' : 'bg-slate-100 dark:bg-slate-800'}`} aria-label={`Icon ${x}`}>{x}</button>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <button className="btn-primary flex-1">Create category</button>
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

function EditDialog({ editing, onDone }: { editing: Editing; onDone: () => void }) {
  const { data, update } = useStore();
  const isSub = editing.type === 'sub';
  const current = isSub ? editing.name : editing.category;
  const [value, setValue] = useState(current);
  const [err, setErr] = useState('');

  let siblings: string[] = [];
  let used = 0;
  let builtIn = false;
  if (editing.scope === 'home') {
    if (editing.type === 'sub') {
      siblings = subcategoriesFor(editing.category, data.settings);
      used = subcategoryUsage(data, editing.category, editing.name);
      builtIn = isBuiltInSubcategory(editing.category, editing.name);
    } else {
      siblings = categoriesFor(data.settings);
      used = categoryUsage(data, editing.category);
    }
  } else {
    const b = data.business!;
    if (editing.type === 'sub') {
      siblings = bizSubcategoriesFor(b, editing.category);
      used = b.transactions.filter((t) => t.category === editing.category && t.subcategory === editing.name).length;
    } else {
      siblings = [...bizCategoriesFor(b, 'income'), ...bizCategoriesFor(b, 'expense')];
      used = b.transactions.filter((t) => t.category === editing.category).length;
      builtIn = isBuiltInBizCategory(editing.category);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    const problem = validName(value, siblings.filter((x) => x !== current));
    if (problem) return setErr(problem);
    const n = value.trim();
    if (n !== current) {
      update((d) => {
        if (editing.scope === 'home') return editing.type === 'sub' ? renameSubcategory(d, editing.category, editing.name, n) : renameCategory(d, editing.category, n);
        return editing.type === 'sub' ? renameBizSubcategory(d, editing.category, editing.name, n) : renameBizCategory(d, editing.kind, editing.category, n);
      }, `Renamed to “${n}”`);
    }
    onDone();
  }

  function removeIt() {
    update((d) => {
      if (editing.scope === 'home') return editing.type === 'sub' ? removeSubcategory(d, editing.category, editing.name) : removeCategory(d, editing.category);
      return editing.type === 'sub' ? removeBizSubcategory(d, editing.category, editing.name) : removeBizCategory(d, editing.category);
    }, `“${current}” removed`);
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-3" noValidate>
      <div className="flex flex-wrap gap-1.5 text-xs">
        <Badge>{editing.scope === 'home' ? 'Household' : 'Business'}</Badge>
        <Badge>{isSub ? `Subcategory of ${editing.category}` : 'Category'}</Badge>
        {builtIn && <Badge>built-in</Badge>}
        <Badge>{used} item{used === 1 ? '' : 's'}</Badge>
      </div>
      <Field label="Name" error={err}><input autoFocus className="input" value={value} onChange={(e) => setValue(e.target.value)} aria-label={isSub ? 'Subcategory name' : 'Category name'} /></Field>
      <p className="text-xs muted">Renaming also updates past entries{editing.scope === 'home' ? ', recurring items and budgets' : ''}.</p>
      <div className="flex gap-2">
        <button className="btn-primary flex-1">Save</button>
        <ConfirmButton label="Remove" confirmLabel="Tap again to remove" onConfirm={removeIt} />
      </div>
      <p className="text-xs muted">Removing hides it from the lists{used ? ` — the ${used} existing item${used === 1 ? '' : 's'} keep their label` : ''}.</p>
    </form>
  );
}
