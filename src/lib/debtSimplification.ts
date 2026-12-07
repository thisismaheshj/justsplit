import type { BalanceMap, DebtTransfer } from '@/types';

/**
 * 8.2 — Greedy debt simplification.
 * Walks debtors and creditors in order, largest first, pairing each debtor's
 * remaining debt against each creditor's remaining credit. Every step settles
 * at least one person, so it emits at most n-1 transfers for n people with a
 * nonzero balance.
 *
 * rankBy fixes that order. Ranked by the balances themselves, recording a
 * payment re-sorted everyone and redrew every pairing: when Amit paid the
 * ₹1,811.82 suggested to him, the ₹15.54 Akash had been told to pay the same
 * person jumped to Amit, and four other lines changed with it. Ranked by
 * something a payment does not move (the selectors pass expense-only
 * balances), paying a suggested transfer removes exactly that line and leaves
 * the rest as they were: walking both lists in a fixed order, a transfer is
 * the overlap of a debtor's and a creditor's stretch of one shared number
 * line, and paying it cuts the same stretch out of both.
 */
export function simplifyDebts(balances: BalanceMap, rankBy: BalanceMap = balances): DebtTransfer[] {
  const rank = (id: string) => rankBy[id] ?? balances[id] ?? 0;

  const creditors = Object.entries(balances)
    .filter(([, value]) => value > 0)
    .map(([id, value]) => ({ id, remaining: value }))
    .sort((a, b) => rank(b.id) - rank(a.id) || a.id.localeCompare(b.id));

  const debtors = Object.entries(balances)
    .filter(([, value]) => value < 0)
    .map(([id, value]) => ({ id, remaining: value }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));

  const result: DebtTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amount = Math.min(-debtor.remaining, creditor.remaining);

    if (amount > 0) {
      result.push({ from: debtor.id, to: creditor.id, amount });
      debtor.remaining += amount;
      creditor.remaining -= amount;
    }

    if (debtor.remaining === 0) i += 1;
    if (creditor.remaining === 0) j += 1;
  }

  return result;
}

/** Find the suggested transfer between a specific pair, if one exists. */
export function findSuggestedTransfer(
  transfers: DebtTransfer[],
  from: string,
  to: string,
): DebtTransfer | undefined {
  return transfers.find((t) => t.from === from && t.to === to);
}

/** How much this person still needs to pay out, per the simplified plan. */
export function transfersFrom(transfers: DebtTransfer[], personId: string): DebtTransfer[] {
  return transfers.filter((t) => t.from === personId);
}

/** How much this person is still due to receive, per the simplified plan. */
export function transfersTo(transfers: DebtTransfer[], personId: string): DebtTransfer[] {
  return transfers.filter((t) => t.to === personId);
}

/** Apply transfers to balances — used in tests to prove everything zeroes out. */
export function applyTransfers(balances: BalanceMap, transfers: DebtTransfer[]): BalanceMap {
  const next: BalanceMap = { ...balances };
  for (const t of transfers) {
    next[t.from] = (next[t.from] ?? 0) + t.amount;
    next[t.to] = (next[t.to] ?? 0) - t.amount;
  }
  return next;
}
