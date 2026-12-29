'use client';

import { memo } from 'react';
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
}> = [
  {
    value: 'all',
    label: 'All Plots',
    dotClass: 'bg-[#18181b]',
  },
  {
    value: 'available',
    label: 'Available',
    dotClass: 'bg-emerald-600',
  },
  {
    value: 'reserved',
    label: 'Reserved',
    dotClass: 'bg-orange-600',
  },
];

const ACTIVE_TAB_CLASS =
  'bg-gradient-to-br from-[#fffef2] via-[#fef9c3] to-[#fde68a] text-[#111111] ring-1 ring-white/90 shadow-[0_2px_10px_rgba(254,240,138,0.55),inset_0_1px_0_rgba(255,255,255,0.9)]';
const IDLE_TAB_CLASS =
  'bg-transparent text-[#111111]/90 hover:bg-[#fffef2]/35 hover:text-[#111111]';

export const StatusFilterBar = memo(function StatusFilterBar({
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
      className={`custom-scrollbar inline-flex max-w-[calc(100vw-24px)] flex-nowrap items-center gap-1 overflow-x-auto rounded-full border-[1.5px] border-white/90 bg-gradient-to-br from-[#f3dc9b]/[0.88] via-[#e2c06b]/[0.86] to-[#c99e46]/[0.88] p-1 shadow-[0_8px_24px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-sm sm:backdrop-blur-md ${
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
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold tracking-[0.02em] text-[#111111] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 sm:gap-2 sm:px-4 sm:py-2 sm:text-xs ${
              isActive ? ACTIVE_TAB_CLASS : IDLE_TAB_CLASS
            }`}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ring-1 ring-black/15 ${option.dotClass}`}
            />
            <span>{option.label}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none ${
                isActive ? 'bg-[#111111]/10 text-[#111111]' : 'bg-[#fffef2]/45 text-[#111111]'
              }`}
            >
              {counts[option.value]}
            </span>
          </button>
        );
      })}
    </div>
  );
});
