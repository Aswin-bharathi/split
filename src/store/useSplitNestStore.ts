import { isDateInPeriod } from '../lib/period';
import { create } from 'zustand';
import { api } from '../lib/api';
import type { AuthMember } from '../lib/api';
import {
  calculateBalances,
  calculateEqualSplit,
  calculateExactSplit,
  calculatePercentageSplit,
  calculateQuantitySplit,
  calculateWeightedSplit,
  applySettlementRecordsToRelationships,
  applySettlementRecordsToBalances,
  calculateRelationshipSettlements,
  simplifyDebts
} from '../lib/settlements';
import type { ActivityLog, Expense, ExpenseItem, Group, Member, MemberRole, Notification, ParticipantInput, ParticipantShare, PayerShare, SettlementRecord, SplitMethod } from '../lib/types';

type ExpenseDraft = {
  title: string;
  description?: string;
  amount: number;
  date: string;
  category: Expense['category'];
  paidBy: string;
  paidByShares?: PayerShare[];
  splitMethod: SplitMethod;
  notes?: string;
  items?: ExpenseItem[];
  precomputedParticipants?: ParticipantShare[];
  participants: ParticipantInput[];
};

type SplitNestState = {
  loading: boolean;
  error: string | null;
  apiConnected: boolean;
  authenticated: boolean;
  authChecked: boolean;
  currentUser: AuthMember | null;
  currentUserId: string;
  activeGroupId: string;
  members: Member[];
  groups: Group[];
  expenses: Expense[];
  settledSettlementKeys: string[];
  partialSettlements: { from: string; to: string; amount: number; periodKey: string }[];
  settlementRecords: SettlementRecord[];
  activityLogs: ActivityLog[];
  notifications: Notification[];
  expenseCategories: string[];
  incomeCategories: string[];
  checkAuth: () => Promise<boolean>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
  setActiveGroup: (groupId: string) => void;
  createGroup: (name: string, description?: string, budgetLimit?: number) => Promise<void>;
  toggleGroupAdmin: (memberId: string, isRoomAdmin: boolean) => Promise<void>;
  toggleGroupLock: (periodKey: string, locked: boolean) => Promise<void>;
  toggleMemberAway: (memberId: string, away: boolean) => Promise<void>;
  addMember: (name: string, password: string, email?: string, upiId?: string) => Promise<void>;
  updateMemberUpi: (memberId: string, upiId: string) => Promise<void>;
  updateMemberPassword: (memberId: string, password: string) => Promise<void>;
  removeMember: (memberId: string) => Promise<void>;
  addExpense: (draft: ExpenseDraft) => Promise<void>;
  updateExpense: (expenseId: string, draft: ExpenseDraft) => Promise<void>;
  duplicateExpense: (expenseId: string) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;
  restoreExpense: (expense: Expense) => Promise<void>;
  markSettlementSettled: (from: string, to: string, amount: number, periodKey: string) => Promise<void>;
  markSettlementPartial: (from: string, to: string, amount: number, periodKey: string) => Promise<void>;
  undoSettlement: (recordId: string) => Promise<void>;
  addCategory: (name: string, type?: 'expense' | 'income') => Promise<void>;
  updateCategory: (oldName: string, newName: string) => Promise<void>;
  deleteCategory: (name: string) => Promise<void>;
  clearError: () => void;
};

const makeParticipants = (amount: number, method: SplitMethod, inputs: ParticipantInput[]) => {
  if (method === 'equal') return calculateEqualSplit(amount, inputs.map((input) => input.memberId));
  if (method === 'quantity') return calculateQuantitySplit(amount, inputs);
  if (method === 'percentage') return calculatePercentageSplit(amount, inputs);
  if (method === 'exact') return calculateExactSplit(amount, inputs);
  return calculateWeightedSplit(amount, inputs);
};

export const useSplitNestStore = create<SplitNestState>((set, get) => ({
  loading: true,
  error: null,
  apiConnected: false,
  authenticated: false,
  authChecked: false,
  currentUser: null,
  currentUserId: '',
  activeGroupId: '',
  members: [],
  groups: [],
  expenses: [],
  settledSettlementKeys: [],
  partialSettlements: [],
  settlementRecords: [],
  activityLogs: [],
  notifications: [],
  expenseCategories: [],
  incomeCategories: [],

  checkAuth: async () => {
    const token = typeof window !== 'undefined' ? window.localStorage.getItem('splitnest_token') : null;
    if (!token) {
      set({ authenticated: false, authChecked: true, currentUser: null, currentUserId: '', loading: false });
      return false;
    }
    await get().hydrate();
    return get().authenticated;
  },

  login: async (username, password) => {
    const { member } = await api.login(username, password);
    set({ authenticated: true, currentUser: member, currentUserId: member.id, error: null });
    await get().hydrate();
  },

  logout: async () => {
    try {
      await api.logout();
    } catch {
      // session may already be expired
    }
    set({
      authenticated: false,
      currentUser: null,
      currentUserId: '',
      members: [],
      groups: [],
      expenses: [],
      activityLogs: [],
      notifications: []
    });
  },

  hydrate: async () => {
    set({ loading: true, error: null });
    try {
      const data = await api.bootstrap();
      const currentMember = data.members.find((m) => m.id === data.currentUserId);
      const currentUser: AuthMember | null = currentMember
        ? {
            id: currentMember.id,
            name: currentMember.name,
            email: currentMember.email,
            avatar: currentMember.avatar,
            joinedAt: currentMember.joinedAt,
            role: currentMember.role
          }
        : get().currentUser;
      set({
        loading: false,
        apiConnected: true,
        authenticated: true,
        authChecked: true,
        currentUser,
        currentUserId: data.currentUserId,
        activeGroupId: data.activeGroupId,
        members: data.members,
        groups: data.groups,
        expenses: data.expenses,
        settledSettlementKeys: data.settledSettlementKeys,
        partialSettlements: data.partialSettlements,
        settlementRecords: data.settlementRecords,
        activityLogs: data.activityLogs,
        notifications: data.notifications,
        expenseCategories: data.expenseCategories,
        incomeCategories: data.incomeCategories
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load data';
      if (message.includes('Not authenticated') || message.includes('Invalid or expired') || message.includes('401')) {
        if (typeof window !== 'undefined') window.localStorage.removeItem('splitnest_token');
        set({ loading: false, authenticated: false, authChecked: true, currentUser: null, currentUserId: '' });
        return;
      }
      set({
        loading: false,
        authChecked: true,
        apiConnected: false,
        error: 'Cannot connect to MongoDB API. Start the server with: npm run dev:server'
      });
    }
  },

  setActiveGroup: (groupId) => set({ activeGroupId: groupId }),
  createGroup: async (name, description, budgetLimit) => {
    const { group, log } = await api.createGroup({ name, description, budgetLimit });
    set((s) => ({
      groups: [...s.groups, group],
      activeGroupId: group.id,
      activityLogs: [log, ...s.activityLogs]
    }));
  },
  toggleGroupAdmin: async (memberId, isRoomAdmin) => {
    const state = get();
    const { group, log } = await api.toggleGroupAdmin(state.activeGroupId, memberId, isRoomAdmin);
    set((s) => ({
      groups: s.groups.map((item) => (item.id === group.id ? group : item)),
      activityLogs: [log, ...s.activityLogs]
    }));
  },
  toggleGroupLock: async (periodKey, locked) => {
    const state = get();
    const { group, log } = await api.toggleGroupLock(state.activeGroupId, periodKey, locked);
    set((s) => ({
      groups: s.groups.map((item) => (item.id === group.id ? group : item)),
      activityLogs: [log, ...s.activityLogs]
    }));
  },
  toggleMemberAway: async (memberId, away) => {
    const state = get();
    const targetGroupId = state.activeGroupId;
    const prevGroups = state.groups;

    set((s) => ({
      groups: s.groups.map((item) => {
        if (item.id !== targetGroupId) return item;
        const currentAway = item.awayMemberIds ?? [];
        const nextAway = away
          ? Array.from(new Set([...currentAway, memberId]))
          : currentAway.filter((id) => id !== memberId);
        return { ...item, awayMemberIds: nextAway };
      })
    }));

    try {
      const { group, log } = await api.toggleMemberAway(targetGroupId, memberId, away);
      set((s) => ({
        groups: s.groups.map((item) => (item.id === group.id ? group : item)),
        activityLogs: [log, ...s.activityLogs]
      }));
    } catch (error) {
      set({ groups: prevGroups });
      throw error;
    }
  },
  clearError: () => set({ error: null }),

  addMember: async (name, password, email, upiId) => {
    const state = get();
    const { member, log } = await api.addMember({
      name,
      email,
      password,
      upiId,
      groupId: state.activeGroupId
    });
    set((s) => ({
      members: [...s.members, member],
      groups: s.groups.map((group) =>
        group.id === s.activeGroupId ? { ...group, members: [...group.members, member.id] } : group
      ),
      activityLogs: [log, ...s.activityLogs]
    }));
  },

  updateMemberUpi: async (memberId, upiId) => {
    const { member } = await api.updateMemberUpi(memberId, upiId);
    set((s) => ({
      members: s.members.map((m) => (m.id === memberId ? { ...m, upiId: member.upiId } : m))
    }));
  },

  updateMemberPassword: async (memberId, password) => {
    await api.updateMemberPassword(memberId, password);
  },

  removeMember: async (memberId) => {
    const state = get();
    const { log } = await api.removeMember(memberId, { groupId: state.activeGroupId });
    set((s) => {
      const updatedGroups = s.groups.map((group) =>
        group.id === s.activeGroupId
          ? {
              ...group,
              members: group.members.filter((id) => id !== memberId),
              adminIds: (group.adminIds ?? []).filter((id) => id !== memberId)
            }
          : group
      );
      const stillInAnyGroup = updatedGroups.some(
        (group) => group.members.includes(memberId) || (group.adminIds ?? []).includes(memberId)
      );
      return {
        members: stillInAnyGroup ? s.members : s.members.filter((m) => m.id !== memberId),
        groups: updatedGroups,
        activityLogs: [log, ...s.activityLogs]
      };
    });
  },

  addExpense: async (draft) => {
    const state = get();
    const participants =
      draft.splitMethod === 'itemized' && draft.precomputedParticipants
        ? draft.precomputedParticipants
        : makeParticipants(draft.amount, draft.splitMethod, draft.participants);
    const { expense, log, notification } = await api.addExpense({
      title: draft.title,
      description: draft.description,
      amount: draft.amount,
      date: draft.date,
      category: draft.category,
      paidBy: draft.paidBy,
      paidByShares: draft.paidByShares,
      splitMethod: draft.splitMethod,
      notes: draft.notes,
      items: draft.items,
      groupId: state.activeGroupId,
      participants
    });
    set((s) => ({
      expenses: [expense, ...s.expenses],
      activityLogs: [log, ...s.activityLogs],
      notifications: [notification, ...s.notifications]
    }));
  },

  updateExpense: async (expenseId, draft) => {
    const state = get();
    const participants =
      draft.splitMethod === 'itemized' && draft.precomputedParticipants
        ? draft.precomputedParticipants
        : makeParticipants(draft.amount, draft.splitMethod, draft.participants);
    const { expense, log, notification } = await api.updateExpense(expenseId, {
      title: draft.title,
      description: draft.description,
      amount: draft.amount,
      date: draft.date,
      category: draft.category,
      paidBy: draft.paidBy,
      paidByShares: draft.paidByShares,
      splitMethod: draft.splitMethod,
      notes: draft.notes,
      items: draft.items,
      groupId: state.activeGroupId,
      participants
    });
    set((s) => ({
      expenses: s.expenses.map((item) => (item.id === expenseId ? expense : item)),
      activityLogs: [log, ...s.activityLogs],
      notifications: [notification, ...s.notifications]
    }));
  },

  duplicateExpense: async (expenseId) => {
    const { expense } = await api.duplicateExpense(expenseId);
    set((s) => ({ expenses: [expense, ...s.expenses] }));
  },

  deleteExpense: async (expenseId) => {
    await api.deleteExpense(expenseId);
    set((s) => ({ expenses: s.expenses.filter((expense) => expense.id !== expenseId) }));
  },

  restoreExpense: async (expense) => {
    const { expense: restored } = await api.restoreExpense(expense);
    set((s) => ({ expenses: [restored, ...s.expenses] }));
  },

  markSettlementSettled: async (from, to, amount, periodKey) => {
    const state = get();
    const { settledKey, record, log, notification } = await api.settle({
      groupId: state.activeGroupId,
      from,
      to,
      amount,
      periodKey
    });
    set((s) => ({
      settledSettlementKeys: [...s.settledSettlementKeys, settledKey],
      settlementRecords: [...s.settlementRecords, record],
      activityLogs: [log, ...s.activityLogs],
      notifications: [notification, ...s.notifications]
    }));
  },

  markSettlementPartial: async (from, to, amount, periodKey) => {
    const state = get();
    const { partial, log, notification } = await api.partialSettle({
      groupId: state.activeGroupId,
      from,
      to,
      amount,
      periodKey
    });
    set((s) => ({
      partialSettlements: [...s.partialSettlements, partial],
      settlementRecords: [...s.settlementRecords, { ...partial, status: 'partial' }],
      activityLogs: [log, ...s.activityLogs],
      notifications: [notification, ...s.notifications]
    }));
  },

  undoSettlement: async (recordId) => {
    const { deletedId, log, notification } = await api.undoSettlement(recordId);
    set((s) => ({
      settlementRecords: s.settlementRecords.filter((record) => record.id !== deletedId),
      activityLogs: [log, ...s.activityLogs],
      notifications: [notification, ...s.notifications]
    }));
  },

  addCategory: async (name, type = 'expense') => {
    const { category } = await api.addCategory({ name, type });
    set((s) => {
      if (type === 'income') {
        return s.incomeCategories.includes(category.name)
          ? s
          : { incomeCategories: [...s.incomeCategories, category.name] };
      }
      return s.expenseCategories.includes(category.name)
        ? s
        : { expenseCategories: [...s.expenseCategories, category.name] };
    });
  },

  updateCategory: async (oldName, newName) => {
    const { oldName: prev, newName: next } = await api.updateCategory(oldName, newName);
    set((s) => ({
      expenseCategories: s.expenseCategories.map((c) => (c === prev ? next : c)),
      expenses: s.expenses.map((e) => (e.category === prev ? { ...e, category: next } : e))
    }));
  },

  deleteCategory: async (name) => {
    await api.deleteCategory(name);
    set((s) => ({
      expenseCategories: s.expenseCategories.filter((c) => c !== name)
    }));
  }
}));

export const selectActiveGroup = (state: SplitNestState) =>
  state.groups.find((group) => group.id === state.activeGroupId) ?? state.groups[0];

export const selectGroupExpenses = (state: SplitNestState) =>
  state.expenses.filter((expense) => expense.groupId === state.activeGroupId);

export const selectBalances = (state: SplitNestState) => {
  const group = selectActiveGroup(state);
  if (!group) return [];
  return selectBalancesForExpenses(selectGroupExpenses(state), group.members);
};

export const selectSettlements = (state: SplitNestState) =>
  selectSettlementsForExpenses(state, selectGroupExpenses(state));

export const selectSettlementsForExpenses = (state: SplitNestState, expenses: Expense[], periodKey?: string) => {
  const group = selectActiveGroup(state);
  if (!group) return [];
  return simplifyDebts(selectOutstandingBalancesForExpenses(state, expenses, periodKey));
};

export const selectRelationshipSettlementsForExpenses = (state: SplitNestState, expenses: Expense[], periodKey?: string) => {
  const { effectiveExpenses, relevantRecords } = getEffectivePeriodScope(state, expenses, periodKey);
  return applySettlementRecordsToRelationships(
    calculateRelationshipSettlements(effectiveExpenses),
    relevantRecords
  );
};

export const selectBalancesForExpenses = (expenses: Expense[], memberIds: string[]) =>
  calculateBalances(expenses, memberIds);

export const selectOutstandingBalancesForExpenses = (state: SplitNestState, expenses: Expense[], periodKey?: string) => {
  const group = selectActiveGroup(state);
  if (!group) return [];
  const baseBalances = calculateBalances(expenses, group.members);
  const { effectiveExpenses, relevantRecords } = getEffectivePeriodScope(state, expenses, periodKey);
  if (effectiveExpenses === expenses) {
    return applySettlementRecordsToBalances(baseBalances, relevantRecords);
  }
  const adjustedBalances = applySettlementRecordsToBalances(
    calculateBalances(effectiveExpenses, group.members),
    relevantRecords
  );
  const adjustedByMember = new Map(adjustedBalances.map((b) => [b.memberId, b.balance]));
  return baseBalances.map((b) => ({
    ...b,
    balance: adjustedByMember.get(b.memberId) ?? b.balance
  }));
};

export const selectAllTimeUnsettled = (state: SplitNestState) => {
  const group = selectActiveGroup(state);
  if (!group) return [];
  const allGroupExpenses = state.expenses.filter((e) => e.groupId === group.id);
  const allBalances = calculateBalances(allGroupExpenses, group.members);
  const allRecords = getRelevantSettlementRecords(state);
  const outstanding = applySettlementRecordsToBalances(allBalances, allRecords);
  return simplifyDebts(outstanding);
};

const parsePeriodKey = (periodKey: string) => {
  const [mode, start, end] = periodKey.split(':');
  if (!start || !end) return null;
  return {
    mode,
    start: new Date(`${start}T00:00:00`),
    end: new Date(`${end}T23:59:59`)
  };
};

export const isSettlementRecordInPeriod = (recordPeriodKey: string, selectedPeriodKey: string) => {
  const record = parsePeriodKey(recordPeriodKey);
  const selected = parsePeriodKey(selectedPeriodKey);
  if (!record || !selected) return recordPeriodKey === selectedPeriodKey;
  if (selected.mode === 'monthly' || selected.mode === 'yearly') {
    return record.start <= selected.end && record.end >= selected.start;
  }
  return record.start >= selected.start && record.end <= selected.end;
};

const getEffectivePeriodScope = (state: SplitNestState, expenses: Expense[], periodKey?: string) => {
  const relevantRecords = getRelevantSettlementRecords(state, periodKey);
  if (!periodKey) {
    return { effectiveExpenses: expenses, relevantRecords };
  }
  const selected = parsePeriodKey(periodKey);
  if (!selected || (selected.mode !== 'monthly' && selected.mode !== 'yearly')) {
    return { effectiveExpenses: expenses, relevantRecords };
  }

  // Include out-of-month expenses from cross-month settled weeks so weekly settlements net out accurately in Monthly view.
  const crossMonthRanges = relevantRecords
    .map((record) => parsePeriodKey(record.periodKey))
    .filter((range): range is NonNullable<typeof range> =>
      Boolean(range && (range.start < selected.start || range.end > selected.end))
    );

  if (crossMonthRanges.length === 0) {
    return { effectiveExpenses: expenses, relevantRecords };
  }

  const includedIds = new Set(expenses.map((expense) => expense.id));
  const extraExpenses = selectGroupExpenses(state).filter(
    (expense) =>
      !includedIds.has(expense.id) &&
      crossMonthRanges.some((range) => isDateInPeriod(expense.date, range.start, range.end))
  );

  if (extraExpenses.length === 0) {
    return { effectiveExpenses: expenses, relevantRecords };
  }

  return {
    effectiveExpenses: [...expenses, ...extraExpenses],
    relevantRecords
  };
};

const getRelevantSettlementRecords = (state: SplitNestState, periodKey?: string) =>
  state.settlementRecords.flatMap((record) => {
    const inGroup = !record.groupId || record.groupId === state.activeGroupId;
    if (!inGroup) return [];
    if (periodKey && !isSettlementRecordInPeriod(record.periodKey, periodKey)) return [];
    if (record.amount > 0) return [record];
    const inferredAmount = inferLegacySettledAmount(state, record);
    return inferredAmount > 0 ? [{ ...record, amount: inferredAmount }] : [];
  });

const inferLegacySettledAmount = (state: SplitNestState, record: SettlementRecord) => {
  if (record.status !== 'settled') return 0;
  const group = selectActiveGroup(state);
  const recordRange = parsePeriodKey(record.periodKey);
  if (!group || !recordRange) return 0;
  const recordExpenses = state.expenses.filter((expense) => {
    if (expense.groupId !== state.activeGroupId) return false;
    const expenseDate = new Date(`${expense.date}T12:00:00`);
    return expenseDate >= recordRange.start && expenseDate <= recordRange.end;
  });
  const settlement = simplifyDebts(calculateBalances(recordExpenses, group.members)).find(
    (item) => item.from === record.from && item.to === record.to
  );
  return settlement?.amount ?? 0;
};

export const isSuperAdmin = (state: SplitNestState) => {
  const member = state.members.find((m) => m.id === state.currentUserId);
  return member?.role === 'admin' || state.currentUser?.role === 'admin';
};

export const isAdmin = (state: SplitNestState) => {
  if (isSuperAdmin(state)) return true;
  const activeGroup = selectActiveGroup(state);
  return Boolean(activeGroup?.adminIds?.includes(state.currentUserId));
};

export const memberRole = (members: Member[], memberId: string): MemberRole =>
  members.find((m) => m.id === memberId)?.role ?? 'member';
