import { Calculator, Check, CircleDollarSign, NotebookText, Plus, Sparkles, Tag, Trash2, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { defaultSplitForCategory } from '../lib/categories';
import { calculateEqualSplit, calculateQuantitySplit } from '../lib/settlements';
import type { Category, Expense, ExpenseItem, Member, ParticipantInput, ParticipantShare, PayerShare, SplitMethod } from '../lib/types';
import { currency, memberName } from '../lib/utils';

const methods: SplitMethod[] = ['equal', 'quantity', 'percentage', 'exact', 'weighted', 'itemized'];
const keypad = ['+', '7', '8', '9', '-', '4', '5', '6', '×', '1', '2', '3', '÷', '0', '.', '='];

type Draft = {
  title: string;
  amount: number;
  date: string;
  category: Category;
  paidBy: string;
  paidByShares?: PayerShare[];
  splitMethod: SplitMethod;
  notes?: string;
  items?: ExpenseItem[];
  precomputedParticipants?: ParticipantShare[];
  participants: ParticipantInput[];
};

type ItemRow = {
  id: string;
  title: string;
  amount: string;
  splitMode: 'equal' | 'quantity';
  memberIds: string[];
  quantities: Record<string, string>;
};

type ExpenseFormProps = {
  members: Member[];
  currentUserId?: string;
  awayMemberIds?: string[];
  pastExpenses?: Expense[];
  editingExpense?: Expense | null;
  expenseCategories?: string[];
  onCancelEdit?: () => void;
  onSubmit: (draft: Draft) => void | Promise<void>;
  saving?: boolean;
};

const blankValues = (members: Member[], awayIds: string[] = []) =>
  members.reduce<Record<string, string>>((acc, member) => {
    acc[member.id] = awayIds.includes(member.id) ? '0' : '2';
    return acc;
  }, {});

const valuesForMethod = (method: SplitMethod, members: Member[], amount: number, awayIds: string[] = []) => {
  const active = members.filter((m) => !awayIds.includes(m.id));
  const pool = active.length > 0 ? active : members;
  return members.reduce<Record<string, string>>((acc, member) => {
    const isAway = awayIds.includes(member.id) && active.length > 0;
    if (method === 'percentage') {
      if (isAway) {
        acc[member.id] = '0';
        return acc;
      }
      const idx = pool.findIndex((m) => m.id === member.id);
      const base = Math.floor(100 / pool.length);
      const used = base * (pool.length - 1);
      acc[member.id] = String(idx === pool.length - 1 ? 100 - used : base);
      return acc;
    }
    if (method === 'exact') {
      if (isAway) {
        acc[member.id] = '0';
        return acc;
      }
      const idx = pool.findIndex((m) => m.id === member.id);
      const base = Math.floor((amount / pool.length) * 100) / 100;
      const used = base * (pool.length - 1);
      acc[member.id] = String(idx === pool.length - 1 ? Math.round((amount - used) * 100) / 100 : base);
      return acc;
    }
    if (method === 'weighted') {
      acc[member.id] = isAway ? '0' : '1';
      return acc;
    }
    acc[member.id] = isAway ? '0' : '2';
    return acc;
  }, {});
};

const toIsoDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

export function ExpenseForm({
  members,
  currentUserId,
  awayMemberIds = [],
  pastExpenses = [],
  editingExpense,
  expenseCategories = [],
  onCancelEdit,
  onSubmit,
  saving
}: ExpenseFormProps) {
  const categories = expenseCategories as Category[];
  const today = toIsoDate(0);
  const yesterday = toIsoDate(-1);

  const defaultPaidBy = useMemo(() => {
    if (currentUserId && members.some((m) => m.id === currentUserId)) return currentUserId;
    return members[0]?.id ?? '';
  }, [currentUserId, members]);

  const defaultActiveIds = useMemo(() => {
    const active = members.filter((m) => !awayMemberIds.includes(m.id)).map((m) => m.id);
    return active.length > 0 ? active : members.map((m) => m.id);
  }, [awayMemberIds, members]);

  const [title, setTitle] = useState('');
  const [titleFocused, setTitleFocused] = useState(false);
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<Category>(() => categories[0] ?? '');
  const [paidBy, setPaidBy] = useState(defaultPaidBy);
  const [multiPayer, setMultiPayer] = useState(false);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [notes, setNotes] = useState('');
  const [notesFocused, setNotesFocused] = useState(false);
  const [includedEqualIds, setIncludedEqualIds] = useState<string[]>(defaultActiveIds);
  const [includedQuantityIds, setIncludedQuantityIds] = useState<string[]>(defaultActiveIds);
  const [memberValues, setMemberValues] = useState<Record<string, string>>(() => blankValues(members, awayMemberIds));
  const [lastQuantities, setLastQuantities] = useState<Record<string, string>>(() => blankValues(members, awayMemberIds));
  const defaultItemQuantities = useMemo(
    () =>
      members.reduce<Record<string, string>>((acc, m) => {
        acc[m.id] = awayMemberIds.includes(m.id) ? '0' : '1';
        return acc;
      }, {}),
    [awayMemberIds, members]
  );

  const [itemRows, setItemRows] = useState<ItemRow[]>(() => [
    { id: 'item-1', title: '', amount: '', splitMode: 'equal', memberIds: defaultActiveIds, quantities: defaultItemQuantities }
  ]);
  const [oneOnOneOpen, setOneOnOneOpen] = useState(false);
  const [storedValue, setStoredValue] = useState<number | null>(null);
  const [pendingOperator, setPendingOperator] = useState<string | null>(null);

  const itemizedTotal = useMemo(
    () => Math.round(itemRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0) * 100) / 100,
    [itemRows]
  );

  const amount = splitMethod === 'itemized' ? itemizedTotal : Number(amountText) || 0;

  useEffect(() => {
    if (!editingExpense) return;
    setTitle(editingExpense.title);
    setAmountText(String(editingExpense.amount));
    setDate(editingExpense.date);
    setCategory(editingExpense.category);
    setPaidBy(editingExpense.paidBy);
    const existingPayers = (editingExpense.paidByShares ?? []).filter((p) => p.amount > 0);
    if (existingPayers.length > 1) {
      setMultiPayer(true);
      setPayerAmounts(
        existingPayers.reduce<Record<string, string>>((acc, p) => {
          acc[p.memberId] = String(p.amount);
          return acc;
        }, {})
      );
    } else {
      setMultiPayer(false);
      setPayerAmounts({});
    }
    setSplitMethod(editingExpense.splitMethod);
    setNotes(editingExpense.notes ?? '');
    setIncludedEqualIds(
      editingExpense.participants.filter((p) => p.share > 0).map((p) => p.memberId)
    );
    setIncludedQuantityIds(
      editingExpense.participants
        .filter((p) => (p.input?.quantity ?? p.share) > 0)
        .map((p) => p.memberId)
    );
    setMemberValues(
      editingExpense.participants.reduce<Record<string, string>>((acc, participant) => {
        acc[participant.memberId] = String(
          participant.input?.quantity ??
            participant.input?.percentage ??
            participant.input?.exactAmount ??
            participant.input?.weight ??
            participant.share
        );
        return acc;
      }, {})
    );
    if (editingExpense.items && editingExpense.items.length > 0) {
      setItemRows(
        editingExpense.items.map((item, idx) => {
          const hasQty = item.participants.some((p) => p.input?.quantity !== undefined);
          return {
            id: `item-${idx}`,
            title: item.title,
            amount: String(item.amount),
            splitMode: hasQty ? 'quantity' : 'equal',
            memberIds: item.participants.filter((p) => p.share > 0).map((p) => p.memberId),
            quantities: members.reduce<Record<string, string>>((acc, m) => {
              const found = item.participants.find((p) => p.memberId === m.id);
              acc[m.id] = String(found?.input?.quantity ?? (found && found.share > 0 ? 1 : 0));
              return acc;
            }, {})
          };
        })
      );
    }
  }, [editingExpense]);

  useEffect(() => {
    if (!editingExpense && !paidBy && defaultPaidBy) setPaidBy(defaultPaidBy);
  }, [defaultPaidBy, editingExpense, paidBy]);

  // Smart Title Auto-Complete suggestions from past expenses
  const titleSuggestions = useMemo(() => {
    const q = title.trim().toLowerCase();
    const seen = new Map<string, Expense>();
    for (const exp of pastExpenses) {
      const key = exp.title.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      if (!q || key.includes(q)) {
        seen.set(key, exp);
      }
      if (seen.size >= 6) break;
    }
    return Array.from(seen.values());
  }, [pastExpenses, title]);

  // Smart Notes Auto-Complete suggestions from past expenses
  const noteSuggestions = useMemo(() => {
    const q = notes.trim().toLowerCase();
    const seen = new Map<string, Expense>();
    for (const exp of pastExpenses) {
      const noteText = (exp.notes ?? '').trim();
      const key = noteText.toLowerCase();
      if (!key || seen.has(key)) continue;
      if (!q || key.includes(q)) {
        seen.set(key, exp);
      }
      if (seen.size >= 6) break;
    }
    return Array.from(seen.values());
  }, [notes, pastExpenses]);

  const totalEqualUnits = includedEqualIds.length;

  const splitTotal = useMemo(() => {
    if (splitMethod === 'equal') return amount;
    if (splitMethod === 'itemized') return itemizedTotal;
    return members.reduce((sum, member) => sum + (Number(memberValues[member.id]) || 0), 0);
  }, [amount, itemizedTotal, memberValues, members, splitMethod]);

  const splitHint = useMemo(() => {
    if (splitMethod === 'quantity') return `Total quantity: ${splitTotal || 0}`;
    if (splitMethod === 'percentage') return `Total percentage: ${splitTotal || 0}%`;
    if (splitMethod === 'exact') return `Exact total: ${currency.format(splitTotal || 0)}`;
    if (splitMethod === 'weighted') return `Total weight: ${splitTotal || 0}`;
    if (splitMethod === 'itemized') return `${itemRows.length} item(s) · Total ${currency.format(itemizedTotal)}`;
    if (totalEqualUnits === 0) return 'Select at least 1 roommate';
    return `${currency.format(amount / totalEqualUnits)} per share (${totalEqualUnits} share${totalEqualUnits === 1 ? '' : 's'})`;
  }, [amount, itemRows.length, itemizedTotal, splitMethod, splitTotal, totalEqualUnits]);

  const calculate = (left: number, right: number, operator: string) => {
    if (operator === '+') return left + right;
    if (operator === '-') return left - right;
    if (operator === '×') return left * right;
    if (operator === '÷') return right === 0 ? left : left / right;
    return right;
  };

  const pressKey = (key: string) => {
    if (splitMethod === 'itemized') return;
    if (['+', '-', '×', '÷'].includes(key)) {
      setStoredValue(amount);
      setPendingOperator(key);
      setAmountText('0');
      return;
    }
    if (key === '=') {
      if (storedValue === null || !pendingOperator) return;
      const result = Math.max(0, calculate(storedValue, amount, pendingOperator));
      setAmountText(String(Math.round(result * 100) / 100));
      setStoredValue(null);
      setPendingOperator(null);
      return;
    }
    setAmountText((current) => {
      if (key === '.' && current.includes('.')) return current;
      const next = current === '0' ? key : `${current}${key}`;
      return next.length > 9 ? current : next;
    });
  };

  const changeCategory = (next: Category) => {
    setCategory(next);
    const method = defaultSplitForCategory(next);
    setSplitMethod(method);
    setOneOnOneOpen(false);
    const nextValues = valuesForMethod(method, members, amount, awayMemberIds);
    setMemberValues(nextValues);
    if (method === 'quantity') {
      setLastQuantities(nextValues);
      setIncludedQuantityIds(defaultActiveIds);
    }
  };

  const changeMethod = (method: SplitMethod) => {
    setSplitMethod(method);
    setOneOnOneOpen(false);
    if (method === 'equal' || method === 'itemized') return;
    const nextValues = valuesForMethod(method, members, amount, awayMemberIds);
    setMemberValues(nextValues);
    if (method === 'quantity') {
      setLastQuantities(nextValues);
      setIncludedQuantityIds(defaultActiveIds);
    }
  };

  const applyOneOnOne = (targetMemberId: string) => {
    setSplitMethod('exact');
    setOneOnOneOpen(true);
    setMemberValues(
      members.reduce<Record<string, string>>((acc, m) => {
        acc[m.id] = m.id === targetMemberId ? String(amount || 0) : '0';
        return acc;
      }, {})
    );
  };

  const toggleEqualMember = (memberId: string, checked: boolean) => {
    if (checked) {
      setIncludedEqualIds((prev) => (prev.includes(memberId) ? prev : [...prev, memberId]));
    } else {
      setIncludedEqualIds((prev) => prev.filter((id) => id !== memberId));
    }
  };

  const toggleQuantityMember = (memberId: string, checked: boolean) => {
    if (checked) {
      setIncludedQuantityIds((prev) => (prev.includes(memberId) ? prev : [...prev, memberId]));
      const restored = Number(lastQuantities[memberId]) > 0 ? lastQuantities[memberId] : '1';
      setMemberValues((current) => ({ ...current, [memberId]: restored }));
    } else {
      setIncludedQuantityIds((prev) => prev.filter((id) => id !== memberId));
      const currentVal = memberValues[memberId];
      if (Number(currentVal) > 0) {
        setLastQuantities((prev) => ({ ...prev, [memberId]: currentVal }));
      }
      setMemberValues((current) => ({ ...current, [memberId]: '0' }));
    }
  };

  const clearAmount = () => {
    setAmountText('0');
    setStoredValue(null);
    setPendingOperator(null);
  };

  const cancel = () => {
    setTitle('');
    setAmountText('0');
    setNotes('');
    onCancelEdit?.();
  };

  const applySuggestion = (exp: Expense) => {
    setTitle(exp.title);
    setCategory(exp.category);
    setTitleFocused(false);
    if (exp.splitMethod !== 'itemized') {
      setSplitMethod(exp.splitMethod);
      const nextValues = valuesForMethod(exp.splitMethod, members, amount, awayMemberIds);
      setMemberValues(nextValues);
      if (exp.splitMethod === 'quantity') {
        setLastQuantities(nextValues);
        setIncludedQuantityIds(defaultActiveIds);
      }
    }
  };

  const applyNoteSuggestion = (exp: Expense) => {
    setNotes((exp.notes ?? '').trim());
    setCategory(exp.category);
    setNotesFocused(false);
    if (exp.splitMethod !== 'itemized') {
      setSplitMethod(exp.splitMethod);
      const nextValues = valuesForMethod(exp.splitMethod, members, amount, awayMemberIds);
      setMemberValues(nextValues);
      if (exp.splitMethod === 'quantity') {
        setLastQuantities(nextValues);
        setIncludedQuantityIds(defaultActiveIds);
      }
    }
  };

  const addItemRow = () => {
    setItemRows((prev) => [
      ...prev,
      { id: `item-${Date.now()}`, title: '', amount: '', splitMode: 'equal', memberIds: defaultActiveIds, quantities: { ...defaultItemQuantities } }
    ]);
  };

  const toggleItemMember = (rowId: string, memberId: string) => {
    setItemRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const exists = row.memberIds.includes(memberId);
        return {
          ...row,
          memberIds: exists ? row.memberIds.filter((id) => id !== memberId) : [...row.memberIds, memberId]
        };
      })
    );
  };

  const setItemQuantity = (rowId: string, memberId: string, value: string) => {
    setItemRows((prev) =>
      prev.map((row) =>
        row.id === rowId ? { ...row, quantities: { ...row.quantities, [memberId]: value } } : row
      )
    );
  };

  const payerTotal = useMemo(
    () => Math.round(members.reduce((sum, m) => sum + (Number(payerAmounts[m.id]) || 0), 0) * 100) / 100,
    [members, payerAmounts]
  );
  const payerRemaining = Math.round((amount - payerTotal) * 100) / 100;
  const isPayerValid = !multiPayer || (payerTotal > 0 && Math.abs(payerRemaining) < 0.01);

  const toggleMultiPayer = () => {
    setMultiPayer((prev) => {
      const next = !prev;
      if (next) {
        const hasAny = members.some((m) => (Number(payerAmounts[m.id]) || 0) > 0);
        if (!hasAny && paidBy) {
          setPayerAmounts({ [paidBy]: amount > 0 ? String(amount) : '' });
        }
      }
      return next;
    });
  };

  const submit = async () => {
    const builtPaidByShares = multiPayer
      ? members
          .map((m) => ({ memberId: m.id, amount: Math.round((Number(payerAmounts[m.id]) || 0) * 100) / 100 }))
          .filter((p) => p.amount > 0)
      : undefined;
    const resolvedPaidBy =
      builtPaidByShares && builtPaidByShares.length > 0
        ? [...builtPaidByShares].sort((a, b) => b.amount - a.amount)[0].memberId
        : paidBy;
    const resolvedPaidByShares =
      builtPaidByShares && builtPaidByShares.length > 1 ? builtPaidByShares : undefined;

    if (splitMethod === 'itemized') {
      const validItems = itemRows.filter((row) => {
        if ((Number(row.amount) || 0) <= 0) return false;
        if (row.splitMode === 'quantity') {
          return members.some((m) => (Number(row.quantities[m.id]) || 0) > 0);
        }
        return row.memberIds.length > 0;
      });
      if (validItems.length === 0) return;
      const totalsByMember = new Map<string, number>();
      const builtItems: ExpenseItem[] = validItems.map((row) => {
        const rowAmt = Math.round(Number(row.amount) * 100) / 100;
        const shares =
          row.splitMode === 'quantity'
            ? calculateQuantitySplit(
                rowAmt,
                members.map((m) => ({ memberId: m.id, quantity: Number(row.quantities[m.id]) || 0 }))
              )
            : calculateEqualSplit(rowAmt, row.memberIds);
        for (const s of shares) {
          totalsByMember.set(s.memberId, Math.round(((totalsByMember.get(s.memberId) ?? 0) + s.share) * 100) / 100);
        }
        return { title: row.title.trim() || 'Item', amount: rowAmt, participants: shares };
      });
      const precomputedParticipants: ParticipantShare[] = members.map((m) => ({
        memberId: m.id,
        share: totalsByMember.get(m.id) ?? 0
      }));
      await onSubmit({
        title: title || category,
        amount: itemizedTotal,
        date,
        category,
        paidBy: resolvedPaidBy,
        paidByShares: resolvedPaidByShares,
        splitMethod: 'itemized',
        notes,
        items: builtItems,
        precomputedParticipants,
        participants: precomputedParticipants.map((p) => ({ memberId: p.memberId }))
      });
      if (!editingExpense) {
        setTitle('');
        setNotes('');
        setMultiPayer(false);
        setPayerAmounts({});
        setItemRows([{ id: 'item-1', title: '', amount: '', splitMode: 'equal', memberIds: defaultActiveIds, quantities: { ...defaultItemQuantities } }]);
      }
      return;
    }

    if (splitMethod === 'equal') {
      const hasExcluded = includedEqualIds.length !== members.length;
      if (hasExcluded) {
        const participants = members.map((member) => ({
          memberId: member.id,
          weight: includedEqualIds.includes(member.id) ? 1 : 0
        }));
        await onSubmit({
          title: title || category,
          amount,
          date,
          category,
          paidBy: resolvedPaidBy,
          paidByShares: resolvedPaidByShares,
          splitMethod: 'weighted',
          notes,
          participants
        });
      } else {
        const participants = members.map((member) => ({ memberId: member.id }));
        await onSubmit({
          title: title || category,
          amount,
          date,
          category,
          paidBy: resolvedPaidBy,
          paidByShares: resolvedPaidByShares,
          splitMethod: 'equal',
          notes,
          participants
        });
      }
      if (!editingExpense) {
        setTitle('');
        setAmountText('0');
        setNotes('');
        setMultiPayer(false);
        setPayerAmounts({});
      }
      return;
    }

    const sourceValues =
      (splitMethod === 'percentage' && splitTotal !== 100) ||
      (splitMethod === 'exact' && Math.round(splitTotal * 100) / 100 !== Math.round(amount * 100) / 100)
        ? valuesForMethod(splitMethod, members, amount, awayMemberIds)
        : memberValues;

    const participants = members.map((member) => {
      const value = Number(sourceValues[member.id]) || 0;
      if (splitMethod === 'quantity') {
        return { memberId: member.id, quantity: includedQuantityIds.includes(member.id) ? value : 0 };
      }
      if (splitMethod === 'percentage') return { memberId: member.id, percentage: value };
      if (splitMethod === 'exact') return { memberId: member.id, exactAmount: value };
      if (splitMethod === 'weighted') return { memberId: member.id, weight: value };
      return { memberId: member.id };
    });

    await onSubmit({
      title: title || category,
      amount,
      date,
      category,
      paidBy: resolvedPaidBy,
      paidByShares: resolvedPaidByShares,
      splitMethod,
      notes,
      participants
    });

    if (!editingExpense) {
      setTitle('');
      setAmountText('0');
      setNotes('');
      setMultiPayer(false);
      setPayerAmounts({});
      setOneOnOneOpen(false);
    }
  };

  const canSave =
    amount > 0 &&
    !saving &&
    Boolean(category) &&
    isPayerValid &&
    !(splitMethod === 'quantity' && splitTotal <= 0) &&
    !(splitMethod === 'equal' && totalEqualUnits <= 0);

  return (
    <section id="expense-entry" className="min-h-screen overflow-hidden bg-surface text-ink sm:rounded-2xl sm:border sm:border-line sm:shadow-xl">
      <div className="flex items-center justify-between border-b border-line px-4 py-4 text-sm font-semibold sm:px-5 sm:text-base">
        <button className="flex items-center gap-1.5 text-inkMuted transition hover:text-ink" onClick={cancel}>
          <X size={20} /> CANCEL
        </button>
        <span className="text-xs font-bold uppercase tracking-wider text-inkMuted">
          {editingExpense ? 'EDIT EXPENSE' : 'ADD EXPENSE'}
        </span>
        <button className="flex items-center gap-1.5 text-brandText transition hover:opacity-80 disabled:opacity-40" onClick={submit} disabled={!canSave}>
          <Check size={20} /> {saving ? 'SAVING...' : 'SAVE'}
        </button>
      </div>

      <div className="grid gap-3 p-3 sm:p-4">
        <div className="relative">
          <input
            className="w-full rounded-xl border border-lineStrong bg-surface2/60 px-4 py-3 text-base font-semibold text-ink outline-none transition placeholder:text-inkSubtle focus:border-brand sm:text-lg"
            placeholder="Expense title (e.g. Milk, Biryani, EB Bill)"
            value={title}
            onFocus={() => setTitleFocused(true)}
            onBlur={() => setTimeout(() => setTitleFocused(false), 160)}
            onChange={(event) => setTitle(event.target.value)}
          />
          {titleFocused && !editingExpense && titleSuggestions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 text-xs font-medium text-inkMuted">
                <Sparkles size={12} className="text-brandText" /> Recent:
              </span>
              {titleSuggestions.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestion(exp);
                  }}
                  className="rounded-lg border border-lineStrong bg-surface2 px-2.5 py-1 text-xs font-medium text-ink transition hover:border-brand hover:bg-brandSoft hover:text-brandText"
                >
                  {exp.title} · {exp.category}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
          {!multiPayer ? (
            <label className="expense-select">
              <UserRound size={19} className="text-inkMuted" />
              <select value={paidBy} onChange={(event) => setPaidBy(event.target.value)}>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.id === currentUserId ? `${member.name} (Me)` : member.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <button
              type="button"
              onClick={toggleMultiPayer}
              className="flex min-h-12 items-center justify-between rounded-xl border border-brand bg-brandSoft px-3.5 text-sm font-semibold text-brandText"
            >
              <span>Multiple Payers</span>
              <span className="text-xs underline">Switch to Single</span>
            </button>
          )}
          <label className="expense-select">
            <Tag size={19} className="text-inkMuted" />
            {categories.length > 0 ? (
              <select value={category} onChange={(event) => changeCategory(event.target.value as Category)}>
                {categories.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            ) : (
              <span className="text-sm text-negative">Add a category first</span>
            )}
          </label>
        </div>

        {!multiPayer && (
          <div className="flex justify-start">
            <button
              type="button"
              onClick={toggleMultiPayer}
              className="text-xs font-semibold text-brandText transition hover:underline"
            >
              + Multiple Payers (e.g. A paid ₹400, B paid ₹150)
            </button>
          </div>
        )}

        {multiPayer && (
          <div className="space-y-2 rounded-xl border border-lineStrong bg-surface2/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold uppercase tracking-wide text-inkMuted">Who paid how much?</span>
              <span className={`font-semibold ${Math.abs(payerRemaining) < 0.01 && payerTotal > 0 ? 'text-positive' : 'text-negative'}`}>
                {currency.format(payerTotal)} / {currency.format(amount)}
                {Math.abs(payerRemaining) >= 0.01 && amount > 0
                  ? payerRemaining > 0
                    ? ` (${currency.format(payerRemaining)} left)`
                    : ` (${currency.format(Math.abs(payerRemaining))} over)`
                  : ''}
              </span>
            </div>
            <div className="space-y-1.5">
              {members.map((member) => {
                const currentVal = Number(payerAmounts[member.id]) || 0;
                return (
                  <div key={member.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-ink">
                      {member.id === currentUserId ? `${member.name} (Me)` : member.name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {payerRemaining > 0.01 && currentVal === 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPayerAmounts((prev) => ({
                              ...prev,
                              [member.id]: String(Math.round(payerRemaining * 100) / 100)
                            }))
                          }
                          className="rounded-lg border border-lineStrong bg-surface px-2 py-1 text-[11px] font-semibold text-brandText hover:border-brand hover:bg-brandSoft"
                        >
                          Fill {currency.format(payerRemaining)}
                        </button>
                      )}
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="0"
                        value={payerAmounts[member.id] ?? ''}
                        onChange={(event) =>
                          setPayerAmounts((prev) => ({ ...prev, [member.id]: event.target.value }))
                        }
                        className="w-24 rounded-lg border border-lineStrong bg-surface px-2.5 py-1.5 text-right text-sm font-semibold text-ink outline-none focus:border-brand"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="relative">
          <textarea
            className="min-h-16 w-full rounded-xl border border-lineStrong bg-surface2/60 px-4 py-2.5 text-sm text-ink outline-none transition placeholder:text-inkSubtle focus:border-brand sm:text-base"
            placeholder="Add notes (optional)"
            value={notes}
            onFocus={() => setNotesFocused(true)}
            onBlur={() => setTimeout(() => setNotesFocused(false), 160)}
            onChange={(event) => setNotes(event.target.value)}
          />
          {notesFocused && !editingExpense && noteSuggestions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 text-xs font-medium text-inkMuted">
                <Sparkles size={12} className="text-brandText" /> Recent notes:
              </span>
              {noteSuggestions.map((exp) => (
                <button
                  key={exp.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyNoteSuggestion(exp);
                  }}
                  className="rounded-lg border border-lineStrong bg-surface2 px-2.5 py-1 text-xs font-medium text-ink transition hover:border-brand hover:bg-brandSoft hover:text-brandText"
                >
                  {exp.notes?.trim()} · {exp.category}
                </button>
              ))}
            </div>
          )}
        </div>

        {splitMethod !== 'itemized' && (
          <>
            <div className="rounded-xl border border-lineStrong bg-surface2/40 px-4 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-medium text-inkMuted"><CircleDollarSign size={18} /> Amount</span>
                <div className="flex items-center gap-3">
                  <span className="max-w-[12rem] truncate text-[clamp(2.25rem,11vw,2.75rem)] font-bold tabular-nums text-ink">{amountText || '0'}</span>
                  <button type="button" className="rounded-lg border border-lineStrong bg-surface p-1.5 text-inkMuted hover:text-ink" onClick={clearAmount}><X size={16} /></button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {keypad.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`grid h-12 place-items-center rounded-xl border text-lg font-semibold transition sm:h-14 sm:text-xl ${
                    ['+', '-', '×', '÷', '='].includes(key)
                      ? 'border-brand/30 bg-brandSoft text-brandText hover:bg-brand hover:text-white'
                      : 'border-line bg-surface2/70 text-ink hover:border-lineStrong'
                  }`}
                  onClick={() => pressKey(key)}
                >
                  {key}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="grid gap-3 rounded-xl border border-lineStrong bg-surface2/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold text-ink"><Calculator size={18} className="text-brandText" /> Split</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOneOnOneOpen((prev) => !prev)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  oneOnOneOpen ? 'border-brand bg-brandSoft text-brandText' : 'border-lineStrong bg-surface text-inkMuted hover:border-brand hover:text-ink'
                }`}
              >
                1-on-1
              </button>
              <select
                className="rounded-lg border border-lineStrong bg-surface px-3 py-1.5 text-sm font-medium text-ink outline-none"
                value={splitMethod}
                onChange={(event) => changeMethod(event.target.value as SplitMethod)}
              >
                {methods.map((method) => (
                  <option key={method} value={method}>
                    {method === 'itemized' ? 'Multi-Item' : method}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {oneOnOneOpen && (
            <div className="rounded-lg border border-brand/40 bg-brandSoft/40 p-2.5">
              <p className="mb-2 text-xs font-semibold text-brandText">Quick 1-on-1: Tap who owes the full {currency.format(amount)}:</p>
              <div className="flex flex-wrap gap-1.5">
                {members
                  .filter((m) => m.id !== paidBy)
                  .map((m) => {
                    const isSelected = splitMethod === 'exact' && Number(memberValues[m.id]) === amount && amount > 0;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => applyOneOnOne(m.id)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                          isSelected ? 'border-brand bg-brand text-white' : 'border-lineStrong bg-surface text-ink hover:border-brand'
                        }`}
                      >
                        {m.name}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {splitMethod === 'equal' && (
            <div className="grid gap-2">
              {members.map((member) => {
                const isIncluded = includedEqualIds.includes(member.id);
                const isAway = awayMemberIds.includes(member.id);
                return (
                  <label key={member.id} className={`flex min-w-0 cursor-pointer items-center gap-2.5 text-sm ${!isIncluded ? 'opacity-50' : ''}`}>
                    <input
                      type="checkbox"
                      checked={isIncluded}
                      onChange={(event) => toggleEqualMember(member.id, event.target.checked)}
                      className="size-4 shrink-0 cursor-pointer rounded border-lineStrong accent-emerald-500"
                    />
                    <span className={`truncate ${!isIncluded ? 'line-through text-inkMuted' : 'text-ink'}`}>
                      {memberName(members, member.id)}
                    </span>
                    {isAway && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                        AWAY
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          )}

          {splitMethod === 'itemized' && (
            <div className="space-y-3">
              {itemRows.map((row, index) => (
                <div key={row.id} className="space-y-2 rounded-lg border border-line bg-surface p-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      className="min-w-0 flex-1 rounded-lg border border-lineStrong bg-surface2/60 px-2.5 py-1.5 text-sm text-ink outline-none focus:border-brand"
                      placeholder={`Item ${index + 1} (e.g. Milk, Snacks)`}
                      value={row.title}
                      onChange={(e) =>
                        setItemRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, title: e.target.value } : r)))
                      }
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="w-24 rounded-lg border border-lineStrong bg-surface2/60 px-2.5 py-1.5 text-right text-sm font-semibold text-ink outline-none focus:border-brand"
                      placeholder="₹0"
                      value={row.amount}
                      onChange={(e) =>
                        setItemRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, amount: e.target.value } : r)))
                      }
                    />
                    {itemRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setItemRows((prev) => prev.filter((r) => r.id !== row.id))}
                        className="rounded-lg p-1 text-inkMuted hover:text-negative"
                        aria-label="Remove item"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {(['equal', 'quantity'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() =>
                            setItemRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, splitMode: mode } : r)))
                          }
                          className={`rounded-md border px-2 py-0.5 text-xs font-semibold transition ${
                            row.splitMode === mode
                              ? 'border-brand bg-brandSoft text-brandText'
                              : 'border-line text-inkMuted hover:text-ink'
                          }`}
                        >
                          {mode === 'equal' ? 'Equal' : 'Qty'}
                        </button>
                      ))}
                    </div>
                    {row.splitMode === 'quantity' && (
                      <span className="text-xs text-inkMuted">
                        Total qty: {members.reduce((sum, m) => sum + (Number(row.quantities[m.id]) || 0), 0)}
                      </span>
                    )}
                  </div>
                  {row.splitMode === 'equal' ? (
                    <div className="flex flex-wrap gap-1.5">
                      {members.map((m) => {
                        const active = row.memberIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleItemMember(row.id, m.id)}
                            className={`rounded-md border px-2 py-0.5 text-xs font-medium transition ${
                              active ? 'border-brand bg-brandSoft text-brandText' : 'border-line text-inkMuted opacity-60'
                            }`}
                          >
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {members.map((m) => {
                        const qty = Number(row.quantities[m.id]) || 0;
                        const included = qty > 0;
                        return (
                          <div key={m.id} className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface2/40 px-2 py-1 text-xs">
                            <label className={`flex min-w-0 cursor-pointer items-center gap-1.5 ${!included ? 'opacity-50' : ''}`}>
                              <input
                                type="checkbox"
                                checked={included}
                                onChange={(e) => setItemQuantity(row.id, m.id, e.target.checked ? '1' : '0')}
                                className="size-3.5 shrink-0 cursor-pointer accent-emerald-500"
                              />
                              <span className={`truncate ${!included ? 'line-through text-inkMuted' : 'text-ink'}`}>{m.name}</span>
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              inputMode="decimal"
                              disabled={!included}
                              value={row.quantities[m.id] ?? '0'}
                              onChange={(e) => setItemQuantity(row.id, m.id, e.target.value)}
                              className="w-14 rounded border border-lineStrong bg-surface px-1.5 py-0.5 text-right text-xs font-semibold text-ink outline-none focus:border-brand disabled:opacity-50"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={addItemRow}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-lineStrong py-2 text-xs font-semibold text-brandText transition hover:border-brand hover:bg-brandSoft/50"
              >
                <Plus size={14} /> Add Another Item
              </button>
            </div>
          )}

          {splitMethod !== 'equal' && splitMethod !== 'itemized' && (
            <div className="grid gap-2">
              {members.map((member) => {
                const isQuantity = splitMethod === 'quantity';
                const isIncluded = !isQuantity || includedQuantityIds.includes(member.id);
                const isAway = awayMemberIds.includes(member.id);

                return (
                  <div key={member.id} className="grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-2 text-sm text-inkMuted sm:grid-cols-[1fr_96px]">
                    <label className={`flex min-w-0 items-center gap-2.5 ${isQuantity ? 'cursor-pointer' : ''} ${!isIncluded ? 'opacity-50' : ''}`}>
                      {isQuantity && (
                        <input
                          type="checkbox"
                          checked={isIncluded}
                          onChange={(event) => toggleQuantityMember(member.id, event.target.checked)}
                          className="size-4 shrink-0 cursor-pointer rounded border-lineStrong accent-emerald-500"
                          aria-label={`Include ${memberName(members, member.id)}`}
                        />
                      )}
                      <span className={`truncate ${!isIncluded ? 'line-through' : 'text-ink'}`}>
                        {memberName(members, member.id)}
                      </span>
                      {isAway && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                          AWAY
                        </span>
                      )}
                    </label>
                    <input
                      className={`rounded-lg border border-lineStrong bg-surface px-3 py-1.5 text-right text-ink outline-none focus:border-brand ${!isIncluded ? 'opacity-50' : ''}`}
                      inputMode="decimal"
                      disabled={isQuantity && !isIncluded}
                      value={memberValues[member.id] ?? ''}
                      onChange={(event) => {
                        const val = event.target.value;
                        setMemberValues((current) => ({ ...current, [member.id]: val }));
                        if (isQuantity && Number(val) > 0) {
                          setLastQuantities((prev) => ({ ...prev, [member.id]: val }));
                        }
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
          <p className="flex items-center gap-2 text-xs text-inkMuted sm:text-sm"><NotebookText size={16} /> {splitHint}</p>
        </div>

        {/* Date Picker + Today / Yesterday Quick Toggle */}
        <div className="flex items-center gap-2">
          <div className="flex-1 rounded-xl border border-line bg-surface2/40 text-center text-sm font-semibold text-ink sm:text-base">
            <input className="w-full bg-transparent py-2.5 text-center outline-none" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <button
            type="button"
            onClick={() => setDate(today)}
            className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
              date === today ? 'border-brand bg-brandSoft text-brandText' : 'border-lineStrong bg-surface2 text-inkMuted hover:text-ink'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setDate(yesterday)}
            className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
              date === yesterday ? 'border-brand bg-brandSoft text-brandText' : 'border-lineStrong bg-surface2 text-inkMuted hover:text-ink'
            }`}
          >
            Yesterday
          </button>
        </div>
      </div>
    </section>
  );
}
