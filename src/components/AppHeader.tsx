import { Calendar, ChevronLeft, ChevronRight, Menu, Moon, RefreshCw, Search, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { currency } from '../lib/utils';
import { anchorFromPickerValue, formatDateKey, formatPeriodLabel, getDefaultAnchor, type PeriodMode } from '../lib/period';
import type { ThemeMode } from '../lib/theme';
import { PeriodFilter } from './PeriodFilter';

function SummaryMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line bg-surface2/70 p-3.5 shadow-card lg:p-4">
      <p className="text-[clamp(0.8rem,3.2vw,0.9rem)] font-semibold uppercase tracking-wider text-inkMuted">{label}</p>
      <p className="mt-1 text-[clamp(1.35rem,6vw,1.875rem)] font-bold tabular-nums text-negative">{currency.format(value)}</p>
    </div>
  );
}

export function AppHeader({
  groupName, totalExpense, periodMode, periodAnchor, periodLabel, searchOpen, searchTerm, categoryFilter,
  periodFilterOpen, activeGroupId, groups, onGroupChange,
  onPrevPeriod, onNextPeriod, onSelectPeriodAnchor, onToggleSearch, onSearchChange, onClearCategoryFilter,
  onPeriodModeChange, onTogglePeriodFilter, onClosePeriodFilter,
  onMenu, theme, onToggleTheme, onRefresh, refreshing = false, showGroupSelect = true, apiConnected = false
}: {
  groupName: string; totalExpense: number; periodMode: PeriodMode; periodAnchor: Date; periodLabel: string;
  searchOpen: boolean; searchTerm: string; categoryFilter: string | null; periodFilterOpen: boolean;
  activeGroupId: string; groups: { id: string; name: string }[]; onGroupChange: (id: string) => void;
  onPrevPeriod: () => void; onNextPeriod: () => void; onSelectPeriodAnchor: (anchor: Date) => void; onToggleSearch: () => void;
  onSearchChange: (v: string) => void; onClearCategoryFilter: () => void;
  onPeriodModeChange: (mode: PeriodMode) => void; onTogglePeriodFilter: () => void; onClosePeriodFilter: () => void;
  onMenu: () => void; theme: ThemeMode; onToggleTheme: () => void; onRefresh?: () => void; refreshing?: boolean; showGroupSelect?: boolean; apiConnected?: boolean;
}) {
  const modeLabel = periodMode.charAt(0).toUpperCase() + periodMode.slice(1);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const calendarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!calendarOpen) return;
    const handleClick = (event: MouseEvent) => {
      if (calendarRef.current && !calendarRef.current.contains(event.target as Node)) {
        setCalendarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [calendarOpen]);

  const pickerValue =
    periodMode === 'monthly'
      ? formatDateKey(periodAnchor).slice(0, 7)
      : formatDateKey(periodAnchor);

  return (
    <header className="border-b border-line bg-header px-4 pb-5 pt-5 shadow-card sm:px-6 sm:pb-6 sm:pt-7 lg:rounded-b-2xl lg:border-x lg:px-8">
      {apiConnected && (
        <p className="mb-3 flex items-center gap-2 text-xs font-medium text-positive lg:hidden">
          <span className="size-2 rounded-full bg-positive" />
          MongoDB connected
        </p>
      )}
      <div className="mb-5 flex items-center justify-between gap-3 sm:mb-6">
        <button className="rounded-lg p-1 text-inkMuted transition hover:bg-surface2 hover:text-ink lg:hidden" aria-label="Menu" onClick={onMenu}>
          <Menu size={28} />
        </button>
        <div className="flex flex-1 items-center justify-center gap-3 lg:justify-start">
          <span className="text-[clamp(1.5rem,7vw,2rem)] font-bold tracking-tight text-ink lg:hidden">SplitNest</span>
          {showGroupSelect && (
            <select
              className="max-w-36 rounded-lg border border-line bg-surface2 px-2 py-1 text-xs font-medium text-inkMuted outline-none sm:max-w-44 sm:text-sm lg:hidden"
              value={activeGroupId}
              onChange={(event) => onGroupChange(event.target.value)}
              aria-label="Group"
            >
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          )}
          <span className="hidden text-2xl font-bold tracking-tight text-ink lg:inline">{groupName}</span>
        </div>
        <div className="flex items-center gap-2">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Sync latest expenses"
              title="Sync latest expenses"
              className="rounded-xl border border-line bg-surface2 p-2 text-inkMuted transition hover:border-brand hover:text-brandText disabled:opacity-50"
            >
              <RefreshCw size={18} className={refreshing ? 'animate-spin text-brandText' : ''} />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex items-center gap-1.5 rounded-xl border border-lineStrong bg-surface2 px-2.5 py-2 text-xs font-semibold text-ink transition hover:border-brand hover:text-brandText"
          >
            {theme === 'dark' ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-brandText" />}
            <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            className="rounded-xl border border-line bg-surface2 p-2 text-inkMuted transition hover:border-lineStrong hover:text-ink"
            onClick={onToggleSearch}
            aria-label="Search"
          >
            <Search size={22} />
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-lineStrong bg-surface2 px-3 py-2 focus-within:border-brand">
          <Search size={20} className="text-inkMuted" />
          <input
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-inkSubtle sm:text-lg"
            placeholder="Search records, accounts, notes"
            value={searchTerm}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          <button className="text-inkMuted hover:text-ink" onClick={() => onSearchChange('')} aria-label="Clear search"><X size={20} /></button>
        </div>
      )}

      {categoryFilter && (
        <div className="mb-4 flex items-center gap-2">
          <span className="rounded-lg border border-brand/40 bg-brandSoft px-3 py-1 text-sm font-medium text-brandText">Filter: {categoryFilter}</span>
          <button className="my-btn px-3 py-1 text-sm" onClick={onClearCategoryFilter}>Clear</button>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between gap-2">
        <span className="rounded-lg border border-line bg-surface2 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-inkMuted">
          {modeLabel} view · Mon–Sun weeks
        </span>
      </div>

      <div className="mb-6 grid grid-cols-[36px_1fr_36px_36px_36px] items-center gap-1 text-center sm:grid-cols-[44px_1fr_44px_44px_44px] sm:gap-2 lg:max-w-2xl">
        <button className="rounded-lg p-1 text-inkMuted transition hover:bg-surface2 hover:text-ink" onClick={onPrevPeriod} aria-label="Previous period">
          <ChevronLeft className="mx-auto" size={26} />
        </button>
        <p className="truncate text-[clamp(1.15rem,5vw,1.5rem)] font-semibold text-ink">{periodLabel}</p>
        <button className="rounded-lg p-1 text-inkMuted transition hover:bg-surface2 hover:text-ink" onClick={onNextPeriod} aria-label="Next period">
          <ChevronRight className="mx-auto" size={26} />
        </button>
        <div className="relative" ref={calendarRef}>
          <button
            type="button"
            onClick={() => setCalendarOpen((open) => !open)}
            aria-label="Jump to date or period"
            title={
              periodMode === 'daily'
                ? 'Choose date'
                : periodMode === 'weekly'
                  ? 'Choose week range'
                  : 'Choose month'
            }
            className={`grid place-items-center rounded-lg p-1.5 text-inkMuted transition hover:bg-surface2 hover:text-ink ${
              calendarOpen ? 'bg-brandSoft text-brandText' : ''
            }`}
          >
            <Calendar size={21} />
          </button>
          {calendarOpen && (
            <div className="absolute right-0 top-full z-20 mt-2 w-64 space-y-3 rounded-xl border border-lineStrong bg-surface p-3.5 text-left shadow-xl">
              <p className="text-xs font-bold uppercase tracking-wide text-inkMuted">
                {periodMode === 'daily'
                  ? 'Choose Date'
                  : periodMode === 'weekly'
                    ? 'Choose Any Day in Week'
                    : 'Choose Month'}
              </p>
              <input
                type={periodMode === 'monthly' ? 'month' : 'date'}
                value={pickerValue}
                onChange={(event) => {
                  const next = anchorFromPickerValue(periodMode, event.target.value);
                  if (next) {
                    onSelectPeriodAnchor(next);
                    setCalendarOpen(false);
                  }
                }}
                className="my-input min-h-10 w-full px-3 py-1.5 text-sm"
              />
              {periodMode === 'weekly' && (
                <p className="text-[11px] text-inkMuted">
                  Active week: <span className="font-semibold text-ink">{formatPeriodLabel('weekly', periodAnchor)}</span>
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  onSelectPeriodAnchor(getDefaultAnchor(periodMode));
                  setCalendarOpen(false);
                }}
                className="my-btn w-full py-1.5 text-xs"
              >
                {periodMode === 'daily' ? 'Jump to Today' : periodMode === 'weekly' ? 'Jump to This Week' : 'Jump to This Month'}
              </button>
            </div>
          )}
        </div>
        <PeriodFilter
          mode={periodMode}
          onChange={onPeriodModeChange}
          open={periodFilterOpen}
          onToggle={onTogglePeriodFilter}
          onClose={onClosePeriodFilter}
        />
      </div>

      <div className="grid max-w-md grid-cols-1 gap-4 text-center lg:max-w-sm">
        <SummaryMetric label="TOTAL EXPENSE" value={totalExpense} />
      </div>
    </header>
  );
}
