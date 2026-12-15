import { ChevronDown, ChevronUp, Copy, Pencil, Trash2, Utensils } from 'lucide-react';
import { useState } from 'react';
import type { Expense, Member } from '../lib/types';
import { currency, formatPayerSummary, formatShareCurrency, memberName } from '../lib/utils';

type ExpenseTimelineProps = {
  expenses: Expense[];
  members: Member[];
  canManage: boolean;
  shareForMemberId?: string;
  onDelete: (expense: Expense) => void;
  onDuplicate: (id: string) => void;
  onEdit: (expense: Expense) => void;
};

const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    weekday: 'long'
  });

export function ExpenseTimeline({ expenses, members, canManage, shareForMemberId, onDelete, onDuplicate, onEdit }: ExpenseTimelineProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const grouped = expenses.reduce<Record<string, Expense[]>>((acc, expense) => {
    const label = dayLabel(expense.date);
    acc[label] = [...(acc[label] ?? []), expense];
    return acc;
  }, {});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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
              const payer = formatPayerSummary(members, expense);
              const detail = expense.title && expense.title !== expense.category ? expense.title : expense.notes;
              const memberShare = shareForMemberId
                ? (expense.participants.find((p) => p.memberId === shareForMemberId)?.share ?? 0)
                : null;
              return (
                <article key={expense.id} className="flex items-start gap-3 py-3.5 sm:gap-3.5">
                  <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-brandSoft text-brandText sm:size-11">
                    <Utensils className="size-5" strokeWidth={2.2} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <h3 className="truncate text-[0.95rem] font-semibold leading-snug text-ink sm:text-base">
                          {expense.category}
                        </h3>
                        {expense.items && expense.items.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleExpand(expense.id)}
                            aria-expanded={Boolean(expandedIds[expense.id])}
                            className="inline-flex items-center gap-1 rounded border border-lineStrong bg-surface2/70 px-1.5 py-0.5 text-[11px] font-medium text-inkMuted transition hover:border-brand hover:text-brandText"
                          >
                            {expense.items.length} items
                            {expandedIds[expense.id] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </button>
                        )}
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums text-negative sm:text-[0.95rem]">
                        -{memberShare !== null ? formatShareCurrency(memberShare) : currency.format(expense.amount)}
                        {memberShare !== null && (
                          <span className="ml-1 text-xs font-normal text-inkMuted">
                            of {currency.format(expense.amount)}
                          </span>
                        )}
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

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          className="expense-action-btn"
                          title={expandedIds[expense.id] ? 'Hide share breakdown' : 'Show share breakdown'}
                          aria-expanded={Boolean(expandedIds[expense.id])}
                          aria-label={expandedIds[expense.id] ? 'Hide share breakdown' : 'Show share breakdown'}
                          onClick={() => toggleExpand(expense.id)}
                        >
                          {expandedIds[expense.id] ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                        {canManage && (
                          <>
                            <button className="expense-action-btn" title="Edit" onClick={() => onEdit(expense)}>
                              <Pencil size={13} />
                            </button>
                            <button className="expense-action-btn" title="Duplicate" onClick={() => onDuplicate(expense.id)}>
                              <Copy size={13} />
                            </button>
                            <button className="expense-action-btn text-negative hover:border-negative/50" title="Delete" onClick={() => onDelete(expense)}>
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {expandedIds[expense.id] && (() => {
                      const activeShares = expense.participants.filter((p) => p.share > 0);
                      return (
                        <div className="mt-2.5 space-y-2 rounded-xl border border-line bg-surface2/50 p-2.5">
                          <div>
                            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-inkMuted">
                              Per-person share ({expense.splitMethod} · {activeShares.length} {activeShares.length === 1 ? 'person' : 'people'})
                            </p>
                            <div className="divide-y divide-line/60">
                              {activeShares.map((p) => (
                                <div key={`${expense.id}-share-${p.memberId}`} className="flex items-center justify-between gap-2 py-1 text-xs">
                                  <span className="truncate font-medium text-ink">
                                    {memberName(members, p.memberId)}
                                    {p.input?.quantity ? <span className="ml-1 text-[11px] text-inkMuted">({p.input.quantity})</span> : null}
                                  </span>
                                  <span className="shrink-0 font-semibold tabular-nums text-ink">
                                    {formatShareCurrency(p.share)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          {expense.items && expense.items.length > 0 && (
                            <div className="border-t border-line pt-2">
                              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-inkMuted">
                                Items ({expense.items.length})
                              </p>
                              <div className="space-y-1.5">
                                {expense.items.map((item, idx) => {
                                  const sharedBy = item.participants
                                    .filter((p) => p.share > 0)
                                    .map((p) => {
                                      const name = memberName(members, p.memberId);
                                      return p.input?.quantity ? `${name} (${p.input.quantity})` : name;
                                    })
                                    .join(', ');
                                  return (
                                    <div key={`${expense.id}-item-${idx}`} className="flex items-start justify-between gap-2 text-xs">
                                      <div className="min-w-0">
                                        <p className="truncate font-medium text-ink">{item.title}</p>
                                        {sharedBy && <p className="truncate text-[11px] text-inkMuted">{sharedBy}</p>}
                                      </div>
                                      <span className="shrink-0 font-semibold tabular-nums text-ink">
                                        {currency.format(item.amount)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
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
