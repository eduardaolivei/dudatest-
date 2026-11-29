import { describe, expect, it } from 'vitest';
import { emptyData } from './storage';
import { addSubcategory, newTx, removeSubcategory, renameSubcategory, subcategoryUsage } from './actions';
import { subcategoriesFor } from '../domain/categories';
import { mergeData } from './merge';

describe('subcategories', () => {
  it('adds a new one to a category', () => {
    const d = addSubcategory(emptyData(), 'Groceries', 'Uber Eats');
    expect(subcategoriesFor('Groceries', d.settings)).toContain('Uber Eats');
    expect(subcategoriesFor('Housing', d.settings)).not.toContain('Uber Eats');
  });
  it('removes built-in and custom ones, and can bring them back', () => {
    let d = addSubcategory(emptyData(), 'Personal', 'Gym');
    d = removeSubcategory(d, 'Personal', 'Gym');
    d = removeSubcategory(d, 'Personal', 'Beauty');
    expect(subcategoriesFor('Personal', d.settings)).not.toContain('Gym');
    expect(subcategoriesFor('Personal', d.settings)).not.toContain('Beauty');
    d = addSubcategory(d, 'Personal', 'Beauty');
    expect(subcategoriesFor('Personal', d.settings)).toContain('Beauty');
  });
  it('renames everywhere: transactions, recurring and budget', () => {
    let d = addSubcategory(emptyData(), 'Groceries', 'Ubereats');
    d.transactions.push(newTx({ kind: 'expense', amount: 2000, description: 'dinner', date: '2026-11-28', category: 'Groceries', subcategory: 'Ubereats', person: 'joint' }));
    d.recurring.push({ id: 'r', kind: 'expense', description: 'x', amount: 1, frequency: 'monthly', startDate: '2026-11-01', category: 'Groceries', subcategory: 'Ubereats', person: 'joint' });
    d.settings.budgets['Groceries › Ubereats'] = 5000;
    expect(subcategoryUsage(d, 'Groceries', 'Ubereats')).toBe(2);
    d = renameSubcategory(d, 'Groceries', 'Ubereats', 'Uber Eats');
    expect(d.transactions[0].subcategory).toBe('Uber Eats');
    expect(d.recurring[0].subcategory).toBe('Uber Eats');
    expect(d.settings.budgets['Groceries › Uber Eats']).toBe(5000);
    expect(d.settings.budgets['Groceries › Ubereats']).toBeUndefined();
    expect(subcategoriesFor('Groceries', d.settings)).toContain('Uber Eats');
    expect(subcategoriesFor('Groceries', d.settings)).not.toContain('Ubereats');
  });
  it('removing keeps past transactions labelled', () => {
    let d = emptyData();
    d.transactions.push(newTx({ kind: 'expense', amount: 500, description: 'c', date: '2026-11-28', category: 'Groceries', subcategory: 'Coffee', person: 'me' }));
    d = removeSubcategory(d, 'Groceries', 'Coffee');
    expect(d.transactions[0].subcategory).toBe('Coffee');
  });
  it('a removal on one phone is not undone by syncing with the other', () => {
    const base = addSubcategory(emptyData(), 'Groceries', 'Snacks');
    const mine = removeSubcategory(base, 'Groceries', 'Snacks');
    const merged = mergeData(base, mine);
    expect(subcategoriesFor('Groceries', merged.settings)).not.toContain('Snacks');
  });
});

describe('wishlist categories', () => {
  it('offers built-in wish categories plus ours and ones already used', async () => {
    const { wishlistCategoriesFor } = await import('../domain/categories');
    const cats = wishlistCategoriesFor({ wishlistCategories: ['Brazil trip'] }, [{ category: 'Household expenses' }]);
    expect(cats).toEqual(expect.arrayContaining(['Travel', 'Tech', 'Just want', 'Brazil trip', 'Household expenses']));
  });
  it('custom wish categories survive syncing', () => {
    const a = emptyData(); a.settings.wishlistCategories = ['Wedding'];
    const b = emptyData(); b.settings.wishlistCategories = ['Brazil trip'];
    expect(mergeData(a, b).settings.wishlistCategories?.sort()).toEqual(['Brazil trip', 'Wedding']);
  });
});

describe('closing and deleting credit cards', () => {
  const card = { id: 'v', name: 'Visa', bank: 'B', owner: 'joint' as const, limit: 100000, openingBalance: 0, closingDay: 20, dueDay: 15, minPaymentPercent: 2, minPaymentFloor: 2500, annualFee: 0, interestRate: 20 };
  it('close keeps history; delete removes card, its transactions and unlinks subscriptions', async () => {
    const { setCardClosed, deleteCardWithHistory } = await import('./actions');
    const { spendingTotal } = await import('../domain/finance');
    let d = emptyData();
    d.cards = [card];
    d.transactions.push(newTx({ kind: 'card_purchase', amount: 5000, description: 'x', date: '2026-11-10', category: 'Groceries', person: 'joint', cardId: 'v' }));
    d.recurring.push({ id: 'r', kind: 'expense', description: 'Netflix', amount: 1899, frequency: 'monthly', startDate: '2026-11-01', category: 'Financial', person: 'joint', cardId: 'v' });
    const r = { start: '2026-11-01', end: '2026-11-30' };
    d = setCardClosed(d, 'v', true);
    expect(d.cards[0].closed).toBe(true);
    expect(spendingTotal(d, r)).toBe(5000); // history kept
    d = deleteCardWithHistory(d, 'v');
    expect(d.cards).toHaveLength(0);
    expect(d.transactions).toHaveLength(0);
    expect(spendingTotal(d, r)).toBe(0);
    expect(d.recurring[0].cardId).toBeUndefined();
    expect(d.deletedIds).toEqual(expect.arrayContaining(['v']));
  });
});

describe('our own categories', () => {
  it('household: create, use, rename (moves everything), remove', async () => {
    const { addCategory, renameCategory, removeCategory, addSubcategory } = await import('./actions');
    const { categoriesFor, themeFor } = await import('../domain/categories');
    const { spendingByCategory } = await import('../domain/finance');
    let d = addCategory(emptyData(), 'Kids', '👶');
    expect(categoriesFor(d.settings)).toContain('Kids');
    expect(themeFor('Kids', d.settings).emoji).toBe('👶');
    d = addSubcategory(d, 'Kids', 'School');
    d.transactions.push(newTx({ kind: 'expense', amount: 3000, description: 'uniform', date: '2026-11-20', category: 'Kids', subcategory: 'School', person: 'joint' }));
    d.settings.budgets['Kids'] = 20000;
    d.settings.budgets['Kids › School'] = 10000;
    d = renameCategory(d, 'Kids', 'Children');
    expect(categoriesFor(d.settings)).toContain('Children');
    expect(categoriesFor(d.settings)).not.toContain('Kids');
    expect(d.transactions[0].category).toBe('Children');
    expect(d.settings.budgets).toEqual({ Children: 20000, 'Children › School': 10000 });
    expect(subcategoriesFor('Children', d.settings)).toContain('School');
    expect(spendingByCategory(d, { start: '2026-11-01', end: '2026-11-30' })).toEqual({ Children: 3000 });
    d = removeCategory(d, 'Children');
    expect(categoriesFor(d.settings)).not.toContain('Children');
    expect(d.transactions[0].category).toBe('Children'); // history kept
    expect(d.settings.budgets).toEqual({});
  });
  it('custom categories and removals survive syncing', async () => {
    const { addCategory, removeCategory } = await import('./actions');
    const { categoriesFor } = await import('../domain/categories');
    const base = addCategory(emptyData(), 'Pets');
    const mine = addCategory(base, 'Church');
    const theirs = removeCategory(base, 'Pets');
    const m = mergeData(mine, theirs);
    expect(categoriesFor(m.settings)).toContain('Church');
    expect(categoriesFor(m.settings)).not.toContain('Pets');
  });
  it('business: own categories and subcategories, rename moves entries', async () => {
    const { enableBusiness, addBizCategory, addBizSubcategory, renameBizCategory, renameBizSubcategory, removeBizCategory, saveBizTx } = await import('./actions');
    const { bizCategoriesFor, bizSubcategoriesFor, costsByCategory } = await import('../domain/business');
    let d = enableBusiness(emptyData(), 'Purify');
    d = addBizCategory(d, 'expense', 'Uniforms');
    d = addBizSubcategory(d, 'Uniforms', 'Shirts');
    d = saveBizTx(d, { id: 'u1', kind: 'expense', amount: 4400, gst: 0, description: 'polo', date: '2026-11-10', category: 'Uniforms', subcategory: 'Shirts', createdAt: '' });
    expect(bizCategoriesFor(d.business!, 'expense')).toContain('Uniforms');
    d = renameBizCategory(d, 'expense', 'Uniforms', 'Workwear');
    d = renameBizSubcategory(d, 'Workwear', 'Shirts', 'Polos');
    expect(d.business!.transactions[0]).toMatchObject({ category: 'Workwear', subcategory: 'Polos' });
    expect(bizSubcategoriesFor(d.business!, 'Workwear')).toEqual(['Polos']);
    expect(costsByCategory(d.business!, { start: '2026-11-01', end: '2026-11-30' })).toEqual([{ category: 'Workwear', amount: 4400 }]);
    d = removeBizCategory(d, 'Travel'); // built-ins can be hidden too
    expect(bizCategoriesFor(d.business!, 'expense')).not.toContain('Travel');
  });
});
