import type { AppData } from '../domain/types';

const COLLECTIONS = ['accounts', 'cards', 'transactions', 'recurring', 'goals', 'purchases'] as const;

/**
 * Combine two versions of the household data when both people changed it at
 * the same time. Records are matched by id:
 *  - anything deleted on either side stays deleted (tombstones),
 *  - records that exist on only one side are kept,
 *  - when the same record was edited on both sides, `preferred` wins.
 * Settings come from `preferred`, with budgets and custom subcategories combined.
 */
export function mergeData(preferred: AppData, other: AppData): AppData {
  const deleted = new Set([...(other.deletedIds ?? []), ...(preferred.deletedIds ?? [])]);
  const out: AppData = { ...preferred, deletedIds: [...deleted] };
  for (const col of COLLECTIONS) {
    const byId = new Map<string, unknown>();
    for (const item of other[col]) if (!deleted.has(item.id)) byId.set(item.id, item);
    for (const item of preferred[col]) if (!deleted.has(item.id)) byId.set(item.id, item);
    (out as unknown as Record<string, unknown[]>)[col] = [...byId.values()];
  }
  // Business module: merge its records the same way (by id, deletions win).
  if (preferred.business || other.business) {
    const pb = preferred.business, ob = other.business;
    const pick = <T extends { id: string }>(a: T[] = [], b: T[] = []) => {
      const m = new Map<string, T>();
      for (const x of b) if (!deleted.has(x.id)) m.set(x.id, x);
      for (const x of a) if (!deleted.has(x.id)) m.set(x.id, x);
      return [...m.values()];
    };
    const u = (a: string[] = [], b: string[] = []) => [...new Set([...b, ...a])];
    const subs: Record<string, string[]> = { ...(ob?.subcategories ?? {}) };
    for (const [k, v] of Object.entries(pb?.subcategories ?? {})) subs[k] = u(v, subs[k]);
    out.business = {
      profile: (pb ?? ob)!.profile,
      accounts: pick(pb?.accounts, ob?.accounts),
      transactions: pick(pb?.transactions, ob?.transactions),
      customCategories: { income: u(pb?.customCategories?.income, ob?.customCategories?.income), expense: u(pb?.customCategories?.expense, ob?.customCategories?.expense) },
      subcategories: subs,
      removedCategories: u(pb?.removedCategories, ob?.removedCategories),
      jobs: pick(pb?.jobs, ob?.jobs),
      forecast: pb?.forecast ?? ob?.forecast,
    };
  }
  const custom: Record<string, string[]> = { ...(other.settings.customSubcategories ?? {}) };
  for (const [k, v] of Object.entries(preferred.settings.customSubcategories ?? {})) custom[k] = [...new Set([...(custom[k] ?? []), ...v])];
  const hidden: Record<string, string[]> = { ...(other.settings.hiddenSubcategories ?? {}) };
  for (const [k, v] of Object.entries(preferred.settings.hiddenSubcategories ?? {})) hidden[k] = [...new Set([...(hidden[k] ?? []), ...v])];
  out.settings = {
    ...preferred.settings,
    budgets: { ...other.settings.budgets, ...preferred.settings.budgets },
    customSubcategories: custom,
    hiddenSubcategories: hidden,
    wishlistCategories: [...new Set([...(other.settings.wishlistCategories ?? []), ...(preferred.settings.wishlistCategories ?? [])])],
    customCategories: [...new Map([...(other.settings.customCategories ?? []), ...(preferred.settings.customCategories ?? [])].map((c) => [c.name, c])).values()],
    removedCategories: [...new Set([...(other.settings.removedCategories ?? []), ...(preferred.settings.removedCategories ?? [])])],
  };
  return out;
}
