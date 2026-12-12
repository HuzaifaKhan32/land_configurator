'use client';

import type { DiscoveredPlot, StatusFilter } from '@/types/plot';

interface StatusFilterBarProps {
  plots: DiscoveredPlot[];
  activeFilter: StatusFilter;
  onFilterChange: (filter: StatusFilter) => void;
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
      className="pointer-events-auto inline-flex flex-wrap items-center gap-1 rounded-full border border-[#c5b69d]/90 bg-[#f4ecdd]/95 p-1.5 shadow-glass backdrop-blur-2xl"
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
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-150 sm:text-[13px] ${
              isActive
                ? option.activeClass
                : 'text-[#4e4438] hover:bg-[#ebe0cb]/85 hover:text-[#262019]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isActive ? 'bg-[#fbf8f2]/90' : option.dotClass
              }`}
            />
            <span>{option.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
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
