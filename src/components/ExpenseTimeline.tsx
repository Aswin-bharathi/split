import { Copy, Pencil, Trash2, Utensils } from 'lucide-react';
import type { Expense, Member } from '../lib/types';
import { currency, memberName } from '../lib/utils';

type ExpenseTimelineProps = {
  expenses: Expense[];
  members: Member[];
  canManage: boolean;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onEdit: (expense: Expense) => void;
};

const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    weekday: 'long'
  });

export function ExpenseTimeline({ expenses, members, canManage, onDelete, onDuplicate, onEdit }: ExpenseTimelineProps) {
  const grouped = expenses.reduce<Record<string, Expense[]>>((acc, expense) => {
    const label = dayLabel(expense.date);
    acc[label] = [...(acc[label] ?? []), expense];
    return acc;
  }, {});

  return (
    <section className="space-y-4">
      {expenses.length === 0 && (
        <p className="rounded-2xl border border-line bg-surface p-5 text-center text-sm text-inkMuted shadow-card">
          No records match this period.
        </p>
      )}
      {Object.entries(grouped).map(([label, items]) => (
        <div key={label} className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <h2 className="border-b border-line pb-2.5 text-sm font-bold uppercase tracking-wide text-brandText sm:text-base">{label}</h2>
          <div className="divide-y divide-line">
            {items.map((expense) => {
              const payer = memberName(members, expense.paidBy);
              const detail = expense.title && expense.title !== expense.category ? expense.title : expense.notes;
              return (
                <article key={expense.id} className="flex items-start gap-3 py-3.5 sm:gap-3.5">
                  <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-brandSoft text-brandText sm:size-11">
                    <Utensils className="size-5" strokeWidth={2.2} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-[0.95rem] font-semibold leading-snug text-ink sm:text-base">
                        {expense.category}
                      </h3>
                      <p className="shrink-0 text-sm font-semibold tabular-nums text-negative sm:text-[0.95rem]">
                        -{currency.format(expense.amount)}
                      </p>
                    </div>

                    <div className="mt-1 flex items-start justify-between gap-2">
                      <p className="min-w-0 truncate text-xs leading-relaxed text-inkMuted sm:text-[0.8125rem]">
                        <span className="mr-1.5 inline-grid size-5 place-items-center rounded bg-positive/15 align-middle text-[0.65rem] font-bold text-positive">
                          ₹
                        </span>
                        {payer}
                        {detail ? (
                          <>
                            <span className="mx-1 text-inkSubtle">·</span>
                            <span className="text-ink">&ldquo;{detail}&rdquo;</span>
                          </>
                        ) : null}
                      </p>

                      {canManage && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button className="expense-action-btn" title="Edit" onClick={() => onEdit(expense)}>
                            <Pencil size={13} />
                          </button>
                          <button className="expense-action-btn" title="Duplicate" onClick={() => onDuplicate(expense.id)}>
                            <Copy size={13} />
                          </button>
                          <button className="expense-action-btn text-negative hover:border-negative/50" title="Delete" onClick={() => onDelete(expense.id)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
