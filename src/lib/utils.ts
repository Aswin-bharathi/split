import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Expense, Member } from './types';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

const exactCurrency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

export const formatShareCurrency = (amount: number) =>
  Math.abs(amount - Math.round(amount)) < 0.005
    ? currency.format(Math.round(amount))
    : exactCurrency.format(amount);

export const compactCurrency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 1,
  notation: 'compact'
});

export const memberName = (members: Member[], id: string) => members.find((member) => member.id === id)?.name ?? 'Unknown';

export const formatPayerSummary = (members: Member[], expense: Pick<Expense, 'paidBy' | 'paidByShares'>) => {
  const shares = (expense.paidByShares ?? []).filter((p) => p.amount > 0);
  if (shares.length > 1) {
    return shares.map((p) => `${memberName(members, p.memberId)} (${formatShareCurrency(p.amount)})`).join(' + ');
  }
  if (shares.length === 1) {
    return memberName(members, shares[0].memberId);
  }
  return memberName(members, expense.paidBy);
};

export const initialsColor = (id: string) => {
  const colors = ['bg-primary', 'bg-secondary', 'bg-success', 'bg-cyan-500', 'bg-amber-500'];
  return colors[Math.abs(id.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)) % colors.length];
};
