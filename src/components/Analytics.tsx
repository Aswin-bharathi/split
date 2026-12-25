import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import type { PeriodMode } from '../lib/period';
import type { Balance, Expense, Member } from '../lib/types';
import { currency, memberName } from '../lib/utils';

type AnalyticsProps = {
  expenses: Expense[];
  members: Member[];
  balances: Balance[];
  periodMode?: PeriodMode;
};

const colors = ['#10b981', '#0ea5e9', '#f59e0b', '#e11d48', '#14b8a6', '#64748b'];

export function Analytics({ expenses, members, balances, periodMode }: AnalyticsProps) {
  const categoryData = Object.entries(
    expenses.reduce<Record<string, number>>((acc, expense) => {
      acc[expense.category] = (acc[expense.category] ?? 0) + expense.amount;
      return acc;
    }, {})
  )
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  const memberData = balances.map((balance) => ({
    name: memberName(members, balance.memberId).split(' ')[0],
    expense: balance.consumed,
    income: balance.paid
  }));
  const total = categoryData.reduce((sum, entry) => sum + entry.amount, 0);
  const hasData = categoryData.length > 0;

  return (
    <section className="space-y-6">
      <h2 className="mx-auto flex w-fit max-w-full items-center gap-3 rounded-xl border border-lineStrong bg-surface px-5 py-2.5 text-center text-[clamp(1.1rem,4.5vw,1.35rem)] font-bold tracking-wide text-ink shadow-card sm:px-7">
        EXPENSE OVERVIEW
      </h2>

      {hasData ? (
        <div className="grid items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card sm:grid-cols-[1fr_.85fr] sm:p-5">
          <div className="h-56 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={categoryData} dataKey="amount" innerRadius="48%" outerRadius="82%" paddingAngle={2} isAnimationActive={false}>
                  {categoryData.map((entry, index) => (
                    <Cell key={entry.name} fill={colors[index % colors.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => currency.format(Number(value))}
                  contentStyle={{
                    background: 'rgb(var(--bg-surface))',
                    border: '1px solid rgb(var(--border-strong))',
                    borderRadius: '0.75rem',
                    color: 'rgb(var(--text-primary))'
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:block sm:space-y-2.5">
            {categoryData.map((entry, index) => (
              <div key={entry.name} className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-ink sm:text-base">
                <span className="size-3 shrink-0 rounded-sm sm:size-3.5" style={{ background: colors[index % colors.length] }} />
                <span className="truncate">{entry.name}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-5 text-center text-base text-inkMuted shadow-card">
          No expenses in this period.
        </p>
      )}

      <div className="divide-y divide-line rounded-2xl border border-line bg-surface px-4 shadow-card sm:px-5">
        {categoryData.map((entry, index) => {
          const percent = total ? (entry.amount / total) * 100 : 0;
          return (
            <div key={entry.name} className="grid grid-cols-[3rem_1fr] gap-3 py-4 sm:grid-cols-[56px_1fr_auto] sm:items-center sm:gap-4">
              <span
                className="grid size-12 place-items-center rounded-xl text-white sm:size-14"
                style={{ background: colors[index % colors.length] }}
              >
                <span className="text-lg font-bold">{entry.name.charAt(0).toUpperCase()}</span>
              </span>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate text-base font-semibold text-ink sm:text-lg">{entry.name}</p>
                  <p className="shrink-0 text-base font-semibold tabular-nums text-negative sm:text-lg">-{currency.format(entry.amount)}</p>
                </div>
                <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-surface2">
                  <div className="h-full rounded-full" style={{ width: `${percent}%`, background: colors[index % colors.length] }} />
                </div>
              </div>
              <p className="col-start-2 text-right text-sm font-semibold tabular-nums text-inkMuted sm:col-start-auto sm:pt-5">
                {percent.toFixed(1)}%
              </p>
            </div>
          );
        })}
      </div>

      <h2 className="mx-auto flex w-fit max-w-full items-center gap-3 rounded-xl border border-lineStrong bg-surface px-5 py-2.5 text-center text-[clamp(1.1rem,4.5vw,1.35rem)] font-bold tracking-wide text-ink shadow-card sm:px-7">
        ACCOUNT ANALYSIS
      </h2>
      <div className="h-64 rounded-2xl border border-line bg-surface p-4 shadow-card sm:h-80">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={memberData} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
            <XAxis dataKey="name" stroke="rgb(var(--text-secondary))" tick={{ fill: 'rgb(var(--text-secondary))', fontSize: 12 }} />
            <Tooltip
              formatter={(value) => currency.format(Number(value))}
              contentStyle={{
                background: 'rgb(var(--bg-surface))',
                border: '1px solid rgb(var(--border-strong))',
                borderRadius: '0.75rem',
                color: 'rgb(var(--text-primary))'
              }}
            />
            <Bar dataKey="expense" fill="#ef4444" radius={[6, 6, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="income" fill="#10b981" radius={[6, 6, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {periodMode === 'yearly' && expenses.length > 0 && (() => {
        const monthlyMap = expenses.reduce<Record<string, { total: number; count: number }>>((acc, expense) => {
          const monthKey = expense.date.slice(0, 7);
          const current = acc[monthKey] ?? { total: 0, count: 0 };
          acc[monthKey] = { total: current.total + expense.amount, count: current.count + 1 };
          return acc;
        }, {});
        const months = Object.entries(monthlyMap)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([monthKey, stats]) => ({
            monthKey,
            label: new Date(`${monthKey}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
            ...stats
          }));
        const maxMonthTotal = Math.max(...months.map((m) => m.total), 1);

        return (
          <>
            <h2 className="mx-auto flex w-fit max-w-full items-center gap-3 rounded-xl border border-lineStrong bg-surface px-5 py-2.5 text-center text-[clamp(1.1rem,4.5vw,1.35rem)] font-bold tracking-wide text-ink shadow-card sm:px-7">
              MONTHLY BREAKDOWN
            </h2>
            <div className="divide-y divide-line rounded-2xl border border-line bg-surface px-4 shadow-card sm:px-5">
              {months.map((m) => (
                <div key={m.monthKey} className="space-y-1.5 py-3">
                  <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                    <span className="text-ink">{m.label} <span className="text-xs font-normal text-inkMuted">({m.count} bills)</span></span>
                    <span className="tabular-nums text-negative">-{currency.format(m.total)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface2">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${(m.total / maxMonthTotal) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </>
        );
      })()}
    </section>
  );
}
