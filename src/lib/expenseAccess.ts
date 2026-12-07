import type { Expense, Person, Settlement } from '@/types';

/**
 * Mirrors migrations 0019 (expenses) and 0023 (settlements), which are what
 * actually enforce these: the app uses them to show the right buttons and
 * explain why one is missing, the database refuses anything that gets past it.
 * Both kinds of entry follow the same rules, so expenseAccess serves both.
 */
export const MAX_EXPENSE_EDITS = 2;

export interface ExpenseAccess {
  /** You added this expense. */
  isCreator: boolean;
  canEdit: boolean;
  canDelete: boolean;
  editsLeft: number;
}

export function expenseAccess(expense: Pick<Expense, 'createdBy' | 'editCount'>, userId: string | undefined): ExpenseAccess {
  const isCreator = Boolean(userId) && expense.createdBy === userId;
  const editsLeft = Math.max(0, MAX_EXPENSE_EDITS - (expense.editCount ?? 0));
  return { isCreator, canEdit: isCreator && editsLeft > 0, canDelete: isCreator, editsLeft };
}

/** True when saving `next` over `prev` would change nothing a person could see. */
export function isSameExpense(prev: Expense, next: Expense): boolean {
  const split = (e: Expense) =>
    JSON.stringify(e.participants.map((p) => [p.personId, p.amountOwed, p.inputValue ?? null]));
  return (
    prev.description === next.description &&
    prev.amount === next.amount &&
    prev.paidBy === next.paidBy &&
    prev.splitMethod === next.splitMethod &&
    prev.category === next.category &&
    prev.date === next.date &&
    (prev.note ?? '') === (next.note ?? '') &&
    split(prev) === split(next)
  );
}

/** True when saving `next` over `prev` would change nothing a person could see. */
export function isSameSettlement(prev: Settlement, next: Settlement): boolean {
  return (
    prev.from === next.from &&
    prev.to === next.to &&
    prev.amount === next.amount &&
    prev.date === next.date &&
    (prev.note ?? '') === (next.note ?? '')
  );
}

/**
 * A payment can only be recorded by one of the two people in it (migration
 * 0024): you can't put "Akash paid Deepak" on the books for them. The one
 * exception is a payment between two members with no account, which nobody
 * could otherwise record.
 */
export function canRecordPayment(people: Person[], userId: string | undefined, from: string, to: string): boolean {
  const payer = people.find((p) => p.id === from);
  const payee = people.find((p) => p.id === to);
  if (!payer || !payee) return false;
  if (userId && (payer.userId === userId || payee.userId === userId)) return true;
  return !payer.userId && !payee.userId;
}
