'use client';

import type { DiscoveredPlot, StatusFilter } from '@/types/plot';

interface StatusFilterBarProps {
  plots: DiscoveredPlot[];
  activeFilter: StatusFilter;
  onFilterChange: (filter: StatusFilter) => void;
  disabled?: boolean;
}

const FILTER_OPTIONS: Array<{
  value: StatusFilter;
  label: string;
  dotClass: string;
  activeClass: string;
}> = [
  {
    value: 'all',
    label: 'All Plots',
    dotClass: 'bg-[#e5be67]',
    activeClass:
      'bg-gradient-to-r from-[#e5be67] to-[#cfa044] text-[#1a140c] font-bold shadow-md shadow-amber-950/30',
  },
  {
    value: 'available',
    label: 'Available',
    dotClass: 'bg-emerald-400',
    activeClass:
      'bg-gradient-to-r from-emerald-600 to-emerald-700 text-[#fbfaf6] font-bold shadow-md shadow-emerald-950/40',
  },
  {
    value: 'reserved',
    label: 'Reserved',
    dotClass: 'bg-amber-400',
    activeClass:
      'bg-gradient-to-r from-amber-500 to-amber-600 text-[#1a140c] font-bold shadow-md shadow-amber-950/30',
  },
];

export function StatusFilterBar({
  plots,
  activeFilter,
  onFilterChange,
  disabled = false,
}: StatusFilterBarProps) {
  const counts: Record<StatusFilter, number> = {
    all: plots.length,
    available: plots.filter((p) => p.status === 'available').length,
    reserved: plots.filter((p) => p.status === 'reserved').length,
  };

  return (
    <div
      role="tablist"
      aria-label="Filter plots by availability status"
      className={`custom-scrollbar inline-flex max-w-[calc(100vw-24px)] flex-nowrap items-center gap-0.5 overflow-x-auto rounded-full border border-[#d4af64]/40 bg-[#18140f]/90 p-1 shadow-2xl shadow-black/40 sm:gap-1 sm:p-1.5 sm:backdrop-blur-xl ${
        disabled ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {FILTER_OPTIONS.map((option) => {
        const isActive = activeFilter === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onFilterChange(option.value)}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-150 sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-[13px] ${
              isActive
                ? option.activeClass
                : 'text-[#e5dcc9] hover:bg-[#2a2319]/90 hover:text-[#fbf7ee]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2 ${
                isActive
                  ? option.value === 'available'
                    ? 'bg-white'
                    : 'bg-[#1a140c]/80'
                  : option.dotClass
              }`}
            />
            <span>{option.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums sm:text-[11px] ${
                isActive
                  ? option.value === 'available'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#1a140c]/15 text-[#1a140c]'
                  : 'bg-[#2a2319] text-[#e5be67]'
              }`}
            >
              {counts[option.value]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
