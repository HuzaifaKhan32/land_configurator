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
    label: 'All',
    dotClass: 'bg-[#8d806e]',
    activeClass: 'bg-[#262019] text-[#fbf8f2] shadow-sm',
  },
  {
    value: 'available',
    label: 'Available',
    dotClass: 'bg-emerald-600',
    activeClass: 'bg-[#245539] text-[#fbf8f2] shadow-sm',
  },
  {
    value: 'reserved',
    label: 'Reserved',
    dotClass: 'bg-amber-600',
    activeClass: 'bg-amber-700 text-[#fbf8f2] shadow-sm',
  },
  {
    value: 'sold',
    label: 'Sold',
    dotClass: 'bg-[#8d806e]',
    activeClass: 'bg-[#5c5144] text-[#fbf8f2] shadow-sm',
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
    sold: plots.filter((p) => p.status === 'sold').length,
  };

  return (
    <div
      role="tablist"
      aria-label="Filter plots by availability status"
      className={`custom-scrollbar inline-flex max-w-[calc(100vw-24px)] flex-nowrap items-center gap-0.5 overflow-x-auto rounded-full border border-[#c5b69d]/90 bg-[#f4ecdd]/95 p-1 shadow-glass backdrop-blur-2xl sm:gap-1 sm:p-1.5 ${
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
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold transition-all duration-150 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-[13px] ${
              isActive
                ? option.activeClass
                : 'text-[#4e4438] hover:bg-[#ebe0cb]/85 hover:text-[#262019]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2 ${
                isActive ? 'bg-[#fbf8f2]/90' : option.dotClass
              }`}
            />
            <span>{option.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums sm:text-[11px] ${
                isActive
                  ? 'bg-white/20 text-[#fbf8f2]'
                  : 'bg-[#e5d9c3] text-[#5c5144]'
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
