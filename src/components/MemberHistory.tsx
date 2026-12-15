import { ChevronLeft, Utensils } from 'lucide-react';
import type { Expense, Member } from '../lib/types';
import { getMemberPaidAmount } from '../lib/settlements';
import { currency, memberName } from '../lib/utils';
import type { PeriodMode } from '../lib/period';

type MemberHistoryProps = {
  memberId: string;
  memberName: string;
  expenses: Expense[];
  members: Member[];
  periodMode: PeriodMode;
  expenseCategories: string[];
  onBack: () => void;
};

const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    weekday: 'long'
  });

export function MemberHistory({
  memberId,
  memberName: name,
  expenses,
  members,
  periodMode,
  expenseCategories,
  onBack
}: MemberHistoryProps) {
  const memberExpenses = expenses.filter(
    (expense) =>
      getMemberPaidAmount(expense, memberId) > 0 ||
      expense.createdBy === memberId ||
      expense.participants.some((p) => p.memberId === memberId)
  );

  const totalPaid = memberExpenses.reduce((sum, e) => sum + getMemberPaidAmount(e, memberId), 0);

  const totalShare = memberExpenses.reduce(
    (sum, e) => sum + (e.participants.find((p) => p.memberId === memberId)?.share ?? 0),
    0
  );
  const categorySpend = expenseCategories
    .map((category) => ({
      category,
      amount: memberExpenses
        .filter((expense) => expense.category === category)
        .reduce((sum, expense) => sum + getMemberPaidAmount(expense, memberId), 0)
    }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const grouped = memberExpenses.reduce<Record<string, Expense[]>>((acc, expense) => {
    const label = dayLabel(expense.date);
    acc[label] = [...(acc[label] ?? []), expense];
    return acc;
  }, {});

  return (
    <section className="space-y-5">
      <button
        className="flex items-center gap-2 text-brandText transition hover:opacity-80"
        onClick={onBack}
      >
        <ChevronLeft size={22} />
        <span className="font-semibold">Back to analysis</span>
      </button>

      <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <h2 className="text-2xl font-bold text-ink">{name}&apos;s history</h2>
        <p className="mt-1 text-sm text-inkMuted">
          Showing records for the selected {periodMode} period.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-inkMuted">Total paid</p>
            <p className="text-xl font-semibold text-positive">{currency.format(totalPaid)}</p>
          </div>
          <div>
            <p className="text-inkMuted">Total share</p>
            <p className="text-xl font-semibold text-ink">{currency.format(totalShare)}</p>
          </div>
        </div>
      </div>

      {categorySpend.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categorySpend.map((entry) => (
            <div key={entry.category} className="rounded-xl border border-line bg-surface p-4 shadow-card">
              <p className="truncate text-xs font-semibold uppercase tracking-wide text-inkMuted">{entry.category}</p>
              <p className="mt-2 text-2xl font-bold text-negative">{currency.format(entry.amount)}</p>
            </div>
          ))}
        </div>
      )}

      {memberExpenses.length === 0 && (
        <p className="rounded-2xl border border-line bg-surface p-5 text-center text-base text-inkMuted shadow-card">
          No expenses for {name} in this {periodMode} period.
        </p>
      )}

      {Object.entries(grouped).map(([label, items]) => (
        <div key={label} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h3 className="border-b border-line pb-2 text-base font-bold text-ink sm:text-lg">{label}</h3>
          <div className="divide-y divide-line">
            {items.map((expense) => {
              const share = expense.participants.find((p) => p.memberId === memberId)?.share ?? 0;
              const paidAmount = getMemberPaidAmount(expense, memberId);
              const isPayer = paidAmount > 0;
              const creator = expense.createdBy ?? expense.paidBy;
              return (
                <article key={expense.id} className="flex items-start gap-3 py-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brandSoft text-brandText">
                    <Utensils size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-semibold text-ink">{expense.title || expense.category}</h4>
                    <p className="mt-0.5 text-sm text-inkMuted">
                      {isPayer ? (
                        <>Paid {currency.format(paidAmount)}</>
                      ) : (
                        <>Share {currency.format(share)}</>
                      )}
                      {' · '}Added by {memberName(members, creator)}
                    </p>
                    <p className="mt-0.5 text-xs text-inkSubtle">{expense.category}</p>
                  </div>
                  <p className={`shrink-0 font-semibold tabular-nums ${isPayer ? 'text-positive' : 'text-negative'}`}>
                    {isPayer ? '+' : '-'}{currency.format(isPayer ? expense.amount : share)}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
