import { Calculator, Check, CircleDollarSign, NotebookText, Tag, UserRound, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { defaultSplitForCategory } from '../lib/categories';
import type { Category, Expense, Member, ParticipantInput, SplitMethod } from '../lib/types';
import { currency, memberName } from '../lib/utils';

const methods: SplitMethod[] = ['equal', 'quantity', 'percentage', 'exact', 'weighted'];
const keypad = ['+', '7', '8', '9', '-', '4', '5', '6', '×', '1', '2', '3', '÷', '0', '.', '='];

type Draft = {
  title: string;
  amount: number;
  date: string;
  category: Category;
  paidBy: string;
  splitMethod: SplitMethod;
  notes?: string;
  participants: ParticipantInput[];
};

type ExpenseFormProps = {
  members: Member[];
  editingExpense?: Expense | null;
  expenseCategories?: string[];
  onCancelEdit?: () => void;
  onSubmit: (draft: Draft) => void | Promise<void>;
  saving?: boolean;
};

const blankValues = (members: Member[]) =>
  members.reduce<Record<string, string>>((acc, member, index) => {
    acc[member.id] = index === 0 ? '2' : '2';
    return acc;
  }, {});

const valuesForMethod = (method: SplitMethod, members: Member[], amount: number) =>
  members.reduce<Record<string, string>>((acc, member, index) => {
    if (method === 'percentage') {
      const base = Math.floor(100 / members.length);
      const used = base * (members.length - 1);
      acc[member.id] = String(index === members.length - 1 ? 100 - used : base);
      return acc;
    }
    if (method === 'exact') {
      const base = Math.floor((amount / members.length) * 100) / 100;
      const used = base * (members.length - 1);
      acc[member.id] = String(index === members.length - 1 ? Math.round((amount - used) * 100) / 100 : base);
      return acc;
    }
    if (method === 'weighted') {
      acc[member.id] = String(members.length - index);
      return acc;
    }
    acc[member.id] = index === 0 ? '2' : '2';
    return acc;
  }, {});

export function ExpenseForm({ members, editingExpense, expenseCategories = [], onCancelEdit, onSubmit, saving }: ExpenseFormProps) {
  const categories = expenseCategories as Category[];
  const today = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<Category>(() => categories[0] ?? '');
  const [paidBy, setPaidBy] = useState(members[0]?.id ?? '');
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [notes, setNotes] = useState('');
  const [memberValues, setMemberValues] = useState<Record<string, string>>(() => blankValues(members));
  const [lastQuantities, setLastQuantities] = useState<Record<string, string>>(() => blankValues(members));
  const [storedValue, setStoredValue] = useState<number | null>(null);
  const [pendingOperator, setPendingOperator] = useState<string | null>(null);
  const amount = Number(amountText) || 0;

  useEffect(() => {
    if (!editingExpense) return;
    setTitle(editingExpense.title);
    setAmountText(String(editingExpense.amount));
    setDate(editingExpense.date);
    setCategory(editingExpense.category);
    setPaidBy(editingExpense.paidBy);
    setSplitMethod(editingExpense.splitMethod);
    setNotes(editingExpense.notes ?? '');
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
  }, [editingExpense]);

  useEffect(() => {
    if (!paidBy && members[0]) setPaidBy(members[0].id);
  }, [members, paidBy]);

  const splitTotal = useMemo(() => {
    if (splitMethod === 'equal') return amount;
    return members.reduce((sum, member) => sum + (Number(memberValues[member.id]) || 0), 0);
  }, [amount, memberValues, members, splitMethod]);

  const splitHint = useMemo(() => {
    if (splitMethod === 'quantity') return `Total quantity: ${splitTotal || 0}`;
    if (splitMethod === 'percentage') return `Total percentage: ${splitTotal || 0}%`;
    if (splitMethod === 'exact') return `Exact total: ${currency.format(splitTotal || 0)}`;
    if (splitMethod === 'weighted') return `Total weight: ${splitTotal || 0}`;
    return `${currency.format(amount / Math.max(members.length, 1))} each`;
  }, [amount, members.length, splitMethod, splitTotal]);

  const calculate = (left: number, right: number, operator: string) => {
    if (operator === '+') return left + right;
    if (operator === '-') return left - right;
    if (operator === '×') return left * right;
    if (operator === '÷') return right === 0 ? left : left / right;
    return right;
  };

  const pressKey = (key: string) => {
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
    setMemberValues(valuesForMethod(method, members, amount));
  };

  const changeMethod = (method: SplitMethod) => {
    setSplitMethod(method);
    const nextValues = valuesForMethod(method, members, amount);
    setMemberValues(nextValues);
    if (method === 'quantity') {
      setLastQuantities(nextValues);
    }
  };

  const toggleQuantityMember = (memberId: string, checked: boolean) => {
    if (checked) {
      const restored = Number(lastQuantities[memberId]) > 0 ? lastQuantities[memberId] : '1';
      setMemberValues((current) => ({ ...current, [memberId]: restored }));
    } else {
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

  const submit = async () => {
    const sourceValues =
      (splitMethod === 'percentage' && splitTotal !== 100) || (splitMethod === 'exact' && Math.round(splitTotal * 100) / 100 !== Math.round(amount * 100) / 100)
        ? valuesForMethod(splitMethod, members, amount)
        : memberValues;
    const participants = members.map((member) => {
      const value = Number(sourceValues[member.id]) || 0;
      if (splitMethod === 'quantity') return { memberId: member.id, quantity: value };
      if (splitMethod === 'percentage') return { memberId: member.id, percentage: value };
      if (splitMethod === 'exact') return { memberId: member.id, exactAmount: value };
      if (splitMethod === 'weighted') return { memberId: member.id, weight: value };
      return { memberId: member.id };
    });
    await onSubmit({ title: title || category, amount, date, category, paidBy, splitMethod, notes, participants });
    if (!editingExpense) {
      setTitle('');
      setAmountText('0');
      setNotes('');
    }
  };

  return (
    <section id="expense-entry" className="min-h-screen overflow-hidden bg-surface text-ink sm:rounded-2xl sm:border sm:border-line sm:shadow-xl">
      <div className="flex items-center justify-between border-b border-line px-4 py-4 text-sm font-semibold sm:px-5 sm:text-base">
        <button className="flex items-center gap-1.5 text-inkMuted transition hover:text-ink" onClick={cancel}>
          <X size={20} /> CANCEL
        </button>
        <span className="text-xs font-bold uppercase tracking-wider text-inkMuted">
          {editingExpense ? 'EDIT EXPENSE' : 'ADD EXPENSE'}
        </span>
        <button className="flex items-center gap-1.5 text-brandText transition hover:opacity-80 disabled:opacity-40" onClick={submit} disabled={amount <= 0 || saving || !category || (splitMethod === 'quantity' && splitTotal <= 0)}>
          <Check size={20} /> {saving ? 'SAVING...' : 'SAVE'}
        </button>
      </div>

      <div className="grid gap-3 p-3 sm:p-4">
        <input
          className="rounded-xl border border-lineStrong bg-surface2/60 px-4 py-3 text-base font-semibold text-ink outline-none transition placeholder:text-inkSubtle focus:border-brand sm:text-lg"
          placeholder="Expense title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
          <label className="expense-select">
            <UserRound size={19} className="text-inkMuted" />
            <select value={paidBy} onChange={(event) => setPaidBy(event.target.value)}>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </label>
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
        <textarea
          className="min-h-20 rounded-xl border border-lineStrong bg-surface2/60 px-4 py-3 text-sm text-ink outline-none transition placeholder:text-inkSubtle focus:border-brand sm:min-h-24 sm:text-base"
          placeholder="Add notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
        <div className="rounded-xl border border-lineStrong bg-surface2/40 px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-medium text-inkMuted"><CircleDollarSign size={18} /> Amount</span>
            <div className="flex items-center gap-3">
              <span className="max-w-[12rem] truncate text-[clamp(2.25rem,11vw,2.75rem)] font-bold tabular-nums text-ink">{amountText}</span>
              <button className="rounded-lg border border-lineStrong bg-surface p-1.5 text-inkMuted hover:text-ink" onClick={clearAmount}><X size={16} /></button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {keypad.map((key) => (
            <button
              key={key}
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

        <div className="grid gap-3 rounded-xl border border-lineStrong bg-surface2/40 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold text-ink"><Calculator size={18} className="text-brandText" /> Split</span>
            <select className="rounded-lg border border-lineStrong bg-surface px-3 py-1.5 text-sm font-medium text-ink outline-none" value={splitMethod} onChange={(event) => changeMethod(event.target.value as SplitMethod)}>
              {methods.map((method) => <option key={method} value={method}>{method}</option>)}
            </select>
          </div>
          {splitMethod !== 'equal' && (
            <div className="grid gap-2">
              {members.map((member) => {
                const isQuantity = splitMethod === 'quantity';
                const qtyValue = Number(memberValues[member.id]) || 0;
                const isIncluded = !isQuantity || qtyValue > 0;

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

        <div className="rounded-xl border border-line bg-surface2/40 text-center text-sm font-semibold text-ink sm:text-base">
          <input className="w-full bg-transparent py-2.5 text-center outline-none" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
      </div>
    </section>
  );
}
