import {
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  MoreHorizontal,
  Pencil,
  PieChart as PieIcon,
  Plus,
  RefreshCw,
  Sun,
  Tag,
  Trash2,
  Undo2,
  Unlock,
  WalletCards,
  X
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACCENT_OPTIONS, type AccentColor, type ThemeMode, useTheme } from './lib/theme';
import { AppHeader } from './components/AppHeader';
import { ExpenseForm } from './components/ExpenseForm';
import { ExpenseTimeline } from './components/ExpenseTimeline';
import { LoginScreen } from './components/LoginScreen';
import { MemberHistory } from './components/MemberHistory';
import { SettlementSummary } from './components/SettlementSummary';
import { currency, memberName } from './lib/utils';
import { nameToUsername } from './lib/username';
import {
  formatPeriodLabel,
  getPeriodKey,
  getDefaultAnchor,
  getPeriodRange,
  isDateInPeriod,
  shiftPeriod,
  type PeriodMode
} from './lib/period';
import {
  isAdmin,
  isSuperAdmin,
  selectActiveGroup,
  selectAllTimeUnsettled,
  selectBalancesForExpenses,
  selectGroupExpenses,
  selectOutstandingBalancesForExpenses,
  selectRelationshipSettlementsForExpenses,
  selectSettlementsForExpenses,
  useSplitNestStore
} from './store/useSplitNestStore';
import type { Category, Expense } from './lib/types';

type Tab = 'records' | 'analysis' | 'budgets' | 'accounts' | 'categories' | 'reports';
type SettlementMode = 'relationship' | 'simplified';

const Analytics = lazy(() => import('./components/Analytics').then((module) => ({ default: module.Analytics })));

const navItems: { tab: Tab; label: string; icon: typeof ClipboardList }[] = [
  { tab: 'records', label: 'Records', icon: ClipboardList },
  { tab: 'analysis', label: 'Analysis', icon: PieIcon },
  { tab: 'budgets', label: 'Budgets', icon: Calculator },
  { tab: 'accounts', label: 'Accounts', icon: WalletCards },
  { tab: 'categories', label: 'Categories', icon: Tag },
  { tab: 'reports', label: 'Reports', icon: FileText }
];

export default function App() {
  const { theme, toggleTheme, accent, setAccent } = useTheme();
  const state = useSplitNestStore();
  const group = selectActiveGroup(state);
  const expenses = selectGroupExpenses(state);
  const userIsAdmin = isAdmin(state);
  const userIsSuperAdmin = isSuperAdmin(state);
  const [activeTab, setActiveTab] = useState<Tab>('records');
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [showEntry, setShowEntry] = useState(false);
  const [periodMode, setPeriodMode] = useState<PeriodMode>('weekly');
  const [periodAnchor, setPeriodAnchor] = useState(() => getDefaultAnchor('weekly'));
  const [periodFilterOpen, setPeriodFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'paid_by_me' | 'my_share'>('all');
  const [sortNewestFirst, setSortNewestFirst] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pwaUpdateFn, setPwaUpdateFn] = useState<(() => void) | null>(null);
  const [undoDeletedExpense, setUndoDeletedExpense] = useState<Expense | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDescription, setNewGroupDescription] = useState('');
  const [newGroupBudget, setNewGroupBudget] = useState('5000');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [newMemberUpiId, setNewMemberUpiId] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [reportType, setReportType] = useState<'group' | 'individual'>('group');
  const [reportMemberId, setReportMemberId] = useState('');
  const [settlementMode, setSettlementMode] = useState<SettlementMode>('simplified');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    void state.checkAuth();
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<() => void>;
      if (typeof custom.detail === 'function') {
        setPwaUpdateFn(() => custom.detail);
      }
    };
    window.addEventListener('splitnest:pwa-update', handler);
    return () => window.removeEventListener('splitnest:pwa-update', handler);
  }, []);

  const { start: periodStart, end: periodEnd } = useMemo(
    () => getPeriodRange(periodMode, periodAnchor),
    [periodMode, periodAnchor]
  );
  const periodKey = useMemo(
    () => getPeriodKey(periodMode, periodStart, periodEnd),
    [periodMode, periodStart, periodEnd]
  );

  const isPeriodLocked = Boolean(group?.lockedPeriods?.includes(periodKey));

  const periodExpenses = useMemo(
    () => expenses.filter((expense) => isDateInPeriod(expense.date, periodStart, periodEnd)),
    [expenses, periodStart, periodEnd]
  );

  const prevPeriodTotal = useMemo(() => {
    const prevAnchor = shiftPeriod(periodMode, periodAnchor, -1);
    const { start, end } = getPeriodRange(periodMode, prevAnchor);
    return expenses
      .filter((expense) => isDateInPeriod(expense.date, start, end))
      .reduce((sum, e) => sum + e.amount, 0);
  }, [expenses, periodMode, periodAnchor]);

  const personalMonthlyCost = useMemo(() => {
    const monthPrefix = new Date().toISOString().slice(0, 7);
    return expenses
      .filter((e) => e.date.startsWith(monthPrefix))
      .reduce((sum, e) => {
        const mine = e.participants.find((p) => p.memberId === state.currentUserId);
        return sum + (mine?.share ?? 0);
      }, 0);
  }, [expenses, state.currentUserId]);

  const allTimeUnsettled = useMemo(() => selectAllTimeUnsettled(state), [state]);

  const balances = useMemo(
    () => selectOutstandingBalancesForExpenses(state, periodExpenses, periodKey),
    [state, periodExpenses, periodKey]
  );

  const simplifiedSettlements = useMemo(
    () => selectSettlementsForExpenses(state, periodExpenses, periodKey),
    [state, periodExpenses, periodKey]
  );
  const relationshipSettlements = useMemo(
    () => selectRelationshipSettlementsForExpenses(state, periodExpenses, periodKey),
    [state, periodExpenses, periodKey]
  );
  const settlements = settlementMode === 'relationship' ? relationshipSettlements : simplifiedSettlements;

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const visibleExpenses = useMemo(
    () =>
      periodExpenses
        .filter((expense) => (categoryFilter ? expense.category === categoryFilter : true))
        .filter((expense) => {
          if (ownerFilter === 'paid_by_me') return expense.paidBy === state.currentUserId;
          if (ownerFilter === 'my_share') {
            return expense.participants.some((p) => p.memberId === state.currentUserId && p.share > 0);
          }
          return true;
        })
        .filter((expense) => {
          if (!normalizedSearch) return true;
          return [expense.title, expense.category, expense.notes, memberName(state.members, expense.paidBy)]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(normalizedSearch));
        })
        .sort((a, b) => {
          const diff = new Date(b.date).getTime() - new Date(a.date).getTime();
          return sortNewestFirst ? diff : -diff;
        }),
    [periodExpenses, normalizedSearch, categoryFilter, ownerFilter, sortNewestFirst, state.members, state.currentUserId]
  );

  const totalExpense = periodExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const activeMembers = state.members.filter((member) => group?.members.includes(member.id));
  const budgetLimit = group?.budgetLimit ?? 5000;

  const categoryTotals = useMemo(
    () =>
      state.expenseCategories
        .map((category) => ({
          category,
          amount: periodExpenses.filter((expense) => expense.category === category).reduce((sum, expense) => sum + expense.amount, 0)
        }))
        .filter((item) => item.amount > 0)
        .sort((a, b) => b.amount - a.amount),
    [periodExpenses, state.expenseCategories]
  );

  const groupActivityLogs = useMemo(() => {
    const logs = state.activityLogs.filter((log) => !log.groupId || log.groupId === group?.id);
    if (userIsAdmin) return logs;
    return logs.filter((log) => log.userId === state.currentUserId);
  }, [state.activityLogs, state.currentUserId, group?.id, userIsAdmin]);

  useEffect(() => {
    if (!reportMemberId && activeMembers.length > 0) setReportMemberId(activeMembers[0].id);
    if (reportMemberId && !activeMembers.some((member) => member.id === reportMemberId)) {
      setReportMemberId(activeMembers[0]?.id ?? '');
    }
  }, [activeMembers, reportMemberId]);

  const runAction = useCallback(async (action: () => Promise<void>) => {
    setActionError(null);
    setSaving(true);
    try {
      await action();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Action failed');
    } finally {
      setSaving(false);
    }
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await state.hydrate();
    } finally {
      setRefreshing(false);
    }
  };

  const handleDeleteWithUndo = (expense: Expense) =>
    runAction(async () => {
      await state.deleteExpense(expense.id);
      setUndoDeletedExpense(expense);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => {
        setUndoDeletedExpense(null);
      }, 5000);
    });

  const handleUndoDelete = () =>
    runAction(async () => {
      if (!undoDeletedExpense) return;
      const toRestore = undoDeletedExpense;
      setUndoDeletedExpense(null);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      await state.restoreExpense(toRestore);
    });

  const openEntry = (expense?: Expense, category?: string) => {
    setEditingExpense(expense ?? null);
    setShowEntry(true);
    if (category && !expense) {
      // pre-fill handled inside form via key remount if needed
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveExpense = async (draft: Parameters<typeof state.addExpense>[0]) => {
    await runAction(async () => {
      if (editingExpense) await state.updateExpense(editingExpense.id, draft);
      else await state.addExpense(draft);
      setEditingExpense(null);
      setShowEntry(false);
      setActiveTab('records');
    });
  };

  const changePeriodMode = (mode: PeriodMode) => {
    setPeriodMode(mode);
    setPeriodAnchor(getDefaultAnchor(mode));
  };

  const filterByCategory = (category: string) => {
    setCategoryFilter((current) => (current === category ? null : category));
    setActiveTab('records');
    setSearchOpen(false);
  };

  if (state.loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas text-ink">
        <div className="text-center">
          <RefreshCw className="mx-auto mb-4 size-10 animate-spin text-brandText" />
          <p className="text-lg font-medium text-inkMuted">Loading SplitNest...</p>
        </div>
      </div>
    );
  }

  if (!state.authenticated && state.authChecked) {
    return (
      <LoginScreen
        onLogin={(username, password) => state.login(username, password)}
        error={state.error}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (state.error && !state.apiConnected) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
        <div className="max-w-md rounded-2xl border border-negative/40 bg-surface p-8 text-center shadow-xl">
          <p className="mb-3 text-xl font-semibold text-negative">Connection Error</p>
          <p className="mb-6 text-sm text-inkMuted">{state.error}</p>
          <button className="my-btn-primary px-6 py-2.5" onClick={() => state.hydrate()}>
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-line lg:bg-surface">
        <div className="border-b border-line px-6 py-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-brand text-base font-bold text-white shadow-card">
                S
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-ink">SplitNest</h1>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-xl border border-lineStrong bg-surface2 p-2 text-inkMuted transition hover:border-brand hover:text-ink"
            >
              {theme === 'dark' ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-brandText" />}
            </button>
          </div>
          <p className="mt-2 text-xs font-medium text-inkMuted">Shared expense manager</p>
          {state.currentUser && (
            <p className="mt-3 text-sm text-inkMuted">
              Signed in as <span className="font-semibold text-ink">{state.currentUser.name}</span>
              {userIsSuperAdmin ? (
                <span className="ml-2 rounded-md bg-brandSoft px-2 py-0.5 text-xs font-bold text-brandText">SUPER ADMIN</span>
              ) : userIsAdmin ? (
                <span className="ml-2 rounded-md bg-brandSoft px-2 py-0.5 text-xs font-bold text-brandText">ROOM ADMIN</span>
              ) : null}
            </p>
          )}
        </div>
        <nav className="flex-1 space-y-1 p-4">
          {navItems.map(({ tab, label, icon: Icon }) => (
            <button
              key={tab}
              className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-semibold transition ${
                activeTab === tab ? 'bg-brandSoft text-brandText' : 'text-inkMuted hover:bg-surface2 hover:text-ink'
              }`}
              onClick={() => setActiveTab(tab)}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </nav>
        <div className="border-t border-line p-4">
          <div className="mb-2 flex items-center justify-between">
            <label className="block text-xs font-semibold uppercase tracking-wide text-inkMuted">Active Group</label>
            {userIsSuperAdmin && (
              <button
                type="button"
                onClick={() => setGroupDialogOpen(true)}
                className="flex items-center gap-1 rounded-md border border-lineStrong px-2 py-0.5 text-xs font-semibold text-brandText transition hover:border-brand hover:bg-brandSoft"
              >
                <Plus size={12} /> New Room
              </button>
            )}
          </div>
          <select
            className="w-full rounded-xl border border-lineStrong bg-surface2 px-3 py-2 text-sm font-medium text-ink outline-none focus:border-brand"
            value={group?.id ?? ''}
            onChange={(event) => state.setActiveGroup(event.target.value)}
          >
            {state.groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-inkMuted">Accent</span>
            <div className="flex items-center gap-1.5">
              {ACCENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.label}
                  aria-label={`Accent ${opt.label}`}
                  onClick={() => setAccent(opt.id)}
                  className={`size-5 rounded-full border-2 transition ${accent === opt.id ? 'scale-110 border-ink' : 'border-transparent opacity-75 hover:opacity-100'}`}
                  style={{ backgroundColor: opt.swatch }}
                />
              ))}
            </div>
          </div>
          <button
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-negative/40 px-4 py-2 text-sm font-semibold text-negative transition hover:bg-negative/10"
            onClick={() => state.logout()}
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen flex-1 flex-col">
        <main className="mx-auto w-full max-w-6xl flex-1 overflow-x-hidden pb-28 lg:pb-8">
          {pwaUpdateFn && (
            <div className="mx-3 mt-3 flex items-center justify-between gap-3 rounded-xl border border-brand bg-brandSoft px-4 py-2.5 sm:mx-5">
              <p className="text-sm font-medium text-brandText">New app update is ready.</p>
              <button
                type="button"
                onClick={() => pwaUpdateFn()}
                className="rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white transition hover:opacity-90"
              >
                Tap to refresh
              </button>
            </div>
          )}
          {actionError && (
            <div className="mx-3 mt-3 flex items-center justify-between rounded-xl border border-negative/50 bg-negative/10 px-4 py-3 sm:mx-5">
              <p className="text-sm text-negative">{actionError}</p>
              <button className="text-negative" onClick={() => setActionError(null)} aria-label="Dismiss"><X size={18} /></button>
            </div>
          )}

          {showEntry ? (
            <ExpenseForm
              members={activeMembers}
              currentUserId={state.currentUserId}
              awayMemberIds={group?.awayMemberIds ?? []}
              pastExpenses={expenses}
              editingExpense={editingExpense}
              expenseCategories={state.expenseCategories}
              onCancelEdit={() => { setEditingExpense(null); setShowEntry(false); }}
              onSubmit={saveExpense}
              saving={saving}
            />
          ) : (
            <>
              <AppHeader
                groupName={group?.name ?? 'Group'}
                totalExpense={totalExpense}
                periodMode={periodMode}
                periodLabel={formatPeriodLabel(periodMode, periodAnchor)}
                searchOpen={searchOpen}
                searchTerm={searchTerm}
                categoryFilter={categoryFilter}
                periodFilterOpen={periodFilterOpen}
                activeGroupId={group?.id ?? ''}
                groups={state.groups}
                onGroupChange={state.setActiveGroup}
                onPrevPeriod={() => setPeriodAnchor((current) => shiftPeriod(periodMode, current, -1))}
                onNextPeriod={() => setPeriodAnchor((current) => shiftPeriod(periodMode, current, 1))}
                onToggleSearch={() => setSearchOpen((open) => !open)}
                onSearchChange={setSearchTerm}
                onClearCategoryFilter={() => setCategoryFilter(null)}
                onPeriodModeChange={changePeriodMode}
                onTogglePeriodFilter={() => setPeriodFilterOpen((open) => !open)}
                onClosePeriodFilter={() => setPeriodFilterOpen(false)}
                onMenu={() => setDrawerOpen(true)}
                theme={theme}
                onToggleTheme={toggleTheme}
                onRefresh={handleRefresh}
                refreshing={refreshing}
                showGroupSelect={state.groups.length > 1}
                apiConnected={state.apiConnected}
              />

              <section className="px-3 pt-6 sm:px-5 sm:pt-8 lg:px-8">
                {activeTab === 'records' && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {([
                          { id: 'all', label: 'All' },
                          { id: 'paid_by_me', label: 'Paid by Me' },
                          { id: 'my_share', label: 'My Share' }
                        ] as const).map((chip) => (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setOwnerFilter(chip.id)}
                            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                              ownerFilter === chip.id
                                ? 'border-brand bg-brandSoft text-brandText'
                                : 'border-lineStrong bg-surface text-inkMuted hover:text-ink'
                            }`}
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                      {prevPeriodTotal > 0 && (
                        <span className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-inkMuted">
                          {totalExpense <= prevPeriodTotal
                            ? `${currency.format(prevPeriodTotal - totalExpense)} less than prev ${periodMode.replace('ly', '')}`
                            : `${currency.format(totalExpense - prevPeriodTotal)} more than prev ${periodMode.replace('ly', '')}`}
                        </span>
                      )}
                    </div>
                    {isPeriodLocked && (
                      <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-300">
                        <Lock size={14} /> This period is locked by Admin. Expenses cannot be added, edited, or deleted.
                      </div>
                    )}
                    <SettlementSummary
                      balances={balances}
                      members={state.members}
                      periodMode={periodMode}
                      totalExpense={totalExpense}
                    />
                    <ExpenseTimeline
                      expenses={visibleExpenses}
                      members={state.members}
                      canManage={Boolean(state.currentUser) && !isPeriodLocked}
                      shareForMemberId={ownerFilter === 'my_share' ? state.currentUser?.id : undefined}
                      onDelete={handleDeleteWithUndo}
                      onDuplicate={(id) => runAction(() => state.duplicateExpense(id))}
                      onEdit={openEntry}
                    />
                  </div>
                )}

                {activeTab === 'analysis' && (
                  selectedMemberId ? (
                    <MemberHistory
                      memberId={selectedMemberId}
                      memberName={memberName(state.members, selectedMemberId)}
                      expenses={periodExpenses}
                      members={state.members}
                      periodMode={periodMode}
                      expenseCategories={state.expenseCategories}
                      onBack={() => setSelectedMemberId(null)}
                    />
                  ) : (
                    <div className="space-y-7 lg:grid lg:grid-cols-2 lg:gap-8 lg:space-y-0">
                      <Suspense fallback={<p className="rounded-lg border-2 border-line p-5 text-center text-xl text-inkMuted">Loading analysis...</p>}>
                        <Analytics expenses={periodExpenses} members={state.members} balances={balances} />
                      </Suspense>
                      <div className="space-y-6">
                        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
                          <p className="text-xs font-semibold uppercase tracking-wide text-inkMuted">Your Share This Month</p>
                          <p className="mt-1 text-2xl font-bold text-brandText">{currency.format(personalMonthlyCost)}</p>
                          <p className="mt-1 text-xs text-inkMuted">Total personal consumption across {group?.name ?? 'this room'} this month.</p>
                        </div>
                        <AccountAnalysis
                          balances={balances}
                          members={state.members}
                          onMemberClick={setSelectedMemberId}
                        />
                      </div>
                    </div>
                  )
                )}

                {activeTab === 'budgets' && (
                  <BudgetSettlements
                    groupName={group?.name ?? 'Group'}
                    settlements={settlements}
                    allTimeUnsettled={allTimeUnsettled}
                    periodExpenses={periodExpenses}
                    balances={balances}
                    members={state.members}
                    totalExpense={totalExpense}
                    periodMode={periodMode}
                    periodLabel={formatPeriodLabel(periodMode, periodAnchor)}
                    periodKey={periodKey}
                    settlementMode={settlementMode}
                    budgetLimit={budgetLimit}
                    saving={saving}
                    currentUserId={state.currentUser?.id ?? ''}
                    isAdmin={userIsAdmin}
                    isPeriodLocked={isPeriodLocked}
                    settlementRecords={state.settlementRecords.filter((record) => record.groupId === (group?.id ?? '') && record.periodKey === periodKey)}
                    settlementHistory={groupActivityLogs.filter((log) => log.entity === 'settlement')}
                    onSettlementModeChange={setSettlementMode}
                    onToggleLock={() => runAction(() => state.toggleGroupLock(periodKey, !isPeriodLocked))}
                    onPartial={(from, to, amount) => runAction(() => state.markSettlementPartial(from, to, amount, periodKey))}
                    onSettle={(from, to, amount) => runAction(() => state.markSettlementSettled(from, to, amount, periodKey))}
                    onUndo={(recordId) => runAction(() => state.undoSettlement(recordId))}
                    onUpdateUpi={(memberId, upiId) => runAction(() => state.updateMemberUpi(memberId, upiId))}
                  />
                )}

                {activeTab === 'accounts' && (
                  <AccountsScreen
                    balances={balances}
                    members={state.members}
                    activeMemberIds={group?.members ?? []}
                    groupAdminIds={group?.adminIds ?? []}
                    awayMemberIds={group?.awayMemberIds ?? []}
                    isAdmin={userIsAdmin}
                    isSuperAdmin={userIsSuperAdmin}
                    currentUserId={state.currentUserId}
                    saving={saving}
                    onAdd={() => setAccountDialogOpen(true)}
                    onCreateGroup={() => setGroupDialogOpen(true)}
                    onRemove={(id) => runAction(() => state.removeMember(id))}
                    onToggleRoomAdmin={(memberId, isRoomAdmin) => runAction(() => state.toggleGroupAdmin(memberId, isRoomAdmin))}
                    onToggleAway={(memberId, away) => runAction(() => state.toggleMemberAway(memberId, away))}
                    onUpdateUpi={(memberId, upiId) => runAction(() => state.updateMemberUpi(memberId, upiId))}
                    onUpdatePassword={(memberId, password) => runAction(() => state.updateMemberPassword(memberId, password))}
                  />
                )}

                {activeTab === 'categories' && (
                  <CategoriesScreen
                    categoryTotals={categoryTotals}
                    expenses={periodExpenses}
                    members={state.members}
                    expenseCategories={state.expenseCategories}
                    newCategoryName={newCategoryName}
                    onNewCategoryName={setNewCategoryName}
                    onAddCategory={() =>
                      runAction(async () => {
                        const name = newCategoryName.trim();
                        if (!name) return;
                        await state.addCategory(name, 'expense');
                        setNewCategoryName('');
                      })
                    }
                    onCategoryClick={filterByCategory}
                    onUpdateCategory={(oldName, newName) => runAction(() => state.updateCategory(oldName, newName))}
                    onDeleteCategory={(name) => runAction(() => state.deleteCategory(name))}
                    saving={saving}
                    onAddExpense={() => openEntry()}
                  />
                )}

                {activeTab === 'reports' && (
                  <ReportsScreen
                    expenses={periodExpenses}
                    members={activeMembers}
                    periodMode={periodMode}
                    periodLabel={formatPeriodLabel(periodMode, periodAnchor)}
                    reportType={reportType}
                    selectedMemberId={reportMemberId}
                    onPeriodModeChange={changePeriodMode}
                    onReportTypeChange={setReportType}
                    onMemberChange={setReportMemberId}
                  />
                )}
              </section>

              {drawerOpen && (
                <SideDrawer
                  notifications={state.notifications}
                  activityLogs={groupActivityLogs}
                  members={state.members}
                  theme={theme}
                  onToggleTheme={toggleTheme}
                  accent={accent}
                  onSetAccent={setAccent}
                  onClose={() => setDrawerOpen(false)}
                />
              )}

              {accountDialogOpen && (
                <Modal title="ADD NEW MEMBER" onClose={() => { setAccountDialogOpen(false); setNewMemberPassword(''); setNewMemberUpiId(''); }}>
                  <div className="space-y-4">
                    <input
                      className="my-input w-full"
                      placeholder="Member name"
                      value={newMemberName}
                      onChange={(event) => setNewMemberName(event.target.value)}
                    />
                    <input
                      type="password"
                      className="my-input w-full"
                      placeholder="Set password for member"
                      value={newMemberPassword}
                      onChange={(event) => setNewMemberPassword(event.target.value)}
                    />
                    <input
                      type="text"
                      className="my-input w-full"
                      placeholder="UPI ID (optional, e.g. name@okicici)"
                      value={newMemberUpiId}
                      onChange={(event) => setNewMemberUpiId(event.target.value)}
                    />
                    <p className="text-xs text-inkMuted">
                      {newMemberName.trim()
                        ? `Username: ${nameToUsername(newMemberName.trim()) || '(invalid name)'}`
                        : 'Username will be the name without spaces, lowercase (e.g. Hari Prasath → hariprasath).'}
                    </p>
                    <button
                      className="my-btn w-full py-4 text-2xl"
                      disabled={saving}
                      onClick={() =>
                        runAction(async () => {
                          const name = newMemberName.trim();
                          const password = newMemberPassword.trim();
                          if (!name || !password) return;
                          await state.addMember(name, password, undefined, newMemberUpiId.trim() || undefined);
                          setNewMemberName('');
                          setNewMemberPassword('');
                          setNewMemberUpiId('');
                          setAccountDialogOpen(false);
                        })
                      }
                    >
                      {saving ? 'SAVING...' : 'SAVE MEMBER'}
                    </button>
                  </div>
                </Modal>
              )}

              {groupDialogOpen && userIsSuperAdmin && (
                <Modal title="CREATE NEW ROOM" onClose={() => { setGroupDialogOpen(false); setNewGroupName(''); setNewGroupDescription(''); setNewGroupBudget('5000'); }}>
                  <div className="space-y-4">
                    <input
                      className="my-input w-full"
                      placeholder="Room name (e.g. Senior Room)"
                      value={newGroupName}
                      onChange={(event) => setNewGroupName(event.target.value)}
                      autoFocus
                    />
                    <input
                      className="my-input w-full"
                      placeholder="Description (optional)"
                      value={newGroupDescription}
                      onChange={(event) => setNewGroupDescription(event.target.value)}
                    />
                    <input
                      type="number"
                      min="1"
                      className="my-input w-full"
                      placeholder="Weekly budget limit (₹)"
                      value={newGroupBudget}
                      onChange={(event) => setNewGroupBudget(event.target.value)}
                    />
                    <p className="text-xs text-inkMuted">
                      After creating the room, add their roommates and assign one member as Room Admin.
                    </p>
                    <button
                      className="my-btn w-full py-4 text-2xl"
                      disabled={saving || !newGroupName.trim()}
                      onClick={() =>
                        runAction(async () => {
                          const name = newGroupName.trim();
                          if (!name) return;
                          await state.createGroup(name, newGroupDescription.trim() || undefined, Number(newGroupBudget) || 5000);
                          setNewGroupName('');
                          setNewGroupDescription('');
                          setNewGroupBudget('5000');
                          setGroupDialogOpen(false);
                          setActiveTab('accounts');
                        })
                      }
                    >
                      {saving ? 'CREATING...' : 'CREATE ROOM'}
                    </button>
                  </div>
                </Modal>
              )}
            </>
          )}
        </main>

        {undoDeletedExpense && (
          <div className="fixed bottom-24 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-lineStrong bg-surface px-4 py-2.5 shadow-xl lg:bottom-8">
            <span className="text-sm text-ink">Deleted &ldquo;{undoDeletedExpense.title}&rdquo;</span>
            <button
              type="button"
              onClick={handleUndoDelete}
              className="rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white transition hover:opacity-90"
            >
              Undo
            </button>
          </div>
        )}

        {!showEntry && (
          <>
            {!isPeriodLocked && (
              <button
                className="fixed bottom-24 right-5 z-20 grid size-14 place-items-center rounded-full bg-brand text-3xl font-bold leading-none text-white shadow-lg transition hover:opacity-90 sm:bottom-28 sm:right-8 sm:size-16 lg:bottom-8 lg:right-8"
                onClick={() => openEntry()}
                aria-label="Add expense"
              >
                +
              </button>
            )}
            <BottomNav activeTab={activeTab} onChange={setActiveTab} />
          </>
        )}
      </div>
    </div>
  );
}

function AccountAnalysis({
  balances,
  members,
  onMemberClick
}: {
  balances: ReturnType<typeof selectBalancesForExpenses>;
  members: ReturnType<typeof useSplitNestStore.getState>['members'];
  onMemberClick: (memberId: string) => void;
}) {
  return (
    <section className="space-y-5">
      <MyMoneyTitle>PER-PERSON BREAKDOWN</MyMoneyTitle>
      <p className="text-sm text-inkMuted">Tap a member to view their expense history (daily or weekly).</p>
      <div className="divide-y divide-line border-y border-line">
        {balances.map((balance) => {
          const owes = balance.balance < -0.009;
          const receives = balance.balance > 0.009;
          return (
            <button
              key={balance.memberId}
              type="button"
              className="flex w-full items-center gap-4 py-4 text-left transition hover:bg-surface/50"
              onClick={() => onMemberClick(balance.memberId)}
            >
              <MoneyIcon />
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[clamp(1.2rem,5vw,1.5rem)] font-semibold">{memberName(members, balance.memberId)}</h3>
                <p className="mt-2 text-sm text-inkMuted">
                  Paid <span className="font-semibold text-positive">{currency.format(balance.paid)}</span>
                  {' · '}Share <span className="font-semibold text-ink">{currency.format(balance.consumed)}</span>
                </p>
                <p className="mt-1 text-[clamp(1rem,4.5vw,1.25rem)] font-semibold">
                  {owes && <>Owes <span className="text-negative">{currency.format(Math.abs(balance.balance))}</span></>}
                  {receives && <>Receives <span className="text-positive">{currency.format(balance.balance)}</span></>}
                  {!owes && !receives && <span className="text-positive">All settled</span>}
                </p>
              </div>
              <ChevronRight className="shrink-0 text-inkMuted" size={24} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

const buildUpiUrl = (scheme: string, upiId: string, payeeName: string, amount: number, note: string) => {
  const roundedAmount = Math.max(1, Math.round(amount));
  const query = [
    `pa=${encodeURIComponent(upiId.trim())}`,
    `pn=${encodeURIComponent(payeeName)}`,
    `am=${roundedAmount}`,
    'cu=INR',
    `tn=${encodeURIComponent(note)}`
  ].join('&');
  return `${scheme}?${query}`;
};

const paymentApps = [
  { id: 'gpay', label: 'Google Pay', scheme: 'tez://upi/pay' },
  { id: 'phonepe', label: 'PhonePe', scheme: 'phonepe://pay' },
  { id: 'paytm', label: 'Paytm', scheme: 'paytmmp://pay' },
  { id: 'upi', label: 'Other UPI App', scheme: 'upi://pay' }
] as const;

function BudgetSettlements({
  groupName, settlements, allTimeUnsettled, periodExpenses, balances, members, totalExpense, periodMode, periodLabel, periodKey, settlementMode, saving, currentUserId, isAdmin, isPeriodLocked,
  settlementRecords, onSettlementModeChange, onToggleLock, onSettle, onPartial, onUndo, settlementHistory
}: {
  groupName: string;
  settlements: ReturnType<typeof selectSettlementsForExpenses>;
  allTimeUnsettled: ReturnType<typeof selectAllTimeUnsettled>;
  periodExpenses: Expense[];
  balances: ReturnType<typeof selectBalancesForExpenses>;
  members: ReturnType<typeof useSplitNestStore.getState>['members'];
  totalExpense: number; periodMode: PeriodMode; periodLabel: string; periodKey: string; budgetLimit: number; saving: boolean; currentUserId: string; isAdmin: boolean; isPeriodLocked: boolean;
  settlementMode: SettlementMode; onSettlementModeChange: (mode: SettlementMode) => void;
  settlementRecords: ReturnType<typeof useSplitNestStore.getState>['settlementRecords'];
  onToggleLock: () => Promise<void> | void;
  onSettle: (from: string, to: string, amount: number) => Promise<void> | void; onPartial: (from: string, to: string, amount: number) => Promise<void> | void;
  onUndo: (recordId: string) => void;
  onUpdateUpi?: (memberId: string, upiId: string) => Promise<void> | void;
  settlementHistory: ReturnType<typeof useSplitNestStore.getState>['activityLogs'];
}) {
  const currentPeriodHistory = settlementHistory.filter((log) => log.action.includes(periodKey));
  const [partialKey, setPartialKey] = useState<string | null>(null);
  const [partialInput, setPartialInput] = useState('');
  const [settleTarget, setSettleTarget] = useState<{ from: string; to: string; amount: number; isPartial: boolean } | null>(null);
  const [redirectedApp, setRedirectedApp] = useState<string | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [showAllTimeUnsettled, setShowAllTimeUnsettled] = useState(false);
  const [inspectTarget, setInspectTarget] = useState<{ from: string; to: string; amount: number } | null>(null);

  const nextToPayMember = useMemo(() => {
    const sorted = [...balances].sort((a, b) => a.balance - b.balance);
    return sorted[0] && sorted[0].balance < -0.009 ? sorted[0] : null;
  }, [balances]);

  const buildChatSummary = () => {
    const modeTitle = settlementMode === 'simplified' ? 'Optimized (Fewest Transfers)' : 'Relationship (Direct)';
    const lines: string[] = [
      `*${groupName} — ${periodLabel}*`,
      `Total Spent: ${currency.format(totalExpense)}`,
      '',
      '*Per-Person Breakdown:*',
      ...balances.map(
        (b) => `• ${memberName(members, b.memberId)}: Paid ${currency.format(b.paid)} | Share ${currency.format(b.consumed)}`
      ),
      '',
      `*Settlements (${modeTitle}):*`
    ];
    if (settlements.length === 0) {
      lines.push('All settled for this period!');
    } else {
      for (const s of settlements) {
        lines.push(`• ${memberName(members, s.from)} -> ${memberName(members, s.to)}: ${currency.format(s.amount)}`);
      }
      if (settlementMode === 'simplified') {
        lines.push(
          '',
          'Note: Optimized cancels out middlemen to reduce transfers (e.g., if A owes B ₹100 and B owes C ₹100, A pays C ₹100 directly). Everyone\'s final balance stays the same.'
        );
      }
    }
    return lines.join('\n');
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildChatSummary());
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const openSettleModal = (from: string, to: string, amount: number, isPartial = false) => {
    setSettleTarget({ from, to, amount, isPartial });
    setRedirectedApp(null);
    setCopiedUpi(false);
  };

  const closeSettleModal = () => {
    setSettleTarget(null);
    setRedirectedApp(null);
    setCopiedUpi(false);
  };

  const openPartial = (key: string, amount: number) => {
    setPartialKey(key);
    setPartialInput(String(Math.round((amount / 2) * 100) / 100));
  };

  const closePartial = () => {
    setPartialKey(null);
    setPartialInput('');
  };

  const submitPartial = (from: string, to: string, fullAmount: number) => {
    const parsed = Math.round(Number(partialInput) * 100) / 100;
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > fullAmount) return;
    openSettleModal(from, to, parsed, parsed < fullAmount);
  };

  return (
    <section className="space-y-6 lg:max-w-3xl">
      <SettlementSummary balances={balances} members={members} periodMode={periodMode} totalExpense={totalExpense} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MyMoneyTitle>SETTLEMENT DETAILS</MyMoneyTitle>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAllTimeUnsettled((prev) => !prev)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              showAllTimeUnsettled
                ? 'border-brand bg-brandSoft text-brandText'
                : 'border-lineStrong bg-surface text-inkMuted hover:border-brand hover:text-ink'
            }`}
          >
            {showAllTimeUnsettled ? 'Hide All-Time Unsettled' : 'All-Time Unsettled'}
          </button>
          {isAdmin && (
            <button
              type="button"
              disabled={saving}
              onClick={onToggleLock}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isPeriodLocked
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-lineStrong bg-surface text-inkMuted hover:border-brand hover:text-ink'
              }`}
            >
              {isPeriodLocked ? <Unlock size={14} /> : <Lock size={14} />}
              {isPeriodLocked ? 'Unlock Week' : 'Lock Week'}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopySummary}
            className="flex items-center gap-1.5 rounded-xl border border-lineStrong bg-surface px-3.5 py-2 text-sm font-semibold text-ink transition hover:border-brand hover:bg-brandSoft hover:text-brandText"
          >
            {copiedSummary ? <Check size={16} className="text-positive" /> : <Copy size={16} />}
            {copiedSummary ? 'Copied!' : 'Copy Summary'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(buildChatSummary())}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-xl border border-brand bg-brandSoft px-3.5 py-2 text-sm font-semibold text-brandText transition hover:bg-brand hover:text-white"
          >
            <MessageCircle size={16} />
            WhatsApp
          </a>
        </div>
      </div>

      {isPeriodLocked && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-300">
          <Lock size={14} /> This period is locked by Admin. Settlements cannot be modified until unlocked.
        </div>
      )}

      {showAllTimeUnsettled && (
        <div className="rounded-xl border-2 border-brand/40 bg-surface p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-bold uppercase tracking-wide text-brandText">All-Time Unsettled Carry-Forward</h3>
            <span className="text-xs text-inkMuted">Across all weeks</span>
          </div>
          {allTimeUnsettled.length === 0 ? (
            <p className="text-sm text-positive">No pending carry-forward dues across all weeks!</p>
          ) : (
            <div className="space-y-2">
              {allTimeUnsettled.map((s) => (
                <div key={`all-${s.from}-${s.to}`} className="flex items-center justify-between rounded-lg border border-line bg-surface2/60 px-3 py-2 text-sm">
                  <span>
                    <span className="font-semibold text-ink">{memberName(members, s.from)}</span> →{' '}
                    <span className="font-semibold text-ink">{memberName(members, s.to)}</span>
                  </span>
                  <span className="font-bold text-negative">{currency.format(s.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {nextToPayMember && (
        <div className="flex items-center justify-between rounded-xl border border-line bg-surface2/60 px-4 py-2.5 text-sm">
          <span className="text-inkMuted">
            Whose turn to pay next?{' '}
            <span className="font-semibold text-ink">{memberName(members, nextToPayMember.memberId)}</span>
          </span>
          <span className="font-semibold text-negative">Owes {currency.format(Math.abs(nextToPayMember.balance))}</span>
        </div>
      )}
      <div className="rounded-xl border-2 border-line bg-surface p-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            className={`rounded-lg border-2 px-3 py-3 text-sm font-semibold transition ${
              settlementMode === 'simplified' ? 'border-brand bg-brandSoft text-brandText' : 'border-line text-inkMuted'
            }`}
            onClick={() => onSettlementModeChange('simplified')}
          >
            Optimized (Recommended)
          </button>
          <button
            className={`rounded-lg border-2 px-3 py-3 text-sm font-semibold transition ${
              settlementMode === 'relationship' ? 'border-brand bg-brandSoft text-brandText' : 'border-line text-inkMuted'
            }`}
            onClick={() => onSettlementModeChange('relationship')}
          >
            Relationship
          </button>
        </div>
        {settlementMode === 'simplified' ? (
          <div className="mt-3 space-y-2 rounded-lg border border-line bg-surface2/60 p-3 text-sm text-inkMuted">
            <p>
              <span className="font-semibold text-ink">How Optimized works:</span> Combines everyone&apos;s net balances into the fewest total UPI transfers so roommates don&apos;t have to send multiple small payments.
            </p>
            <p className="text-xs leading-relaxed">
              <span className="font-semibold text-ink">Example:</span> Suppose <span className="font-medium text-ink">A owes B ₹100</span> and <span className="font-medium text-ink">B owes C ₹100</span>. Relationship shows 2 transfers (A → B ₹100, B → C ₹100), whereas <span className="font-medium text-brandText">Optimized</span> cancels out the middleman and shows just 1 transfer: <span className="font-medium text-ink">A → C ₹100</span>. Everyone&apos;s final balance is identical!
            </p>
          </div>
        ) : (
          <p className="mt-3 rounded-lg border border-line bg-surface2/60 p-3 text-sm text-inkMuted">
            <span className="font-semibold text-ink">How Relationship works:</span> Shows direct expense-by-expense payback between two people based on who paid for whose share. Best when you want to see individual bill-level debts.
          </p>
        )}
      </div>
      <div className="space-y-4">
        {settlements.length === 0 && <p className="text-2xl">Everyone is settled.</p>}
        {settlements.map((settlement) => {
          const cardKey = `${settlement.from}-${settlement.to}`;
          const canSettle = isAdmin || currentUserId === settlement.from;
          const isEditingPartial = canSettle && partialKey === cardKey;
          const parsedAmount = Math.round(Number(partialInput) * 100) / 100;
          const isValidPartial = Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedAmount <= settlement.amount;
          const remainingBalance = isValidPartial
            ? Math.max(0, Math.round((settlement.amount - parsedAmount) * 100) / 100)
            : settlement.amount;

          return (
            <article key={cardKey} className="rounded-xl border-2 border-lineStrong bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[clamp(1.1rem,5vw,1.5rem)]">
                  {memberName(members, settlement.from)} owes {memberName(members, settlement.to)}
                </p>
                <button
                  type="button"
                  onClick={() => setInspectTarget({ from: settlement.from, to: settlement.to, amount: settlement.amount })}
                  className="shrink-0 rounded-lg border border-lineStrong px-2.5 py-1 text-xs font-semibold text-inkMuted transition hover:border-brand hover:text-brandText"
                >
                  Inspect Bills
                </button>
              </div>
              <p className="my-3 text-[clamp(1.8rem,8vw,2.25rem)] font-semibold text-negative">{currency.format(settlement.amount)}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:text-sm">
                <button
                  className="my-btn"
                  disabled={saving || isPeriodLocked || !canSettle}
                  title={!canSettle ? `Only ${memberName(members, settlement.from)} or Admin can settle` : undefined}
                  onClick={() => openSettleModal(settlement.from, settlement.to, settlement.amount)}
                >
                  SETTLED
                </button>
                <button
                  className={`my-btn ${isEditingPartial ? 'border-brand bg-brandSoft text-brandText' : ''}`}
                  disabled={saving || isPeriodLocked || !canSettle}
                  title={!canSettle ? `Only ${memberName(members, settlement.from)} or Admin can settle` : undefined}
                  onClick={() => (isEditingPartial ? closePartial() : openPartial(cardKey, settlement.amount))}
                >
                  PARTIAL
                </button>
              </div>
  
              {isEditingPartial && (
                <div className="mt-3 space-y-3 rounded-xl border border-line bg-surface2/60 p-3.5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <label className="text-sm font-medium text-inkMuted sm:shrink-0">
                      Amount paid (max {currency.format(settlement.amount)}):
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      max={settlement.amount}
                      step="0.01"
                      inputMode="decimal"
                      className="my-input min-h-10 flex-1 py-1.5 text-base"
                      placeholder="Enter partial amount"
                      value={partialInput}
                      onChange={(event) => setPartialInput(event.target.value)}
                      autoFocus
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <p className="text-inkMuted">
                      Remaining balance:{' '}
                      <span className={`font-semibold ${remainingBalance === 0 ? 'text-positive' : 'text-negative'}`}>
                        {currency.format(remainingBalance)}
                      </span>
                    </p>
                    <div className="flex items-center gap-2">
                      <button type="button" className="my-btn px-3 py-1.5 text-xs" onClick={closePartial}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="my-btn-primary px-3.5 py-1.5 text-xs"
                        disabled={saving || !isValidPartial}
                        onClick={() => submitPartial(settlement.from, settlement.to, settlement.amount)}
                      >
                        {saving ? 'Saving...' : `Pay ${isValidPartial ? currency.format(parsedAmount) : ''}`}
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-inkMuted">
                    Some UPI apps (e.g. GPay/PhonePe) block browser redirects to personal UPI IDs with a &ldquo;bank limit&rdquo; error. If that happens, tap <span className="font-semibold text-ink">Copy UPI</span> above and pay directly inside your UPI app.
                  </p>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {settlementRecords.length > 0 && (
        <div className="rounded-xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <h3 className="mb-3 text-lg font-bold text-ink">Recorded Settlements</h3>
          <div className="divide-y divide-line">
            {settlementRecords.map((record, index) => (
              <div key={record.id ?? `${record.from}-${record.to}-${index}`} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="text-sm font-semibold text-ink sm:text-base">
                    {memberName(members, record.from)} → {memberName(members, record.to)}
                  </p>
                  <p className="mt-0.5 text-xs text-inkMuted">
                    <span className="font-semibold text-positive">{currency.format(record.amount)}</span>
                    {' · '}
                    <span className="uppercase">{record.status}</span>
                  </p>
                </div>
                {isAdmin && record.id && (
                  <button
                    type="button"
                    className="my-btn flex items-center gap-1.5 border-negative/40 px-3 py-1.5 text-xs text-negative hover:border-negative hover:bg-negative/10 hover:text-negative"
                    disabled={saving}
                    onClick={() => onUndo(record.id!)}
                  >
                    <Undo2 size={14} />
                    Undo
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {currentPeriodHistory.length > 0 && (
        <div className="rounded-xl border-2 border-line bg-surface p-5">
          <h3 className="mb-4 text-2xl font-semibold">Settlement History</h3>
          <div className="space-y-3">
            {currentPeriodHistory.slice(0, 8).map((log) => (
              <p key={log.id} className="border-b border-line pb-3 text-sm text-inkMuted last:border-b-0 last:pb-0">
                <span className="font-semibold text-ink">{memberName(members, log.userId)}</span> {log.action.replace(` for ${periodKey}`, '')}
              </p>
            ))}
          </div>
        </div>
      )}
      {inspectTarget && (
        <Modal
          title="CONTRIBUTING BILLS"
          onClose={() => setInspectTarget(null)}
        >
          <div className="space-y-3">
            <p className="text-sm text-inkMuted">
              Bills involving <span className="font-semibold text-ink">{memberName(members, inspectTarget.from)}</span> and{' '}
              <span className="font-semibold text-ink">{memberName(members, inspectTarget.to)}</span> in this period:
            </p>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {(() => {
                const relevant = periodExpenses.filter(
                  (e) =>
                    (e.paidBy === inspectTarget.to && e.participants.some((p) => p.memberId === inspectTarget.from && p.share > 0)) ||
                    (e.paidBy === inspectTarget.from && e.participants.some((p) => p.memberId === inspectTarget.to && p.share > 0))
                );
                if (relevant.length === 0) {
                  return <p className="text-sm text-inkMuted">Combined via Optimized balance simplification across other members.</p>;
                }
                return relevant.map((e) => {
                  const debtorShare = e.participants.find((p) => p.memberId === inspectTarget.from)?.share ?? 0;
                  return (
                    <div key={e.id} className="flex items-center justify-between rounded-lg border border-line bg-surface2/50 px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{e.title || e.category}</p>
                        <p className="text-xs text-inkMuted">
                          {e.date} · Paid by {memberName(members, e.paidBy)}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-ink">
                        {debtorShare > 0 ? currency.format(debtorShare) : currency.format(e.amount)}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </Modal>
      )}

      {settleTarget && (() => {
        const recipient = members.find((m) => m.id === settleTarget.to);
        const recipientName = memberName(members, settleTarget.to);
        const payerName = memberName(members, settleTarget.from);
        const savedUpi = (recipient?.upiId ?? '').trim();

        return (
          <Modal title={settleTarget.isPartial ? 'PAY & PARTIAL SETTLE' : 'PAY & SETTLE'} onClose={closeSettleModal}>
            <div className="space-y-4">
              <div className="rounded-xl border border-line bg-surface2/60 p-4 text-center">
                <p className="text-sm text-inkMuted">
                  <span className="font-semibold text-ink">{payerName}</span> pays{' '}
                  <span className="font-semibold text-ink">{recipientName}</span>
                </p>
                <p className="mt-1 text-3xl font-bold text-negative">{currency.format(settleTarget.amount)}</p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-inkMuted">
                  {recipientName}&apos;s UPI ID
                </p>
                {savedUpi ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-lineStrong bg-surface2/50 px-3.5 py-2.5">
                    <p className="min-w-0 truncate text-sm font-semibold text-ink">{savedUpi}</p>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(savedUpi);
                        setCopiedUpi(true);
                        setRedirectedApp((prev) => prev ?? 'manual');
                      }}
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-lineStrong bg-surface px-2.5 py-1 text-xs font-semibold text-brandText transition hover:border-brand hover:bg-brandSoft"
                    >
                      {copiedUpi ? <Check size={13} /> : <Copy size={13} />}
                      {copiedUpi ? 'Copied' : 'Copy UPI'}
                    </button>
                  </div>
                ) : (
                  <p className="rounded-xl border border-negative/40 bg-negative/10 px-3.5 py-2.5 text-xs text-negative">
                    No UPI ID saved for {recipientName}. Admin must add their UPI ID in the Accounts tab before settling.
                  </p>
                )}
              </div>

              {savedUpi && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-inkMuted">
                    1. Redirect to payment app
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {paymentApps.map((app) => (
                      <a
                        key={app.id}
                        href={buildUpiUrl(
                          app.scheme,
                          savedUpi,
                          recipientName,
                          settleTarget.amount,
                          `SplitNest settlement (${periodKey})`
                        )}
                        className={`my-btn flex items-center justify-center py-2.5 text-center text-sm ${
                          redirectedApp === app.id ? 'border-brand bg-brandSoft text-brandText' : ''
                        }`}
                        onClick={() => setRedirectedApp(app.id)}
                      >
                        {app.label}
                      </a>
                    ))}
                  </div>
                  <p className="text-[11px] leading-relaxed text-inkMuted">
                    Some UPI apps (e.g. GPay/PhonePe) block browser redirects to personal UPI IDs with a &ldquo;bank limit&rdquo; error. If that happens, tap <span className="font-semibold text-ink">Copy UPI</span> above and pay directly inside your UPI app.
                  </p>
                </div>
              )}

              <div className="space-y-2 border-t border-line pt-3">
                {!redirectedApp && savedUpi && (
                  <p className="text-center text-xs text-inkMuted">
                    Select a payment app above to pay first, then mark as settled.
                  </p>
                )}
                {redirectedApp && (
                  <p className="text-center text-xs font-medium text-positive">
                    Payment app opened. Confirm below once your payment is complete.
                  </p>
                )}
                <button
                  type="button"
                  className="my-btn-primary w-full py-3 text-base"
                  disabled={saving || !savedUpi || !redirectedApp}
                  onClick={async () => {
                    if (settleTarget.isPartial) {
                      await onPartial(settleTarget.from, settleTarget.to, settleTarget.amount);
                      closePartial();
                    } else {
                      await onSettle(settleTarget.from, settleTarget.to, settleTarget.amount);
                    }
                    closeSettleModal();
                  }}
                >
                  {saving
                    ? 'Saving...'
                    : settleTarget.isPartial
                      ? `Confirm Partial Payment (${currency.format(settleTarget.amount)})`
                      : 'Mark as Settled'}
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}
    </section>
  );
}

function AccountsScreen({ balances, members, activeMemberIds, groupAdminIds, awayMemberIds, isAdmin, isSuperAdmin, currentUserId, saving, onAdd, onCreateGroup, onRemove, onToggleRoomAdmin, onToggleAway, onUpdateUpi, onUpdatePassword }: {
  balances: ReturnType<typeof selectBalancesForExpenses>; members: ReturnType<typeof useSplitNestStore.getState>['members'];
  activeMemberIds: string[]; groupAdminIds: string[]; awayMemberIds: string[]; isAdmin: boolean; isSuperAdmin: boolean; currentUserId: string; saving: boolean;
  onAdd: () => void; onCreateGroup: () => void; onRemove: (id: string) => void;
  onToggleRoomAdmin: (memberId: string, isRoomAdmin: boolean) => Promise<void> | void;
  onToggleAway: (memberId: string, away: boolean) => Promise<void> | void;
  onUpdateUpi: (memberId: string, upiId: string) => Promise<void> | void;
  onUpdatePassword: (memberId: string, password: string) => Promise<void> | void;
}) {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingUpiMemberId, setEditingUpiMemberId] = useState<string | null>(null);
  const [upiValue, setUpiValue] = useState('');
  const [editingPwdMemberId, setEditingPwdMemberId] = useState<string | null>(null);
  const [pwdValue, setPwdValue] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const roomAdmins = members.filter((m) => m.role === 'admin' || groupAdminIds.includes(m.id));
  const activeBalances = balances.filter((balance) => activeMemberIds.includes(balance.memberId));

  const startEditUpi = (memberId: string, currentUpi = '') => {
    setEditingUpiMemberId(memberId);
    setUpiValue(currentUpi);
    setMenuOpenId(null);
  };

  const startEditPassword = (memberId: string) => {
    setEditingPwdMemberId(memberId);
    setPwdValue('');
    setShowPwd(false);
    setMenuOpenId(null);
  };

  return (
    <section className="lg:max-w-3xl">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-3xl font-bold">Roommates</h2>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={onCreateGroup}
            className="flex items-center gap-1.5 rounded-xl border border-lineStrong bg-surface px-3.5 py-2 text-sm font-semibold text-brandText transition hover:border-brand hover:bg-brandSoft"
          >
            <Plus size={16} /> Create Room
          </button>
        )}
      </div>
      <p className="mb-6 text-inkMuted">
        {roomAdmins.length > 0
          ? `${roomAdmins.map((m) => m.name).join(', ')} ${roomAdmins.length === 1 ? 'has' : 'have'} admin control for this room.`
          : 'Room admin can manage members, UPI IDs, and settlements.'}{' '}
        All members can add expenses.
      </p>
      {activeBalances.length === 0 && (
        <p className="mb-6 rounded-xl border border-line bg-surface p-5 text-center text-inkMuted">
          No members in this room yet. Click <span className="font-semibold text-ink">ADD MEMBER</span> below to add roommates.
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        {activeBalances.map((balance) => {
          const member = members.find((m) => m.id === balance.memberId);
          const owes = balance.balance < -0.009;
          const receives = balance.balance > 0.009;
          const isMemberSuperAdmin = member?.role === 'admin';
          const isMemberRoomAdmin = groupAdminIds.includes(balance.memberId);
          const isAway = awayMemberIds.includes(balance.memberId);
          const canRemove = isAdmin && !isMemberSuperAdmin && balance.memberId !== currentUserId;
          return (
            <article key={balance.memberId} className="relative flex items-center gap-5 rounded-xl border-2 border-line bg-surface p-4">
              <MoneyIcon />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-[clamp(1.2rem,5vw,1.5rem)] font-semibold">{memberName(members, balance.memberId)}</h3>
                  {isMemberSuperAdmin ? (
                    <span className="rounded bg-brandSoft px-2 py-0.5 text-xs font-bold text-brandText">ADMIN</span>
                  ) : isMemberRoomAdmin ? (
                    <span className="rounded bg-brandSoft px-2 py-0.5 text-xs font-bold text-brandText">ROOM ADMIN</span>
                  ) : null}
                  {isAway && (
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-400">AWAY</span>
                  )}
                </div>
                <p className="mt-2 text-sm text-inkMuted">
                  Paid: <span className="text-positive">{currency.format(balance.paid)}</span>
                  {' · '}Share: <span className="text-ink">{currency.format(balance.consumed)}</span>
                </p>
                <p className="mt-1 text-lg font-semibold">
                  {owes && <span className="text-negative">Pay {currency.format(Math.abs(balance.balance))}</span>}
                  {receives && <span className="text-positive">Get {currency.format(balance.balance)}</span>}
                  {!owes && !receives && <span className="text-positive">Settled</span>}
                </p>
                {member?.upiId ? (
                  <p className="mt-1 truncate text-xs text-inkMuted">UPI: <span className="font-medium text-ink">{member.upiId}</span></p>
                ) : isAdmin ? (
                  <p className="mt-1 text-xs text-inkSubtle">UPI ID not set</p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {isAdmin && (
                    <button
                      type="button"
                      className="rounded-lg border border-lineStrong px-2.5 py-1 text-xs font-semibold text-brandText transition hover:border-brand hover:bg-brandSoft"
                      onClick={() => startEditUpi(balance.memberId, member?.upiId ?? '')}
                    >
                      {member?.upiId ? 'Edit UPI ID' : 'Set UPI ID'}
                    </button>
                  )}
                  {(isAdmin || balance.memberId === currentUserId) && (
                    <button
                      type="button"
                      className="rounded-lg border border-lineStrong px-2.5 py-1 text-xs font-semibold text-inkMuted transition hover:border-brand hover:text-ink"
                      onClick={() => startEditPassword(balance.memberId)}
                    >
                      Change Password
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={saving}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        isAway
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                          : 'border-lineStrong text-inkMuted hover:border-brand hover:text-ink'
                      }`}
                      onClick={() => onToggleAway(balance.memberId, !isAway)}
                    >
                      {isAway ? 'Mark Back' : 'Mark Away'}
                    </button>
                  )}
                  {isSuperAdmin && !isMemberSuperAdmin && (
                    <button
                      type="button"
                      disabled={saving}
                      className="rounded-lg border border-lineStrong px-2.5 py-1 text-xs font-semibold text-brandText transition hover:border-brand hover:bg-brandSoft"
                      onClick={() => onToggleRoomAdmin(balance.memberId, !isMemberRoomAdmin)}
                    >
                      {isMemberRoomAdmin ? 'Remove Room Admin' : 'Make Room Admin'}
                    </button>
                  )}
                </div>
              </div>
              {canRemove && (
                <div className="relative">
                  <button
                    onClick={() => setMenuOpenId((current) => (current === balance.memberId ? null : balance.memberId))}
                    title="Member options"
                    aria-label="Member options"
                    aria-expanded={menuOpenId === balance.memberId}
                  >
                    <MoreHorizontal size={32} />
                  </button>
                  {menuOpenId === balance.memberId && (
                    <>
                      <button
                        className="fixed inset-0 z-10 cursor-default"
                        aria-label="Close menu"
                        onClick={() => setMenuOpenId(null)}
                      />
                      <div className="absolute right-0 top-full z-20 mt-1 min-w-[140px] overflow-hidden rounded-lg border-2 border-line bg-canvas shadow-lg">
                        <button
                          className="w-full px-4 py-3 text-left text-sm font-semibold text-negative transition hover:bg-negative/10"
                          onClick={() => {
                            setMenuOpenId(null);
                            onRemove(balance.memberId);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </>
                  )}
                  <p className="text-[11px] leading-relaxed text-inkMuted">
                    Some UPI apps (e.g. GPay/PhonePe) block browser redirects to personal UPI IDs with a &ldquo;bank limit&rdquo; error. If that happens, tap <span className="font-semibold text-ink">Copy UPI</span> above and pay directly inside your UPI app.
                  </p>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {isAdmin && (
        <button className="mx-auto mt-6 flex items-center gap-3 rounded-lg border-2 border-lineStrong px-5 py-3 text-[clamp(1.25rem,5.5vw,1.875rem)] font-semibold sm:px-8 sm:py-4" onClick={onAdd}>
          <Plus size={28} /> ADD MEMBER
        </button>
      )}
      {editingUpiMemberId && (
        <Modal title="UPDATE MEMBER UPI ID" onClose={() => { setEditingUpiMemberId(null); setUpiValue(''); }}>
          <div className="space-y-4">
            <p className="text-sm text-inkMuted">
              Member: <span className="font-semibold text-ink">{memberName(members, editingUpiMemberId)}</span>
            </p>
            <input
              type="text"
              className="my-input w-full"
              placeholder="e.g. name@okicici or 9876543210@ybl"
              value={upiValue}
              onChange={(event) => setUpiValue(event.target.value)}
              autoFocus
            />
            <button
              type="button"
              className="my-btn-primary w-full py-3 text-base"
              disabled={saving}
              onClick={async () => {
                await onUpdateUpi(editingUpiMemberId, upiValue.trim());
                setEditingUpiMemberId(null);
                setUpiValue('');
              }}
            >
              {saving ? 'Saving...' : 'Save UPI ID'}
            </button>
          </div>
        </Modal>
      )}
      {editingPwdMemberId && (
        <Modal title="CHANGE PASSWORD" onClose={() => { setEditingPwdMemberId(null); setPwdValue(''); setShowPwd(false); }}>
          <div className="space-y-4">
            <p className="text-sm text-inkMuted">
              Member: <span className="font-semibold text-ink">{memberName(members, editingPwdMemberId)}</span>
            </p>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                className="my-input w-full pr-11"
                placeholder="Enter new password (min 4 characters)"
                value={pwdValue}
                onChange={(event) => setPwdValue(event.target.value)}
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPwd((prev) => !prev)}
                aria-label={showPwd ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-inkMuted transition hover:text-ink"
              >
                {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <button
              type="button"
              className="my-btn-primary w-full py-3 text-base"
              disabled={saving || pwdValue.trim().length < 4}
              onClick={async () => {
                await onUpdatePassword(editingPwdMemberId, pwdValue.trim());
                setEditingPwdMemberId(null);
                setPwdValue('');
                setShowPwd(false);
              }}
            >
              {saving ? 'Saving...' : 'Save Password'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function CategoriesScreen({
  categoryTotals, expenses, members, expenseCategories, newCategoryName, onNewCategoryName, onAddCategory,
  onUpdateCategory, onDeleteCategory, onCategoryClick, onAddExpense, saving
}: {
  categoryTotals: { category: Category; amount: number }[]; expenses: Expense[];
  members: ReturnType<typeof useSplitNestStore.getState>['members']; expenseCategories: string[];
  newCategoryName: string; onNewCategoryName: (v: string) => void; onAddCategory: () => void;
  onUpdateCategory: (oldName: string, newName: string) => Promise<void> | void;
  onDeleteCategory: (name: string) => Promise<void> | void;
  onCategoryClick: (category: string) => void; onAddExpense: () => void; saving: boolean;
}) {
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const categoriesWithTotals = expenseCategories.map((category) => ({
    category,
    amount: categoryTotals.find((item) => item.category === category)?.amount ?? 0
  }));
  const keyCategoryCards = ['Food', 'Eggs', 'Milk']
    .map((category) => ({
      category,
      amount: categoryTotals.find((item) => item.category.toLowerCase() === category.toLowerCase())?.amount ?? 0
    }))
    .filter((entry) => expenseCategories.some((category) => category.toLowerCase() === entry.category.toLowerCase()) || entry.amount > 0);
  const categoryBreakdowns = categoriesWithTotals
    .filter((entry) => entry.amount > 0)
    .map((entry) => ({
      ...entry,
      people: members
        .map((member) => ({
          member,
          amount: expenses
            .filter((expense) => expense.category === entry.category && expense.paidBy === member.id)
            .reduce((sum, expense) => sum + expense.amount, 0)
        }))
        .filter(({ amount }) => amount > 0)
        .sort((a, b) => b.amount - a.amount)
    }));

  return (
    <section className="space-y-8">
      {keyCategoryCards.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {keyCategoryCards.map((entry) => (
            <div key={entry.category} className="rounded-lg border-2 border-line bg-surface p-4">
              <p className="text-sm font-semibold uppercase tracking-wide text-inkMuted">{entry.category}</p>
              <p className="mt-2 text-2xl font-bold text-negative">{currency.format(entry.amount)}</p>
            </div>
          ))}
        </div>
      )}

      {expenseCategories.length === 0 ? (
        <div className="rounded-xl border-2 border-lineStrong bg-surface p-6 text-center text-inkMuted">
          <p>No categories yet. Add your first category below to start tracking expenses.</p>
        </div>
      ) : (
        <div>
          <h2 className="border-b-2 border-line pb-3 text-3xl font-bold">Category Analysis</h2>
          <div className="mt-4 space-y-5">
            {categoryBreakdowns.length === 0 && (
              <p className="rounded-lg border-2 border-line p-5 text-center text-xl text-inkMuted">
                No category spending in this period.
              </p>
            )}
            {categoryBreakdowns.map((entry) => (
              <article key={entry.category} className="rounded-xl border-2 border-line bg-surface p-4">
                <button
                  type="button"
                  className="flex w-full items-start justify-between gap-4 text-left"
                  onClick={() => onCategoryClick(entry.category)}
                >
                  <div className="min-w-0">
                    <p className="truncate text-2xl font-semibold">{entry.category}</p>
                    <p className="mt-1 text-sm text-inkMuted">Tap to view matching records</p>
                  </div>
                  <p className="shrink-0 text-2xl font-bold text-negative">{currency.format(entry.amount)}</p>
                </button>
                <div className="mt-4 divide-y divide-line">
                  {entry.people.map(({ member, amount }) => (
                    <div key={member.id} className="flex items-center justify-between gap-4 py-3">
                      <p className="min-w-0 truncate font-semibold text-ink">{member.name}</p>
                      <p className="shrink-0 font-semibold text-positive">{currency.format(amount)}</p>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
      <div className="grid gap-3 rounded-xl border-2 border-line bg-surface p-4">
        <input className="my-input" placeholder="New category name" value={newCategoryName} onChange={(event) => onNewCategoryName(event.target.value)} />
        <button className="my-btn py-3 text-xl" disabled={saving} onClick={onAddCategory}>ADD CATEGORY</button>
      </div>
      {categoriesWithTotals.length > 0 && (
        <div className="rounded-xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <h3 className="mb-3 text-lg font-bold text-ink">All Categories ({categoriesWithTotals.length})</h3>
          <div className="divide-y divide-line">
            {categoriesWithTotals.map((entry) => {
              const isEditing = editingCategory === entry.category;
              return (
                <div key={entry.category} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  {isEditing ? (
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        type="text"
                        className="my-input min-h-10 flex-1 py-1.5 text-sm"
                        value={editingName}
                        onChange={(event) => setEditingName(event.target.value)}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="expense-action-btn text-positive"
                        title="Save category"
                        disabled={saving || !editingName.trim()}
                        onClick={async () => {
                          const trimmed = editingName.trim();
                          if (!trimmed) return;
                          await onUpdateCategory(entry.category, trimmed);
                          setEditingCategory(null);
                          setEditingName('');
                        }}
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        className="expense-action-btn"
                        title="Cancel"
                        onClick={() => {
                          setEditingCategory(null);
                          setEditingName('');
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                        onClick={() => onCategoryClick(entry.category)}
                      >
                        <span className="truncate font-semibold text-ink">{entry.category}</span>
                        <span className="shrink-0 text-sm font-medium text-inkMuted">{currency.format(entry.amount)}</span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          className="expense-action-btn"
                          title="Edit category"
                          disabled={saving}
                          onClick={() => {
                            setEditingCategory(entry.category);
                            setEditingName(entry.category);
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="expense-action-btn text-negative hover:border-negative/50"
                          title="Delete category"
                          disabled={saving}
                          onClick={() => onDeleteCategory(entry.category)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <button className="my-btn mx-auto flex items-center gap-2 px-5 py-3 text-[clamp(1.1rem,5vw,1.5rem)] sm:px-8 sm:py-4" onClick={onAddExpense}>
        <Plus /> ADD EXPENSE
      </button>
    </section>
  );
}

function SideDrawer({ notifications, activityLogs, members, theme, onToggleTheme, accent, onSetAccent, onClose }: {
  notifications: ReturnType<typeof useSplitNestStore.getState>['notifications'];
  activityLogs: ReturnType<typeof useSplitNestStore.getState>['activityLogs'];
  members: ReturnType<typeof useSplitNestStore.getState>['members'];
  theme: ThemeMode;
  onToggleTheme: () => void;
  accent: AccentColor;
  onSetAccent: (accent: AccentColor) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 bg-black/45 lg:bg-black/30" onClick={onClose}>
      <aside className="flex h-full w-[min(88vw,360px)] flex-col overflow-y-auto bg-surface p-5 text-ink shadow-2xl lg:w-96" onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-3xl font-bold">SplitNest</h2>
          <button onClick={onClose} aria-label="Close menu"><X size={28} /></button>
        </div>
        <section className="mb-6 rounded-xl border border-line bg-surface2/70 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-inkMuted">Theme</span>
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex items-center gap-1.5 rounded-lg border border-lineStrong bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-brand hover:text-brandText"
            >
              {theme === 'dark' ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} className="text-brandText" />}
              {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
            </button>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-inkMuted">Accent Color</span>
            <div className="flex items-center gap-2">
              {ACCENT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.label}
                  aria-label={`Accent ${opt.label}`}
                  onClick={() => onSetAccent(opt.id)}
                  className={`size-6 rounded-full border-2 transition ${accent === opt.id ? 'scale-110 border-ink' : 'border-transparent opacity-80 hover:opacity-100'}`}
                  style={{ backgroundColor: opt.swatch }}
                />
              ))}
            </div>
          </div>
        </section>
        <section className="mb-7">
          <h3 className="mb-3 border-b border-line pb-2 text-xl font-semibold">Notifications</h3>
          <div className="max-h-48 space-y-3 overflow-y-auto">
            {notifications.length === 0 && <p className="text-sm text-inkMuted">No notifications yet.</p>}
            {notifications.slice(0, 8).map((n) => (
              <div key={n.id} className="rounded-lg border border-line p-3">
                <p className="font-semibold">{n.title}</p>
                <p className="text-sm text-inkMuted">{n.body}</p>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h3 className="mb-3 border-b border-line pb-2 text-xl font-semibold">Activity</h3>
          <div className="max-h-64 space-y-3 overflow-y-auto">
            {activityLogs.length === 0 && <p className="text-sm text-inkMuted">No activity yet.</p>}
            {activityLogs.slice(0, 12).map((log) => (
              <p key={log.id} className="text-sm text-inkMuted">
                <span className="font-semibold text-ink">{memberName(members, log.userId)}</span> {log.action}
              </p>
            ))}
          </div>
        </section>
        <button
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg border-2 border-negative/50 py-3 text-sm font-semibold text-negative"
          onClick={() => { useSplitNestStore.getState().logout(); onClose(); }}
        >
          <LogOut size={18} />
          Sign out
        </button>
      </aside>
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <section className="w-full max-w-sm rounded-xl border-2 border-lineStrong bg-surface p-5 text-ink lg:max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-2xl font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close dialog"><X size={24} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

function CategoryList({ title, items, totals, onItemClick }: {
  title: string; items: string[]; totals?: { category: Category; amount: number }[];
  onItemClick: (category: string) => void;
}) {
  return (
    <div>
      <h2 className="border-b-2 border-line pb-3 text-3xl font-bold">{title}</h2>
      <div className="mt-3 space-y-4">
        {items.map((item) => {
          const total = totals?.find((entry) => entry.category === item)?.amount ?? 0;
          return (
            <button
              key={item}
              type="button"
              className="grid w-full grid-cols-[68px_1fr_auto] items-center gap-4 rounded-lg p-2 text-left transition hover:bg-surface"
              onClick={() => onItemClick(item)}
            >
              <span className="grid size-14 place-items-center rounded-full bg-brand sm:size-16">
                <Tag size={32} />
              </span>
              <div>
                <p className="truncate text-[clamp(1.4rem,6vw,1.875rem)] font-semibold">{item}</p>
                {total > 0 && <p className="text-xl text-negative">{currency.format(total)}</p>}
              </div>
              <span className="text-xs text-inkMuted">View</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ReportsScreen({
  expenses,
  members,
  periodMode,
  periodLabel,
  reportType,
  selectedMemberId,
  onPeriodModeChange,
  onReportTypeChange,
  onMemberChange
}: {
  expenses: Expense[];
  members: ReturnType<typeof useSplitNestStore.getState>['members'];
  periodMode: PeriodMode;
  periodLabel: string;
  reportType: 'group' | 'individual';
  selectedMemberId: string;
  onPeriodModeChange: (mode: PeriodMode) => void;
  onReportTypeChange: (type: 'group' | 'individual') => void;
  onMemberChange: (memberId: string) => void;
}) {
  const [generated, setGenerated] = useState(false);
  const reportExpenses = useMemo(
    () =>
      (reportType === 'individual'
        ? expenses.filter((expense) => expense.paidBy === selectedMemberId)
        : expenses
      ).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [expenses, reportType, selectedMemberId]
  );
  const total = reportExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const categoryRows = Object.entries(
    reportExpenses.reduce<Record<string, { amount: number; count: number }>>((acc, expense) => {
      const current = acc[expense.category] ?? { amount: 0, count: 0 };
      acc[expense.category] = { amount: current.amount + expense.amount, count: current.count + 1 };
      return acc;
    }, {})
  )
    .map(([category, data]) => ({
      category,
      count: data.count,
      amount: data.amount,
      percent: total ? (data.amount / total) * 100 : 0
    }))
    .sort((a, b) => b.amount - a.amount);
  const personRows = members
    .map((member) => {
      const memberExpenses = reportExpenses.filter((expense) => expense.paidBy === member.id);
      const amount = memberExpenses.reduce((sum, expense) => sum + expense.amount, 0);
      return {
        member,
        amount,
        count: memberExpenses.length,
        percent: total ? (amount / total) * 100 : 0
      };
    })
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const highestCategory = categoryRows[0]?.category ?? 'None';
  const generatedAt = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const selectedMemberName = memberName(members, selectedMemberId);

  const ensureGenerated = () => setGenerated(true);
  const downloadCsv = () => {
    ensureGenerated();
    const rows = [
      ['Date', 'Person Name', 'Category', 'Expense Description', 'Amount', 'Notes'],
      ...reportExpenses.map((expense) => [
        expense.date,
        memberName(members, expense.paidBy),
        expense.category,
        expense.title || expense.description || expense.category,
        String(expense.amount),
        expense.notes ?? ''
      ])
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `splitnest-${reportType}-report-${periodLabel.replace(/\s+/g, '-').toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const downloadPdf = () => {
    ensureGenerated();
    const html = buildReportHtml({
      reportType,
      periodLabel,
      generatedAt,
      selectedMemberName,
      total,
      transactionCount: reportExpenses.length,
      categoryRows,
      personRows,
      highestCategory,
      expenses: reportExpenses,
      members
    });
    printReportHtml(html);
  };

  return (
    <section className="space-y-6">
      <MyMoneyTitle>REPORTS</MyMoneyTitle>
      <div className="grid gap-4 rounded-xl border-2 border-line bg-surface p-5 lg:grid-cols-2">
        <div>
          <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-inkMuted">Report Period</label>
          <div className="grid grid-cols-2 gap-2">
            {(['weekly', 'monthly'] as PeriodMode[]).map((mode) => (
              <button
                key={mode}
                className={`rounded-lg border-2 px-4 py-3 font-semibold capitalize ${
                  periodMode === mode ? 'border-brand bg-brandSoft text-brandText' : 'border-line text-inkMuted'
                }`}
                onClick={() => onPeriodModeChange(mode)}
              >
                {mode}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-inkMuted">Selected range: {periodLabel}</p>
        </div>
        <div>
          <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-inkMuted">Report Type</label>
          <select
            className="my-input w-full"
            value={reportType}
            onChange={(event) => onReportTypeChange(event.target.value as 'group' | 'individual')}
          >
            <option value="group">Group</option>
            <option value="individual">Individual</option>
          </select>
        </div>
        {reportType === 'individual' && (
          <div>
            <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-inkMuted">Person</label>
            <select className="my-input w-full" value={selectedMemberId} onChange={(event) => onMemberChange(event.target.value)}>
              {members.map((member) => (
                <option key={member.id} value={member.id}>{member.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-3 lg:col-span-2">
          <button className="my-btn flex items-center justify-center gap-2 py-3" onClick={ensureGenerated}>
            <FileText size={20} /> GENERATE
          </button>
          <button className="my-btn flex items-center justify-center gap-2 py-3" onClick={downloadPdf}>
            <Download size={20} /> PDF
          </button>
          <button className="my-btn flex items-center justify-center gap-2 py-3" onClick={downloadCsv}>
            <Download size={20} /> EXCEL
          </button>
        </div>
      </div>

      {generated && (
        <div className="space-y-5 rounded-xl border-2 border-lineStrong bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
            <div>
              <p className="font-serif text-3xl font-bold italic text-brandText">SplitNest</p>
              <p className="mt-1 text-xl font-semibold">Expense Report</p>
              <p className="text-sm text-inkMuted">{reportType === 'group' ? 'Group' : `Individual: ${selectedMemberName}`} · {periodLabel}</p>
            </div>
            <p className="text-sm text-inkMuted">Generated {generatedAt}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <ReportMetric label="Total Expenses" value={currency.format(total)} />
            <ReportMetric label="Transactions" value={String(reportExpenses.length)} />
            <ReportMetric label="Categories" value={String(categoryRows.length)} />
            <ReportMetric label="Top Category" value={highestCategory} />
            <ReportMetric label="Average" value={currency.format(reportExpenses.length ? total / reportExpenses.length : 0)} />
          </div>
          <ReportTable
            title="Category-wise Summary"
            headers={['Category', 'Transactions', 'Amount', 'Share']}
            rows={categoryRows.map((row) => [row.category, String(row.count), currency.format(row.amount), `${row.percent.toFixed(1)}%`])}
          />
          {reportType === 'group' && (
            <ReportTable
              title="Person-wise Summary"
              headers={['Person', 'Transactions', 'Amount', 'Contribution']}
              rows={personRows.map((row) => [row.member.name, String(row.count), currency.format(row.amount), `${row.percent.toFixed(1)}%`])}
            />
          )}
          <ReportTable
            title="Detailed Expense Records"
            headers={['Date', 'Person', 'Category', 'Description', 'Amount', 'Notes']}
            rows={reportExpenses.map((expense) => [
              expense.date,
              memberName(members, expense.paidBy),
              expense.category,
              expense.title || expense.description || expense.category,
              currency.format(expense.amount),
              expense.notes ?? '-'
            ])}
          />
        </div>
      )}
    </section>
  );
}

function ReportMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-inkMuted">{label}</p>
      <p className="mt-2 break-words text-xl font-semibold text-ink">{value}</p>
    </div>
  );
}

function ReportTable({ title, headers, rows }: { title: string; headers: string[]; rows: string[][] }) {
  return (
    <div>
      <h3 className="mb-3 text-2xl font-semibold">{title}</h3>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="min-w-full divide-y divide-line text-sm">
          <thead className="bg-surface2">
            <tr>{headers.map((header) => <th key={header} className="px-3 py-3 text-left font-semibold">{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 ? (
              <tr><td className="px-3 py-4 text-center text-inkMuted" colSpan={headers.length}>No data for this period.</td></tr>
            ) : (
              rows.map((row, index) => (
                <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex} className="px-3 py-3 text-inkMuted">{cell}</td>)}</tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  }[char] ?? char));
}

function buildReportHtml({
  reportType,
  periodLabel,
  generatedAt,
  selectedMemberName,
  total,
  transactionCount,
  categoryRows,
  personRows,
  highestCategory,
  expenses,
  members
}: {
  reportType: 'group' | 'individual';
  periodLabel: string;
  generatedAt: string;
  selectedMemberName: string;
  total: number;
  transactionCount: number;
  categoryRows: { category: string; count: number; amount: number; percent: number }[];
  personRows: { member: { name: string }; amount: number; count: number; percent: number }[];
  highestCategory: string;
  expenses: Expense[];
  members: ReturnType<typeof useSplitNestStore.getState>['members'];
}) {
  const rowHtml = (cells: string[]) => `<tr>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`;
  const tableHtml = (title: string, headers: string[], rows: string[][]) => `
    <section>
      <h2>${escapeHtml(title)}</h2>
      <table>
        <thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead>
        <tbody>${rows.length ? rows.map(rowHtml).join('') : `<tr><td colspan="${headers.length}">No data for this period.</td></tr>`}</tbody>
      </table>
    </section>`;

  return `<!doctype html>
<html>
<head>
  <title>SplitNest Expense Report</title>
  <style>
    @page { margin: 18mm; @bottom-center { content: "SplitNest · Page " counter(page); } }
    body { color: #1f2933; font-family: Arial, sans-serif; margin: 0; }
    header { border-bottom: 3px solid #2f3a45; margin-bottom: 24px; padding-bottom: 18px; }
    .brand { color: #2f3a45; font-size: 30px; font-style: italic; font-weight: 700; }
    .meta { color: #52606d; margin-top: 6px; }
    .summary { display: grid; gap: 12px; grid-template-columns: repeat(5, 1fr); margin: 18px 0 24px; }
    .card { border: 1px solid #d9e2ec; border-radius: 8px; padding: 12px; }
    .label { color: #627d98; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
    .value { font-size: 18px; font-weight: 700; margin-top: 8px; }
    h1 { font-size: 24px; margin: 8px 0 0; }
    h2 { border-bottom: 1px solid #d9e2ec; font-size: 18px; margin: 24px 0 10px; padding-bottom: 8px; }
    table { border-collapse: collapse; font-size: 12px; margin-bottom: 12px; width: 100%; }
    th { background: #f0f4f8; color: #243b53; text-align: left; }
    th, td { border: 1px solid #d9e2ec; padding: 8px; vertical-align: top; }
    footer { border-top: 1px solid #d9e2ec; color: #627d98; display: flex; justify-content: space-between; margin-top: 28px; padding-top: 12px; }
  </style>
</head>
<body>
  <header>
    <div class="brand">SplitNest</div>
    <h1>Expense Report</h1>
    <div class="meta">${escapeHtml(reportType === 'group' ? 'Group Report' : `Individual Report · ${selectedMemberName}`)}</div>
    <div class="meta">Period: ${escapeHtml(periodLabel)} · Generated: ${escapeHtml(generatedAt)}</div>
  </header>
  <section class="summary">
    <div class="card"><div class="label">Total Expenses</div><div class="value">${currency.format(total)}</div></div>
    <div class="card"><div class="label">Transactions</div><div class="value">${transactionCount}</div></div>
    <div class="card"><div class="label">Categories</div><div class="value">${categoryRows.length}</div></div>
    <div class="card"><div class="label">Top Category</div><div class="value">${escapeHtml(highestCategory)}</div></div>
    <div class="card"><div class="label">Average</div><div class="value">${currency.format(transactionCount ? total / transactionCount : 0)}</div></div>
  </section>
  ${tableHtml('Category-wise Summary', ['Category', 'Transactions', 'Amount', 'Share'], categoryRows.map((row) => [row.category, String(row.count), currency.format(row.amount), `${row.percent.toFixed(1)}%`]))}
  ${reportType === 'group' ? tableHtml('Person-wise Summary', ['Person', 'Transactions', 'Amount', 'Contribution'], personRows.map((row) => [row.member.name, String(row.count), currency.format(row.amount), `${row.percent.toFixed(1)}%`])) : ''}
  ${tableHtml('Detailed Expense Records', ['Date', 'Person', 'Category', 'Description', 'Amount', 'Notes'], expenses.map((expense) => [
    expense.date,
    memberName(members, expense.paidBy),
    expense.category,
    expense.title || expense.description || expense.category,
    currency.format(expense.amount),
    expense.notes ?? '-'
  ]))}
  <footer><strong>Grand Total: ${currency.format(total)}</strong><span>${escapeHtml(generatedAt)} · SplitNest</span></footer>
</body>
</html>`;
}

function printReportHtml(html: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const removeFrame = () => {
    setTimeout(() => iframe.remove(), 1000);
  };
  let printed = false;
  const printFrame = () => {
    if (printed) return;
    printed = true;
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    removeFrame();
  };

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }

  iframe.onload = () => setTimeout(printFrame, 150);
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(printFrame, 500);
}

function BottomNav({ activeTab, onChange }: { activeTab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto grid h-20 max-w-6xl grid-cols-6 bg-surface border-t border-line px-1 sm:h-24 sm:px-2 lg:hidden">
      {navItems.map(({ tab, label, icon: Icon }) => {
        const active = activeTab === tab;
        return (
          <button key={tab} className={`grid place-items-center text-[11px] font-semibold sm:text-sm ${active ? 'text-brandText' : 'text-inkMuted'}`} onClick={() => onChange(tab)}>
            <Icon className="size-7 sm:size-[34px]" strokeWidth={active ? 2.7 : 2.1} />
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

function MyMoneyTitle({ children }: { children: string }) {
  return (
    <h2 className="mx-auto flex w-fit max-w-full items-center gap-3 rounded-lg border-2 border-lineStrong px-4 py-3 text-center text-[clamp(1.25rem,5.5vw,1.875rem)] font-semibold tracking-wide sm:gap-4 sm:px-8 sm:py-4 lg:mx-0">
      <ChevronRight className="rotate-90" /> {children}
    </h2>
  );
}

function MoneyIcon() {
  return (
    <span className="grid size-16 shrink-0 place-items-center rounded-xl border-2 border-[#8fb373] bg-[#f0ffe9] text-[#5d9e65] sm:size-20">
      <Landmark className="size-9 sm:size-[43px]" />
    </span>
  );
}
