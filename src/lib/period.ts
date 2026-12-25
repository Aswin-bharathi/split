export type PeriodMode = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type YearlyRange = {
  fromMonth: string; // YYYY-MM
  toMonth: string;   // YYYY-MM
};

export const PERIOD_MODES: { mode: PeriodMode; label: string }[] = [
  { mode: 'daily', label: 'Daily' },
  { mode: 'weekly', label: 'Weekly' },
  { mode: 'monthly', label: 'Monthly' },
  { mode: 'yearly', label: 'Yearly' }
];

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/** Week starts Monday, ends Sunday */
export const startOfWeek = (date = new Date()) => {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const day = start.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diff);
  return start;
};

export const endOfWeek = (date = new Date()) => {
  const start = startOfWeek(date);
  const end = addDays(start, 6);
  end.setHours(23, 59, 59, 999);
  return end;
};

export const startOfMonth = (date = new Date()) => {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  start.setHours(0, 0, 0, 0);
  return start;
};

export const endOfMonth = (date = new Date()) => {
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  end.setHours(23, 59, 59, 999);
  return end;
};

export const startOfDay = (date = new Date()) => {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
};

export const endOfDay = (date = new Date()) => {
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return end;
};

export const startOfYear = (date = new Date()) => {
  const start = new Date(date.getFullYear(), 0, 1);
  start.setHours(0, 0, 0, 0);
  return start;
};

export const endOfYear = (date = new Date()) => {
  const end = new Date(date.getFullYear(), 11, 31);
  end.setHours(23, 59, 59, 999);
  return end;
};

export const formatMonthKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

export const normalizeYearlyRange = (range: YearlyRange): YearlyRange =>
  range.fromMonth <= range.toMonth
    ? range
    : { fromMonth: range.toMonth, toMonth: range.fromMonth };

export const shiftMonthKey = (monthKey: string, deltaMonths: number) => {
  const parsed = new Date(`${monthKey}-01T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return monthKey;
  parsed.setMonth(parsed.getMonth() + deltaMonths);
  return formatMonthKey(parsed);
};

export const shiftYearlyRange = (range: YearlyRange, direction: -1 | 1): YearlyRange => ({
  fromMonth: shiftMonthKey(range.fromMonth, direction * 12),
  toMonth: shiftMonthKey(range.toMonth, direction * 12)
});

export const getPeriodRange = (mode: PeriodMode, anchor: Date, yearlyRange?: YearlyRange | null) => {
  if (mode === 'daily') {
    return { start: startOfDay(anchor), end: endOfDay(anchor) };
  }
  if (mode === 'monthly') {
    return { start: startOfMonth(anchor), end: endOfMonth(anchor) };
  }
  if (mode === 'yearly') {
    if (yearlyRange) {
      const normalized = normalizeYearlyRange(yearlyRange);
      const fromDate = new Date(`${normalized.fromMonth}-01T00:00:00`);
      const toDate = new Date(`${normalized.toMonth}-01T00:00:00`);
      if (!Number.isNaN(fromDate.getTime()) && !Number.isNaN(toDate.getTime())) {
        return { start: startOfMonth(fromDate), end: endOfMonth(toDate) };
      }
    }
    return { start: startOfYear(anchor), end: endOfYear(anchor) };
  }
  return { start: startOfWeek(anchor), end: endOfWeek(anchor) };
};

export const getDefaultAnchor = (mode: PeriodMode) => {
  const today = new Date();
  if (mode === 'daily') return startOfDay(today);
  if (mode === 'monthly') return startOfMonth(today);
  if (mode === 'yearly') return startOfYear(today);
  return startOfWeek(today);
};

export const shiftPeriod = (mode: PeriodMode, anchor: Date, direction: -1 | 1) => {
  const next = new Date(anchor);
  if (mode === 'daily') {
    next.setDate(next.getDate() + direction);
    return startOfDay(next);
  }
  if (mode === 'monthly') {
    next.setMonth(next.getMonth() + direction);
    return startOfMonth(next);
  }
  if (mode === 'yearly') {
    next.setFullYear(next.getFullYear() + direction);
    return startOfYear(next);
  }
  next.setDate(next.getDate() + direction * 7);
  return startOfWeek(next);
};

export const formatPeriodLabel = (mode: PeriodMode, anchor: Date, yearlyRange?: YearlyRange | null) => {
  const { start, end } = getPeriodRange(mode, anchor, yearlyRange);
  if (mode === 'daily') {
    return start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  if (mode === 'monthly') {
    return start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }
  if (mode === 'yearly') {
    if (!yearlyRange) {
      return String(start.getFullYear());
    }
    const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
    if (sameMonth) {
      return start.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    }
    if (start.getFullYear() === end.getFullYear()) {
      const fromText = start.toLocaleDateString('en-US', { month: 'short' });
      const toText = end.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      return `${fromText} – ${toText}`;
    }
    const fromText = start.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const toText = end.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    return `${fromText} – ${toText}`;
  }
  const startText = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endText = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${startText} – ${endText}`;
};

export const formatDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getPeriodKey = (mode: PeriodMode, start: Date, end: Date) =>
  `${mode}:${formatDateKey(start)}:${formatDateKey(end)}`;

export const isDateInPeriod = (dateStr: string, start: Date, end: Date) => {
  const expenseDate = new Date(`${dateStr}T12:00:00`);
  return expenseDate >= start && expenseDate <= end;
};

export const anchorFromPickerValue = (mode: PeriodMode, value: string): Date | null => {
  if (!value) return null;
  if (mode === 'monthly') {
    const parsed = new Date(`${value}-01T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : startOfMonth(parsed);
  }
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return mode === 'daily' ? startOfDay(parsed) : startOfWeek(parsed);
};
