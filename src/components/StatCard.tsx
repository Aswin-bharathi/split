import type { LucideIcon } from 'lucide-react';

type StatCardProps = {
  icon: LucideIcon;
  label: string;
  value: string;
  tone: 'indigo' | 'violet' | 'green' | 'red' | 'cyan';
};

const tones = {
  indigo: 'bg-brandSoft text-brandText',
  violet: 'bg-violet-500/15 text-violet-600 dark:text-violet-300',
  green: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
  red: 'bg-red-500/15 text-red-600 dark:text-red-300',
  cyan: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
};

export function StatCard({ icon: Icon, label, value, tone }: StatCardProps) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <span className={`mb-4 grid size-10 place-items-center rounded-xl ${tones[tone]}`}>
        <Icon size={18} />
      </span>
      <p className="text-xs font-semibold uppercase tracking-wide text-inkMuted">{label}</p>
      <p className="mt-1 truncate text-2xl font-bold text-ink">{value}</p>
    </div>
  );
}
