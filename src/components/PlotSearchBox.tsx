'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { formatPlotArea } from '@/data/plots';
import type { DiscoveredPlot, PlotStatus } from '@/types/plot';

interface PlotSearchBoxProps {
  plots: DiscoveredPlot[];
  selectedPlotName: string | null;
  onSelectPlot: (meshName: string) => void;
}

const STATUS_META: Record<PlotStatus, { label: string; dotClass: string; textClass: string }> = {
  available: {
    label: 'Available',
    dotClass: 'bg-emerald-600',
    textClass: 'text-[#1d4b31]',
  },
  reserved: {
    label: 'Reserved',
    dotClass: 'bg-amber-600',
    textClass: 'text-amber-800',
  },
  sold: {
    label: 'Sold',
    dotClass: 'bg-[#8d806e]',
    textClass: 'text-[#5c5144]',
  },
};

function extractPlotNumber(plot: DiscoveredPlot): number | null {
  const match = plot.code.match(/\d+/);
  return match ? Number(match[0]) : null;
}

export function PlotSearchBox({
  plots,
  selectedPlotName,
  onSelectPlot,
}: PlotSearchBoxProps) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/[^\d]/g, '');

    if (!q) {
      return [...plots].sort((a, b) => {
        const numA = extractPlotNumber(a);
        const numB = extractPlotNumber(b);
        if (numA !== null && numB !== null) return numA - numB;
        if (numA !== null) return -1;
        if (numB !== null) return 1;
        return a.code.localeCompare(b.code);
      });
    }

    const scored: Array<{ plot: DiscoveredPlot; score: number; num: number }> = [];

    for (const plot of plots) {
      const numVal = extractPlotNumber(plot);
      const numStr = numVal !== null ? String(numVal) : '';
      const codeLower = plot.code.toLowerCase();
      const titleLower = plot.title.toLowerCase();
      const typeLower = plot.type.toLowerCase();
      const statusLower = plot.status.toLowerCase();

      let score = -1;
      if (digits && numStr === digits) {
        score = 0;
      } else if (digits && numStr.startsWith(digits)) {
        score = 1;
      } else if (digits && numStr.includes(digits)) {
        score = 2;
      } else if (
        codeLower.includes(q) ||
        titleLower.includes(q) ||
        typeLower.includes(q) ||
        statusLower.includes(q)
      ) {
        score = 3;
      }

      if (score !== -1) {
        scored.push({ plot, score, num: numVal ?? 999 });
      }
    }

    scored.sort(
      (a, b) =>
        a.score - b.score ||
        a.num - b.num ||
        a.plot.code.localeCompare(b.plot.code)
    );

    return scored.map((entry) => entry.plot);
  }, [plots, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, isOpen]);

  const selectPlotAndClose = (plot: DiscoveredPlot) => {
    onSelectPlot(plot.meshName);
    setQuery('');
    setIsOpen(false);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setIsOpen(false);
      inputRef.current?.blur();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) setIsOpen(true);
      if (results.length > 0) {
        setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      }
      return;
    }

    if (e.key === 'Enter' && results.length > 0) {
      e.preventDefault();
      const target = results[activeIndex] ?? results[0];
      if (target) {
        selectPlotAndClose(target);
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {/* Expandable Cream Pill Search Input */}
      <div
        className={`group flex items-center gap-2 rounded-full border border-[#c5b69d]/90 bg-[#f4ecdd]/95 px-3 py-1.5 shadow-glass transition-all duration-300 ease-out sm:px-3.5 sm:py-2 sm:backdrop-blur-xl ${
          isOpen
            ? 'w-48 border-[#245539]/60 ring-2 ring-[#245539]/15 sm:w-72'
            : 'w-36 focus-within:w-48 focus-within:border-[#245539]/60 focus-within:ring-2 focus-within:ring-[#245539]/15 sm:w-52 sm:focus-within:w-72'
        }`}
      >
        <Search
          className={`h-3.5 w-3.5 shrink-0 transition-all duration-200 ${
            isOpen ? 'scale-105 text-[#245539]' : 'text-[#5c5144] group-focus-within:text-[#245539]'
          }`}
        />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search plot #..."
          aria-label="Search plot by number"
          aria-expanded={isOpen}
          aria-controls="plot-search-listbox"
          role="combobox"
          autoComplete="off"
          className="w-full min-w-0 bg-transparent text-xs font-medium text-[#262019] placeholder:text-[#7c6f5e] focus:outline-none sm:text-[13px]"
        />
        <button
          type="button"
          onClick={() => {
            setQuery('');
            inputRef.current?.focus();
          }}
          aria-label="Clear plot search"
          tabIndex={query ? 0 : -1}
          className={`shrink-0 rounded-full p-0.5 text-[#6d6152] transition-all duration-200 hover:bg-[#e3dac7] hover:text-[#262019] ${
            query ? 'scale-100 opacity-100' : 'pointer-events-none scale-75 opacity-0'
          }`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Smoothly Animated Results Dropdown (always mounted for fluid enter/exit) */}
      <div
        id="plot-search-listbox"
        role="listbox"
        aria-hidden={!isOpen}
        className={`absolute right-0 top-full z-40 mt-2 w-72 origin-top overflow-hidden rounded-2xl border border-[#c9bda8]/95 bg-[#f6f1e7]/95 text-[#262019] shadow-glass transition-all duration-200 ease-out sm:w-80 sm:backdrop-blur-xl ${
          isOpen
            ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
            : 'pointer-events-none -translate-y-2 scale-[0.97] opacity-0'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#d8cdba] px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#6d6152]">
          <span>{query.trim() ? 'Matching Plots' : 'All Plots'}</span>
          <span className="tabular-nums text-[#245539]">{results.length} found</span>
        </div>

        <div className="custom-scrollbar max-h-64 overflow-y-auto p-1.5">
          {results.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-[#6d6152]">
              No plot found for &ldquo;<span className="font-semibold text-[#262019]">{query}</span>&rdquo;
            </div>
          ) : (
            results.map((plot, idx) => {
              const num = extractPlotNumber(plot);
              const meta = STATUS_META[plot.status];
              const isSelected = selectedPlotName === plot.meshName;
              const isHighlighted = idx === activeIndex;

              return (
                <button
                  key={plot.meshName}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectPlotAndClose(plot)}
                  className={`group flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-all duration-150 ${
                    isSelected
                      ? 'bg-[#245539]/12 text-[#1d4b31]'
                      : isHighlighted
                        ? 'bg-[#ebe0cb]/85 text-[#262019]'
                        : 'hover:bg-[#ebe0cb]/65'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold tabular-nums transition-colors duration-150 ${
                        isSelected
                          ? 'border-[#245539]/30 bg-[#245539] text-[#fbf8f2]'
                          : 'border-[#d7ccb8] bg-[#fbf8f2] text-[#262019] group-hover:border-[#b7a88e]'
                      }`}
                    >
                      {num !== null ? `#${num}` : 'Agri'}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold text-[#262019]">
                          {plot.code}
                        </span>
                        <span className={`inline-flex items-center gap-1 text-[10px] font-semibold ${meta.textClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-[#6d6152]">
                        {formatPlotArea(plot)}
                        {plot.facing ? ` · ${plot.facing}` : ''}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#6d6152] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#245539]" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
