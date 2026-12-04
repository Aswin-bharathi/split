import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { PERIOD_MODES, type PeriodMode } from '../lib/period';

type PeriodFilterProps = {
  mode: PeriodMode;
  onChange: (mode: PeriodMode) => void;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
};

export function PeriodFilter({ mode, onChange, open, onToggle, onClose }: PeriodFilterProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open, onClose]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={onToggle}
        aria-label="Period filter"
        title={`Period: ${PERIOD_MODES.find((p) => p.mode === mode)?.label}`}
        className={`grid place-items-center rounded-lg p-1.5 text-inkMuted transition hover:bg-surface2 hover:text-ink ${open ? 'bg-brandSoft text-brandText' : ''}`}
      >
        <SlidersHorizontal size={22} />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 min-w-[10.5rem] overflow-hidden rounded-xl border border-lineStrong bg-surface shadow-xl">
          <p className="border-b border-line px-4 py-2 text-xs font-bold uppercase tracking-wide text-inkMuted">View by</p>
          {PERIOD_MODES.map(({ mode: option, label }) => (
            <button
              key={option}
              className={`block w-full px-4 py-2.5 text-left text-base font-semibold transition hover:bg-surface2 ${
                mode === option ? 'bg-brandSoft text-brandText' : 'text-ink'
              }`}
              onClick={() => {
                onChange(option);
                onClose();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
