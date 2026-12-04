import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { Balance, Member } from '../lib/types';
import { currency, memberName } from '../lib/utils';
import type { PeriodMode } from '../lib/period';
import { PERIOD_MODES } from '../lib/period';

type SettlementSummaryProps = {
  balances: Balance[];
  members: Member[];
  periodMode: PeriodMode;
  totalExpense: number;
};

export function SettlementSummary({ balances, members, periodMode, totalExpense }: SettlementSummaryProps) {
  const [expanded, setExpanded] = useState(false);
  const periodLabel = PERIOD_MODES.find((p) => p.mode === periodMode)?.label ?? 'Period';

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div>
          <h3 className="text-[clamp(1.05rem,4.5vw,1.25rem)] font-bold uppercase tracking-wide text-ink">
            {periodLabel} settlement summary
          </h3>
          <p className="mt-0.5 text-sm text-inkMuted">
            Total spent this {periodLabel.toLowerCase()}:{' '}
            <span className="font-semibold text-negative">{currency.format(totalExpense)}</span>
          </p>
        </div>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-lineStrong bg-surface2 text-inkMuted transition hover:text-ink">
          <ChevronDown size={18} className={`transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {expanded && (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          {balances.map((balance) => {
            const owes = balance.balance < -0.009;
            const receives = balance.balance > 0.009;
            const settled = !owes && !receives;
            return (
              <article key={balance.memberId} className="rounded-xl border border-line bg-surface2/60 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-base font-semibold text-ink sm:text-lg">{memberName(members, balance.memberId)}</h4>
                  {settled && (
                    <span className="rounded-full bg-positive/15 px-3 py-0.5 text-xs font-semibold text-positive">
                      Settled
                    </span>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-xs font-medium text-inkMuted">Paid</p>
                    <p className="text-base font-semibold tabular-nums text-positive sm:text-lg">{currency.format(balance.paid)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-inkMuted">Their share</p>
                    <p className="text-base font-semibold tabular-nums text-ink sm:text-lg">{currency.format(balance.consumed)}</p>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <p className="text-xs font-medium text-inkMuted">{owes ? 'Needs to pay' : receives ? 'Should receive' : 'Net'}</p>
                    <p className={`text-base font-semibold tabular-nums sm:text-lg ${owes ? 'text-negative' : receives ? 'text-positive' : 'text-inkMuted'}`}>
                      {settled ? '₹0' : currency.format(Math.abs(balance.balance))}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
