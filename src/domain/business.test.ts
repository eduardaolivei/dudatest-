import { describe, expect, it } from 'vitest';
import { emptyData } from '../store/storage';
import { enableBusiness, removeBizTx, saveBizTx, updateBizProfile } from '../store/actions';
import { basQuarter, bizCash, costsByCategory, gstOf, profitAndLoss } from './business';
import { cashAvailable, incomeTotal, spendingTotal } from './finance';
import { mergeData } from '../store/merge';
import type { BizTx } from './types';

const tx = (p: Partial<BizTx> & Pick<BizTx, 'kind' | 'amount'>): BizTx => ({ id: Math.random().toString(36).slice(2), gst: 0, description: 'x', date: '2026-11-10', category: 'Services', createdAt: '', ...p });

describe('business module', () => {
  it('GST is 1/11 of a GST-inclusive price', () => {
    expect(gstOf(11000)).toBe(1000);
    expect(gstOf(5500)).toBe(500);
  });

  it('profit, GST and tax reserve (GST registered)', () => {
    let d = enableBusiness(emptyData(), 'Purify');
    d = updateBizProfile(d, { ...d.business!.profile, gstRegistered: true, taxReservePercent: 30 });
    d.business!.accounts.push({ id: 'b', name: 'Biz account', openingBalance: 100000 });
    d = saveBizTx(d, tx({ kind: 'income', amount: 110000, gst: 10000, accountId: 'b', category: 'Services' }));
    d = saveBizTx(d, tx({ kind: 'expense', amount: 22000, gst: 2000, accountId: 'b', category: 'Supplies & materials' }));
    d = saveBizTx(d, tx({ kind: 'expense', amount: 5000, gst: 0, accountId: 'b', category: 'Bank & merchant fees' }));
    d = saveBizTx(d, tx({ kind: 'drawing', amount: 30000, accountId: 'b', category: 'Owner drawing' }));
    const pl = profitAndLoss(d.business!, { start: '2026-11-01', end: '2026-11-30' });
    expect(pl.revenue).toBe(100000); // ex GST
    expect(pl.costs).toBe(25000); // 20000 + 5000 ex GST
    expect(pl.profit).toBe(75000); // drawings are NOT a cost
    expect(pl.gstCollected).toBe(10000);
    expect(pl.gstPaid).toBe(2000);
    expect(pl.gstNet).toBe(8000);
    expect(pl.drawings).toBe(30000);
    expect(pl.taxReserve).toBe(22500);
    expect(bizCash(d.business!)).toBe(100000 + 110000 - 22000 - 5000 - 30000);
    expect(costsByCategory(d.business!, { start: '2026-11-01', end: '2026-11-30' })[0]).toEqual({ category: 'Supplies & materials', amount: 20000 });
  });

  it('business never leaks into household numbers', () => {
    let d = enableBusiness(emptyData(), 'Purify');
    d.accounts.push({ id: 'h', name: 'Home', type: 'bank', owner: 'joint', openingBalance: 50000 });
    d.business!.accounts.push({ id: 'b', name: 'Biz', openingBalance: 0 });
    d = saveBizTx(d, tx({ kind: 'income', amount: 200000, accountId: 'b' }));
    d = saveBizTx(d, tx({ kind: 'expense', amount: 40000, accountId: 'b', category: 'Vehicle & fuel' }));
    const r = { start: '2026-11-01', end: '2026-11-30' };
    expect(cashAvailable(d)).toBe(50000);
    expect(incomeTotal(d, r)).toBe(0);
    expect(spendingTotal(d, r)).toBe(0);
  });

  it('owner drawing mirrored as household income, once', () => {
    let d = enableBusiness(emptyData(), 'Purify');
    d.accounts.push({ id: 'h', name: 'Home', type: 'bank', owner: 'joint', openingBalance: 0 });
    d.business!.accounts.push({ id: 'b', name: 'Biz', openingBalance: 100000 });
    const draw = tx({ kind: 'drawing', amount: 60000, accountId: 'b', description: 'weekly pay' });
    d = saveBizTx(d, draw, { householdAccountId: 'h', person: 'joint' });
    const r = { start: '2026-11-01', end: '2026-11-30' };
    expect(incomeTotal(d, r)).toBe(60000);
    expect(cashAvailable(d)).toBe(60000);
    expect(profitAndLoss(d.business!, r).costs).toBe(0);
    // editing the drawing updates the same household income (no duplicate)
    d = saveBizTx(d, { ...d.business!.transactions[0], amount: 70000 }, { householdAccountId: 'h', person: 'joint' });
    expect(d.transactions).toHaveLength(1);
    expect(incomeTotal(d, r)).toBe(70000);
    // deleting the drawing removes the mirrored income too
    d = removeBizTx(d, d.business!.transactions[0].id);
    expect(d.transactions).toHaveLength(0);
  });

  it('BAS quarters and due dates (Australia)', () => {
    expect(basQuarter('2026-11-29')).toMatchObject({ q: 2, start: '2026-10-01', end: '2026-12-31', due: '2027-02-28' });
    expect(basQuarter('2026-08-15')).toMatchObject({ q: 1, start: '2026-07-01', end: '2026-09-30', due: '2026-10-28' });
    expect(basQuarter('2027-02-01')).toMatchObject({ q: 3, start: '2027-01-01', end: '2027-03-31', due: '2027-04-28' });
    expect(basQuarter('2027-05-20')).toMatchObject({ q: 4, start: '2027-04-01', end: '2027-06-30', due: '2027-07-28' });
  });

  it('syncs business records between devices', () => {
    const a = enableBusiness(emptyData(), 'Purify');
    const b = saveBizTx(a, tx({ id: 'inv1', kind: 'income', amount: 1000 }));
    const c = saveBizTx(a, tx({ id: 'cost1', kind: 'expense', amount: 500, category: 'Travel' }));
    const m = mergeData(b, c);
    expect(m.business!.transactions.map((t) => t.id).sort()).toEqual(['cost1', 'inv1']);
    const deleted = removeBizTx(m, 'cost1');
    expect(mergeData(m, deleted).business!.transactions.map((t) => t.id)).toEqual(['inv1']);
  });
});
