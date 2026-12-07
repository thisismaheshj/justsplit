import { create } from 'zustand';
import { toast } from 'sonner';
import type {
  AppState,
  Category,
  Expense,
  ExpenseInput,
  Person,
  RecurringExpense,
  RecurringInput,
  SettlementInput,
} from '@/types';
import * as api from '@/lib/groupsApi';
import type { GroupSummary } from '@/lib/groupsApi';
import { computeSplit } from '@/lib/calculations';
import { generateDueRecurringExpenses, anchorDayOf, nextOccurrence } from '@/lib/recurring';
import { DEFAULT_CATEGORIES, categoryIdFromLabel, isDefaultCategory } from '@/lib/categories';
import { colorFromString } from '@/lib/avatar';
import { generateId, recurringOccurrenceId } from '@/lib/id';
import { todayString } from '@/lib/date';
import { errorMessage } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { canRecordPayment, expenseAccess, isSameExpense, isSameSettlement } from '@/lib/expenseAccess';

/** Remembers which group you were last looking at. The ledger itself is not
 *  cached here -- Postgres is the source of truth. */
export const ACTIVE_GROUP_KEY = 'justsplit-active-group';

const emptyState: AppState = {
  group: null,
  people: [],
  expenses: [],
  settlements: [],
  recurringExpenses: [],
  categories: DEFAULT_CATEGORIES,
};

function now(): string {
  return new Date().toISOString();
}

export function shouldCreateFirstOccurrence(startDate: string): boolean {
  return startDate <= todayString();
}

export interface GroupStore extends AppState {
  /** Active group id, or null before one is chosen. */
  groupId: string | null;
  /** Every group the signed-in user belongs to. */
  groups: GroupSummary[];
  /** True once a first load has settled, so routes stop guessing. */
  hydrated: boolean;
  loading: boolean;

  setHydrated: (value: boolean) => void;
  bootstrap: () => Promise<void>;
  selectGroup: (groupId: string) => Promise<void>;
  refresh: () => Promise<void>;
  clearLocal: () => void;
  /**
   * Shows an account's current name and photo on its seat in the open group.
   * Display only: the database copy is kept in step by saveProfile and by the
   * triggers in migration 0016.
   */
  syncAccountSeat: (userId: string, profile: { name: string; avatarPhoto?: string }) => void;

  /** Creates a group with you as owner and seats each chosen account in it. */
  createGroup: (name: string, currency: string, accounts: api.AccountMatch[]) => Promise<string>;
  /** Adds an existing account to the open group; it shows up on their dashboard. */
  addAccount: (account: api.AccountMatch) => string;

  updatePerson: (id: string, updates: Partial<Pick<Person, 'name' | 'avatarPhoto' | 'inviteEmail'>>) => void;
  removePerson: (id: string) => void;

  addExpense: (input: ExpenseInput) => string;
  updateExpense: (id: string, input: ExpenseInput) => void;
  deleteExpense: (id: string) => void;

  addSettlement: (input: SettlementInput) => string;
  updateSettlement: (id: string, input: SettlementInput) => void;
  deleteSettlement: (id: string) => void;

  addRecurringExpense: (input: RecurringInput) => string;
  updateRecurringExpense: (id: string, input: RecurringInput) => void;
  toggleRecurringActive: (id: string, active: boolean) => void;
  deleteRecurringExpense: (id: string) => void;
  runDueRecurringCheck: () => number;

  addCustomCategory: (label: string, icon: string) => void;
  removeCustomCategory: (id: string) => void;

  updateGroupName: (name: string) => void;
  updateCurrency: (currencyCode: string) => void;
  deleteActiveGroup: () => Promise<void>;
  loadDemoData: () => Promise<string>;
}

function buildRecurring(input: RecurringInput, existing?: RecurringExpense): RecurringExpense {
  const participants = computeSplit(input.splitMethod, input.amount, input.participants);

  let nextDueDate = existing?.nextDueDate ?? input.startDate;
  if (!existing) {
    nextDueDate = input.firstOccurrenceCreated
      ? nextOccurrence(input.startDate, input.frequency, anchorDayOf(input.startDate))
      : input.startDate;
  } else if (existing.startDate !== input.startDate || existing.frequency !== input.frequency) {
    const anchor = anchorDayOf(input.startDate);
    let due = input.startDate;
    const today = todayString();
    let guard = 0;
    while (due <= today && guard < 500) {
      due = nextOccurrence(due, input.frequency, anchor);
      guard += 1;
    }
    nextDueDate = due;
  }

  const active = input.active ?? existing?.active ?? true;

  return {
    id: existing?.id ?? generateId(),
    description: input.description.trim(),
    amount: input.amount,
    paidBy: input.paidBy,
    participants,
    splitMethod: input.splitMethod,
    category: input.category,
    frequency: input.frequency,
    startDate: input.startDate,
    nextDueDate,
    endDate: input.endDate || undefined,
    active: input.endDate && nextDueDate > input.endDate ? false : active,
    note: input.note?.trim() || undefined,
    createdAt: existing?.createdAt ?? now(),
    updatedAt: now(),
  };
}

export const useGroupStore = create<GroupStore>()((set, get) => {
  /**
   * Apply a change locally straight away, then push it. If the write is
   * rejected -- offline, or RLS saying no -- put the previous state back and
   * say so, rather than leaving the screen showing something the server never
   * accepted.
   */
  function optimistic(applyLocal: () => void, write: () => Promise<unknown>, label: string) {
    const before: AppState = {
      group: get().group,
      people: get().people,
      expenses: get().expenses,
      settlements: get().settlements,
      recurringExpenses: get().recurringExpenses,
      categories: get().categories,
    };
    applyLocal();
    void write().catch((error: unknown) => {
      set({ ...before });
      const message = errorMessage(error);
      toast.error(`Could not ${label}`, { description: message });
    });
  }

  /**
   * Postgres may link a seat to an account the moment an invite email is
   * written, and a linked seat shows that account's name and photo. Fold the
   * row it returns back in, so "joined" shows up without a reload.
   */
  const applyMemberLink = (id: string, link: api.MemberLink) =>
    set((s) => ({
      people: s.people.map((p) =>
        p.id === id ? { ...p, userId: link.userId, name: link.name, avatarPhoto: link.avatarPhoto } : p,
      ),
    }));

  /** The one constraint a person can trip by hand: an email used twice in a group. */
  const explainMemberError = (error: unknown): never => {
    if ((error as { code?: string })?.code === '23505') {
      throw new Error('Someone else in this group already has that email.');
    }
    throw error instanceof Error ? error : new Error((error as { message?: string })?.message ?? String(error));
  };

  const requireGroup = (): string => {
    const id = get().groupId;
    if (!id) throw new Error('No group selected');
    return id;
  };

  return {
    ...emptyState,
    groupId: null,
    groups: [],
    hydrated: false,
    loading: false,

    setHydrated: (value) => set({ hydrated: value }),

    clearLocal: () => set({ ...emptyState, groupId: null, groups: [], hydrated: true }),

    syncAccountSeat: (userId, profile) => {
      const name = profile.name.trim().slice(0, 40);
      const stale = get().people.some(
        (p) =>
          p.userId === userId &&
          ((name && p.name !== name) || (profile.avatarPhoto && p.avatarPhoto !== profile.avatarPhoto)),
      );
      // Bail before set() so subscribers are not re-rendered for nothing.
      if (!stale) return;
      set((s) => ({
        people: s.people.map((p) =>
          p.userId === userId
            ? {
                ...p,
                ...(name ? { name } : {}),
                ...(profile.avatarPhoto ? { avatarPhoto: profile.avatarPhoto } : {}),
              }
            : p,
        ),
      }));
    },

    bootstrap: async () => {
      set({ loading: true });
      try {
        const groups = await api.listGroups();
        set({ groups });

        if (groups.length === 0) {
          set({ ...emptyState, groupId: null, hydrated: true, loading: false });
          return;
        }

        const remembered = localStorage.getItem(ACTIVE_GROUP_KEY);
        const active = groups.find((g) => g.id === remembered) ?? groups[0];
        await get().selectGroup(active.id);
      } catch (error) {
        set({ hydrated: true, loading: false });
        toast.error('Could not load your groups', {
          description: errorMessage(error),
        });
      }
    },

    selectGroup: async (groupId) => {
      set({ loading: true });
      try {
        const snapshot = await api.loadGroup(groupId);
        localStorage.setItem(ACTIVE_GROUP_KEY, groupId);
        set({ ...snapshot, groupId, hydrated: true, loading: false });
      } catch (error) {
        set({ hydrated: true, loading: false });
        toast.error('Could not open that group', {
          description: errorMessage(error),
        });
      }
    },

    refresh: async () => {
      const id = get().groupId;
      if (id) await get().selectGroup(id);
    },

    createGroup: async (name, currency, accounts) => {
      // create_group seats you as owner; everyone else is an account you chose.
      const groupId = await api.createGroup(name, currency);
      for (const account of accounts) {
        const id = generateId();
        await api.addAccountMember(groupId, {
          id,
          userId: account.userId,
          name: account.name,
          avatarColor: colorFromString(id),
        });
      }

      set({ groups: await api.listGroups() });
      await get().selectGroup(groupId);
      return groupId;
    },

    /* ------------------------------------------------------------ people -- */

    addAccount: (account) => {
      const groupId = requireGroup();
      const id = generateId();
      const person: Person = {
        id,
        name: account.name,
        avatarPhoto: account.avatarUrl,
        avatarColor: colorFromString(id),
        createdAt: now(),
        userId: account.userId,
        role: 'member',
      };
      optimistic(
        () => set((s) => ({ people: [...s.people, person] })),
        () =>
          api
            .addAccountMember(groupId, { id, userId: account.userId, name: account.name, avatarColor: person.avatarColor })
            .then((link) => applyMemberLink(id, link), (error: unknown) => {
              if ((error as { code?: string })?.code === '23505') {
                throw new Error(`${account.name} is already in this group.`);
              }
              explainMemberError(error);
            }),
        `add ${account.name}`,
      );
      return id;
    },

    updatePerson: (id, updates) => {
      optimistic(
        () =>
          set((s) => ({
            people: s.people.map((p) =>
              p.id === id
                ? {
                    ...p,
                    ...(updates.name !== undefined ? { name: updates.name.trim() } : {}),
                    ...('avatarPhoto' in updates ? { avatarPhoto: updates.avatarPhoto } : {}),
                    ...('inviteEmail' in updates
                      ? { inviteEmail: updates.inviteEmail?.trim().toLowerCase() || undefined }
                      : {}),
                  }
                : p,
            ),
          })),
        () =>
          api
            .updateMember(id, {
              ...(updates.name !== undefined ? { name: updates.name } : {}),
              ...('avatarPhoto' in updates ? { avatarPhoto: updates.avatarPhoto ?? null } : {}),
              ...('inviteEmail' in updates ? { inviteEmail: updates.inviteEmail ?? null } : {}),
            })
            .then((link) => applyMemberLink(id, link), explainMemberError),
        'save that change',
      );
    },

    /**
     * Someone with history is archived, never deleted: their id is still
     * referenced by every expense they were part of, and the database refuses
     * to orphan those rows. Someone with no history is removed outright.
     */
    removePerson: (id) => {
      const state = get();
      if (state.people.filter((p) => !p.archived).length <= 1) return;

      const hasHistory =
        state.expenses.some((e) => e.paidBy === id || e.participants.some((p) => p.personId === id)) ||
        state.settlements.some((s) => s.from === id || s.to === id) ||
        state.recurringExpenses.some(
          (r) => r.paidBy === id || r.participants.some((p) => p.personId === id),
        );

      if (hasHistory) {
        optimistic(
          () =>
            set((s) => ({
              people: s.people.map((p) => (p.id === id ? { ...p, archived: true } : p)),
              recurringExpenses: s.recurringExpenses.map((r) =>
                r.paidBy === id || r.participants.some((p) => p.personId === id)
                  ? { ...r, active: false }
                  : r,
              ),
            })),
          async () => {
            await api.updateMember(id, { archived: true });
            const affected = get().recurringExpenses.filter(
              (r) => r.paidBy === id || r.participants.some((p) => p.personId === id),
            );
            for (const r of affected) await api.saveRecurring(requireGroup(), { ...r, active: false });
          },
          'remove that person',
        );
      } else {
        optimistic(
          () => set((s) => ({ people: s.people.filter((p) => p.id !== id) })),
          () => api.deleteMember(id),
          'remove that person',
        );
      }
    },

    /* ---------------------------------------------------------- expenses -- */

    addExpense: (input) => {
      const groupId = requireGroup();
      const expense = api.buildExpenseRecord(input, undefined, useAuthStore.getState().user?.id);
      optimistic(
        () => set((s) => ({ expenses: [...s.expenses, expense] })),
        () => api.saveExpense(groupId, expense),
        'save that expense',
      );
      return expense.id;
    },

    updateExpense: (id, input) => {
      const groupId = requireGroup();
      const existing = get().expenses.find((e) => e.id === id);
      if (existing) {
        // The screens only offer Edit when it is allowed; this is the backstop,
        // and the database (migration 0019) is the one that actually enforces it.
        if (!expenseAccess(existing, useAuthStore.getState().user?.id).canEdit) {
          toast.error('You cannot edit this expense', {
            description: 'Only the person who added it can, and only twice.',
          });
          return;
        }
        // Saving with nothing changed is not an edit, here or in the database.
        if (isSameExpense(existing, api.buildExpenseRecord(input, existing))) return;
      }
      const expense = api.buildExpenseRecord(input, existing);
      optimistic(
        () => set((s) => ({ expenses: s.expenses.map((e) => (e.id === id ? expense : e)) })),
        () => api.saveExpense(groupId, expense),
        'save that expense',
      );
    },

    deleteExpense: (id) => {
      const existing = get().expenses.find((e) => e.id === id);
      if (existing && !expenseAccess(existing, useAuthStore.getState().user?.id).canDelete) {
        toast.error('You cannot delete this expense', { description: 'Only the person who added it can.' });
        return;
      }
      optimistic(
        () => set((s) => ({ expenses: s.expenses.filter((e) => e.id !== id) })),
        () => api.deleteExpense(id),
        'delete that expense',
      );
    },

    /* ------------------------------------------------------- settlements -- */

    addSettlement: (input) => {
      const groupId = requireGroup();
      // Backstop for the form's check; migration 0024 is what enforces it.
      if (!canRecordPayment(get().people, useAuthStore.getState().user?.id, input.from, input.to)) {
        toast.error('You can only record a payment you made or received.');
        return '';
      }
      const settlement = api.buildSettlementRecord(input, undefined, useAuthStore.getState().user?.id);
      optimistic(
        () => set((s) => ({ settlements: [...s.settlements, settlement] })),
        () => api.saveSettlement(groupId, settlement),
        'record that settlement',
      );
      return settlement.id;
    },

    updateSettlement: (id, input) => {
      const groupId = requireGroup();
      const existing = get().settlements.find((s) => s.id === id);
      if (existing) {
        // As with expenses: the screens only offer Edit when it is allowed,
        // and the database (migration 0023) is what enforces it.
        if (!expenseAccess(existing, useAuthStore.getState().user?.id).canEdit) {
          toast.error('You cannot edit this settlement', {
            description: 'Only the person who recorded it can, and only twice.',
          });
          return;
        }
        if (isSameSettlement(existing, api.buildSettlementRecord(input, existing))) return;
      }
      const settlement = api.buildSettlementRecord(input, existing);
      optimistic(
        () => set((s) => ({ settlements: s.settlements.map((x) => (x.id === id ? settlement : x)) })),
        () => api.saveSettlement(groupId, settlement),
        'save that settlement',
      );
    },

    deleteSettlement: (id) => {
      const existing = get().settlements.find((s) => s.id === id);
      if (existing && !expenseAccess(existing, useAuthStore.getState().user?.id).canDelete) {
        toast.error('You cannot delete this settlement', { description: 'Only the person who recorded it can.' });
        return;
      }
      optimistic(
        () => set((s) => ({ settlements: s.settlements.filter((x) => x.id !== id) })),
        () => api.deleteSettlement(id),
        'delete that settlement',
      );
    },

    /* --------------------------------------------------------- recurring -- */

    addRecurringExpense: (input) => {
      const groupId = requireGroup();
      const template = buildRecurring(input);
      optimistic(
        () => set((s) => ({ recurringExpenses: [...s.recurringExpenses, template] })),
        () => api.saveRecurring(groupId, template),
        'save that repeating expense',
      );
      return template.id;
    },

    updateRecurringExpense: (id, input) => {
      const groupId = requireGroup();
      const existing = get().recurringExpenses.find((r) => r.id === id);
      const template = buildRecurring(input, existing);
      optimistic(
        () =>
          set((s) => ({
            recurringExpenses: s.recurringExpenses.map((r) => (r.id === id ? template : r)),
          })),
        () => api.saveRecurring(groupId, template),
        'save that repeating expense',
      );
    },

    toggleRecurringActive: (id, active) => {
      const groupId = requireGroup();
      const template = get().recurringExpenses.find((r) => r.id === id);
      if (!template) return;
      optimistic(
        () =>
          set((s) => ({
            recurringExpenses: s.recurringExpenses.map((r) => (r.id === id ? { ...r, active } : r)),
          })),
        () => api.saveRecurring(groupId, { ...template, active }),
        active ? 'resume that template' : 'pause that template',
      );
    },

    deleteRecurringExpense: (id) => {
      optimistic(
        () => set((s) => ({ recurringExpenses: s.recurringExpenses.filter((r) => r.id !== id) })),
        () => api.deleteRecurring(id),
        'delete that repeating expense',
      );
    },

    runDueRecurringCheck: () => {
      const state = get();
      if (!state.group || !state.groupId) return 0;

      const results = generateDueRecurringExpenses(state.recurringExpenses, todayString());
      const ids = Object.keys(results);
      if (ids.length === 0) return 0;

      const groupId = state.groupId;
      const created: Expense[] = [];
      for (const id of ids) {
        for (const input of results[id].expenses) {
          // The same id on every member's device: if two apps catch the same
          // occurrence falling due, the second save finds the first instead
          // of charging the group twice.
          created.push({
            ...api.buildExpenseRecord(input, undefined, useAuthStore.getState().user?.id),
            id: recurringOccurrenceId(id, input.date),
          });
        }
      }

      const updatedTemplates = state.recurringExpenses.map((r) => {
        const generated = results[r.id];
        if (!generated) return r;
        return { ...r, nextDueDate: generated.nextDueDate, active: generated.active, updatedAt: now() };
      });

      optimistic(
        () =>
          set({
            expenses: created.length ? [...state.expenses, ...created] : state.expenses,
            recurringExpenses: updatedTemplates,
          }),
        async () => {
          for (const expense of created) await api.saveExpense(groupId, expense);
          for (const id of ids) {
            const template = updatedTemplates.find((r) => r.id === id);
            if (template) await api.saveRecurring(groupId, template);
          }
        },
        'add the due repeating expenses',
      );

      return created.length;
    },

    /* -------------------------------------------------------- categories -- */

    addCustomCategory: (label, icon) => {
      const groupId = requireGroup();
      const id = categoryIdFromLabel(
        label,
        get().categories.map((c) => c.id),
      );
      const category: Category = { id, label: label.trim(), icon, isCustom: true };
      optimistic(
        () => set((s) => ({ categories: [...s.categories, category] })),
        () => api.addCategory(groupId, category),
        'add that category',
      );
    },

    removeCustomCategory: (id) => {
      if (isDefaultCategory(id)) return;
      const groupId = requireGroup();
      const affected = get().expenses.filter((e) => e.category === id);
      optimistic(
        () =>
          set((s) => ({
            categories: s.categories.filter((c) => c.id !== id),
            expenses: s.expenses.map((e) => (e.category === id ? { ...e, category: 'other' } : e)),
            recurringExpenses: s.recurringExpenses.map((r) =>
              r.category === id ? { ...r, category: 'other' } : r,
            ),
          })),
        async () => {
          // Expenses have to move off the category before it disappears.
          for (const e of affected) await api.saveExpense(groupId, { ...e, category: 'other' });
          for (const r of get().recurringExpenses.filter((x) => x.category === 'other')) {
            if (r.category === 'other') await api.saveRecurring(groupId, r);
          }
          await api.removeCategory(groupId, id);
        },
        'remove that category',
      );
    },

    /* ---------------------------------------------------------- settings -- */

    updateGroupName: (name) => {
      const groupId = requireGroup();
      optimistic(
        () =>
          set((s) => ({
            group: s.group ? { ...s.group, name: name.trim() } : s.group,
            groups: s.groups.map((g) => (g.id === groupId ? { ...g, name: name.trim() } : g)),
          })),
        () => api.updateGroupFields(groupId, { name }),
        'rename the group',
      );
    },

    updateCurrency: (currencyCode) => {
      const groupId = requireGroup();
      optimistic(
        () =>
          set((s) => ({
            group: s.group ? { ...s.group, currency: currencyCode } : s.group,
            groups: s.groups.map((g) => (g.id === groupId ? { ...g, currency: currencyCode } : g)),
          })),
        () => api.updateGroupFields(groupId, { currency: currencyCode }),
        'change the currency',
      );
    },

    /** Adds the sample "Goa Trip" alongside whatever else you have, rather
     *  than replacing it -- with multiple groups there is no reason to. */
    loadDemoData: async () => {
      const { buildSeedData } = await import('@/lib/seedData');
      const seed = buildSeedData();
      // Claim the first demo person rather than joining as a fifth, empty
      // member: a demo whose own balance is always zero demonstrates nothing.
      const groupId = await api.importLocalGroup(seed, {
        claimPersonId: seed.people[0]?.id,
      });
      set({ groups: await api.listGroups() });
      await get().selectGroup(groupId);
      return groupId;
    },

    deleteActiveGroup: async () => {
      const groupId = get().groupId;
      if (!groupId) return;
      await api.deleteGroup(groupId);
      localStorage.removeItem(ACTIVE_GROUP_KEY);
      set({ ...emptyState, groupId: null });
      await get().bootstrap();
    },
  };
});
