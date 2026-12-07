import { describe, expect, it } from 'vitest';
import { applyTransfers, simplifyDebts } from '@/lib/debtSimplification';
import { computeBalances, splitEqual } from '@/lib/calculations';
import type { BalanceMap, Expense } from '@/types';

const netOf = (balances: BalanceMap) =>
  Object.values(balances).reduce((total, v) => total + v, 0);

const nonZeroCount = (balances: BalanceMap) =>
  Object.values(balances).filter((v) => v !== 0).length;

describe('simplifyDebts', () => {
  it('returns nothing when everyone is settled', () => {
    expect(simplifyDebts({ a: 0, b: 0, c: 0 })).toEqual([]);
  });

  it('handles a single person group', () => {
    expect(simplifyDebts({ a: 0 })).toEqual([]);
  });

  it('handles one debtor paying one creditor', () => {
    expect(simplifyDebts({ a: 500, b: -500 })).toEqual([{ from: 'b', to: 'a', amount: 500 }]);
  });

  it('splits one debtor across several creditors', () => {
    const transfers = simplifyDebts({ a: 300, b: 200, c: -500 });
    expect(transfers).toEqual([
      { from: 'c', to: 'a', amount: 300 },
      { from: 'c', to: 'b', amount: 200 },
    ]);
  });

  it('collects several debtors into one creditor', () => {
    const transfers = simplifyDebts({ a: 500, b: -200, c: -300 });
    expect(transfers.every((t) => t.to === 'a')).toBe(true);
    expect(transfers.reduce((sum, t) => sum + t.amount, 0)).toBe(500);
  });

  it('zeroes every balance once the transfers are applied', () => {
    const balances = { a: 1250, b: -400, c: -850 };
    const after = applyTransfers(balances, simplifyDebts(balances));
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });

  it('never emits more than n-1 transfers, and always clears the ledger', () => {
    for (let run = 0; run < 300; run += 1) {
      const size = 2 + Math.floor(Math.random() * 7);
      const balances: BalanceMap = {};
      let running = 0;
      for (let i = 0; i < size - 1; i += 1) {
        const value = Math.floor(Math.random() * 20_001) - 10_000;
        balances[`p${i}`] = value;
        running += value;
      }
      // The last balance absorbs the rest so the ledger nets to zero.
      balances[`p${size - 1}`] = -running;

      expect(netOf(balances)).toBe(0);

      const transfers = simplifyDebts(balances);
      const n = nonZeroCount(balances);
      expect(transfers.length).toBeLessThanOrEqual(Math.max(0, n - 1));

      const after = applyTransfers(balances, transfers);
      expect(netOf(after)).toBe(0);
      expect(Object.values(after).every((v) => v === 0)).toBe(true);
    }
  });

  it('produces amounts that are always strictly positive', () => {
    const transfers = simplifyDebts({ a: 100, b: 0, c: -100 });
    expect(transfers.every((t) => t.amount > 0)).toBe(true);
    expect(transfers.some((t) => t.from === 'b' || t.to === 'b')).toBe(false);
  });

  it('works end to end from a real ledger', () => {
    const people = ['mahesh', 'rahul', 'amit', 'priya'];
    const mkExpense = (id: string, amount: number, paidBy: string, who: string[]): Expense => ({
      id,
      type: 'expense',
      description: id,
      amount,
      paidBy,
      participants: splitEqual(amount, who),
      splitMethod: 'equal',
      category: 'other',
      date: '2026-02-01',
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });

    const expenses = [
      mkExpense('e1', 240_000, 'mahesh', people),
      mkExpense('e2', 34_500, 'amit', people),
      mkExpense('e3', 100_000, 'priya', ['mahesh', 'priya']),
    ];

    const balances = computeBalances(expenses, [], people);
    expect(netOf(balances)).toBe(0);

    const transfers = simplifyDebts(balances);
    expect(transfers.length).toBeLessThanOrEqual(people.length - 1);

    const after = applyTransfers(balances, transfers);
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
  });
});

/**
 * A real group's numbers (paise), names replaced. d2 paid c3 the ₹1,811.82
 * suggested to them; with suggestions ranked by the live balances, d3's
 * separate ₹15.54 to c3 moved to d2 and four other lines were redrawn.
 */
describe('recording a suggested payment', () => {
  const expensesOnly: BalanceMap = { c1: 1167824, c2: 60408, c3: 5146, d1: -302463, d2: -222187, d3: -66962, k: -641766 };
  // Earlier settlements: k paid c1 6,417.66; c3 paid c1 1,825.90; d3 paid c3 50.
  const beforePayment: BalanceMap = { c1: 343468, c2: 60408, c3: 182736, d1: -302463, d2: -222187, d3: -61962, k: 0 };
  const afterPayment: BalanceMap = { ...beforePayment, c3: 1554, d2: -41005 };

  it('shows the old suggestions minus the paid line, not a reshuffle', () => {
    // What the group saw before the payment (old ranking by live balances).
    const shownBefore = simplifyDebts(beforePayment);
    const paid = { from: 'd2', to: 'c3', amount: 181182 };
    expect(shownBefore).toContainEqual(paid);
    expect(shownBefore).toContainEqual({ from: 'd3', to: 'c3', amount: 1554 });

    // The reshuffle that was reported: d3's ₹15.54 to c3 had moved to d2.
    expect(simplifyDebts(afterPayment)).toContainEqual({ from: 'd2', to: 'c3', amount: 1554 });

    // Ranked by expenses only: exactly the earlier list without the paid line.
    const after = simplifyDebts(afterPayment, expensesOnly);
    const sortKey = (t: { from: string; to: string }) => `${t.from}>${t.to}`;
    const sorted = (list: typeof after) => [...list].sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    expect(sorted(after)).toEqual(sorted(shownBefore.filter((t) => !(t.from === paid.from && t.to === paid.to))));
  });

  it('stays stable for any suggested payment, full or partial, in random groups', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 300; round += 1) {
      const ids = Array.from({ length: 3 + Math.floor(random() * 6) }, (_, i) => `p${i}`);
      const ranks: BalanceMap = {};
      const live: BalanceMap = {};
      ids.forEach((id) => {
        ranks[id] = Math.round((random() - 0.5) * 100000);
        live[id] = Math.round((random() - 0.5) * 100000);
      });
      // Balances always net to zero.
      live[ids[0]] -= Object.values(live).reduce((a, b) => a + b, 0);

      const plan = simplifyDebts(live, ranks);
      if (plan.length === 0) continue;
      const pick = plan[Math.floor(random() * plan.length)];
      const pay = random() < 0.5 ? pick.amount : Math.max(1, Math.floor(pick.amount * random()));
      const next = { ...live, [pick.from]: live[pick.from] + pay, [pick.to]: live[pick.to] - pay };

      const expected = plan
        .map((t) => (t === pick ? { ...t, amount: t.amount - pay } : t))
        .filter((t) => t.amount > 0);
      expect(simplifyDebts(next, ranks)).toEqual(expected);
    }
  });

  it('matches the old suggestions when there are no settlements to rank around', () => {
    const balances: BalanceMap = { a: 700, b: 300, c: -600, d: -400 };
    expect(simplifyDebts(balances, balances)).toEqual(simplifyDebts(balances));
  });
});
