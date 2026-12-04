import { ArrowRight } from 'lucide-react';
import type { Balance, Member, Settlement } from '../lib/types';
import { currency, memberName } from '../lib/utils';
import { roundMoney } from '../lib/settlements';

type SettlementPlanProps = {
  balances: Balance[];
  settlements: Settlement[];
  members: Member[];
  totalExpense: number;
  memberCount: number;
};

export function SettlementPlan({ balances, settlements, members, totalExpense, memberCount }: SettlementPlanProps) {
  const equalShare = memberCount > 0 ? roundMoney(totalExpense / memberCount) : 0;
  const allSettled = settlements.length === 0 && balances.every((b) => Math.abs(b.balance) < 0.01);

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <h3 className="mb-1 text-[clamp(1.05rem,4.5vw,1.25rem)] font-bold uppercase tracking-wide text-ink">
        Who pays for who
      </h3>
      <p className="mb-5 text-sm text-inkMuted">
        Equal share per person ={' '}
        <span className="font-semibold text-ink">{currency.format(equalShare)}</span>
      </p>

      <div className="mb-6 space-y-2.5">
        {balances.map((balance) => {
          const owes = balance.balance < -0.009;
          const receives = balance.balance > 0.009;
          return (
            <div key={balance.memberId} className="rounded-xl border border-line bg-surface2/60 px-4 py-3">
              <p className="text-base font-semibold text-ink">{memberName(members, balance.memberId)}</p>
              <p className="mt-0.5 text-sm text-inkMuted">
                Paid {currency.format(balance.paid)}
                {' → '}
                {receives && (
                  <>
                    should receive{' '}
                    <span className="font-semibold text-positive">{currency.format(balance.balance)}</span>
                  </>
                )}
                {owes && (
                  <>
                    owes{' '}
                    <span className="font-semibold text-negative">{currency.format(Math.abs(balance.balance))}</span>
                  </>
                )}
                {!owes && !receives && (
                  <span className="font-semibold text-positive">all settled</span>
                )}
              </p>
            </div>
          );
        })}
      </div>

      {allSettled ? (
        <p className="text-base font-semibold text-positive">Everyone is settled for this period.</p>
      ) : (
        <>
          <p className="mb-3 text-sm font-semibold text-inkMuted">The simplest settlement is:</p>
          <div className="space-y-2">
            {settlements.map((settlement) => (
              <div
                key={`${settlement.from}-${settlement.to}`}
                className="flex items-center gap-3 rounded-xl border border-brand/30 bg-brandSoft px-4 py-3"
              >
                <ArrowRight className="shrink-0 text-brandText" size={18} />
                <p className="text-[clamp(0.95rem,4vw,1.1rem)] text-ink">
                  <span className="font-semibold">{memberName(members, settlement.from)}</span>
                  {' → '}
                  <span className="font-semibold">{memberName(members, settlement.to)}</span>
                  {': '}
                  <span className="font-bold text-negative">{currency.format(settlement.amount)}</span>
                </p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-inkSubtle">
            After these payments, everyone will have effectively paid {currency.format(equalShare)} each.
          </p>
        </>
      )}
    </section>
  );
}
