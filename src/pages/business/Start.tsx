import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../store/StoreContext';
import { enableBusiness } from '../../store/actions';
import { Field, PageHeader } from '../../components/ui';

/** Shown when the business module isn't switched on yet. */
export function BusinessStart() {
  const { update, setSpace, data } = useStore();
  const [name, setName] = useState('');
  const nav = useNavigate();
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader title="Business" subtitle="Track your business income and operating costs — kept separate from the household." />
      <div className="card space-y-3">
        <ul className="list-disc space-y-1 pl-5 text-sm muted">
          <li>Income from clients and operating costs, with profit per month and financial year.</li>
          <li>GST collected and paid, and a BAS summary per quarter (if you're registered).</li>
          <li>A suggested amount to set aside for tax.</li>
          <li>Owner drawings can also show up as household income — never counted twice.</li>
        </ul>
        <Field label="Business name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Purify Cleaning" aria-label="Business name" /></Field>
        <button
          className="btn-primary w-full"
          onClick={() => {
            update((d) => ({ ...enableBusiness(d, name.trim()), settings: { ...d.settings, appMode: d.settings.appMode === 'business' ? 'business' : 'both' } }), 'Business module turned on');
            setSpace('business');
            nav('/business/settings');
          }}
        >
          Turn on the business module
        </button>
        {data.settings.appMode !== 'business' && <p className="text-xs muted">Your household data stays exactly as it is. Switch between 🏠 Home and 🏢 Business at the top.</p>}
      </div>
    </div>
  );
}
