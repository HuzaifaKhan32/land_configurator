'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { formatPlotArea } from '@/data/plots';
import type { DiscoveredPlot, PlotStatus } from '@/types/plot';

interface PlotSearchBoxProps {
  plots: DiscoveredPlot[];
  selectedPlotName: string | null;
  onSelectPlot: (meshName: string) => void;
  isMobileExpanded?: boolean;
  onMobileExpandedChange?: (expanded: boolean) => void;
  disabled?: boolean;
}

const STATUS_META: Record<PlotStatus, { label: string; dotClass: string; textClass: string }> = {
  available: {
    label: 'Available',
    dotClass: 'bg-emerald-400',
    textClass: 'text-emerald-300',
  },
  reserved: {
    label: 'Reserved',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-300',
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
  isMobileExpanded = false,
  onMobileExpandedChange,
  disabled = false,
}: PlotSearchBoxProps) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusTimerRef = useRef<number | null>(null);

  const clearFocusTimer = useCallback(() => {
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearFocusTimer();
    };
  }, [clearFocusTimer]);

  const collapseMobileSearch = useCallback(() => {
    clearFocusTimer();
    setQuery('');
    setIsOpen(false);
    inputRef.current?.blur();
    onMobileExpandedChange?.(false);
  }, [clearFocusTimer, onMobileExpandedChange]);

  const openMobileSearch = useCallback(() => {
    if (disabled) return;
    clearFocusTimer();
    onMobileExpandedChange?.(true);
    setIsOpen(true);
    focusTimerRef.current = window.setTimeout(() => {
      inputRef.current?.focus();
      focusTimerRef.current = null;
    }, 120);
  }, [clearFocusTimer, disabled, onMobileExpandedChange]);

  useEffect(() => {
    if (disabled) {
      clearFocusTimer();
      setIsOpen(false);
      inputRef.current?.blur();
    }
  }, [clearFocusTimer, disabled]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        if (isMobileExpanded) {
          clearFocusTimer();
          setQuery('');
          inputRef.current?.blur();
          onMobileExpandedChange?.(false);
        }
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [clearFocusTimer, isMobileExpanded, onMobileExpandedChange]);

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
    clearFocusTimer();
    onSelectPlot(plot.meshName);
    setQuery('');
    setIsOpen(false);
    onMobileExpandedChange?.(false);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      clearFocusTimer();
      setIsOpen(false);
      inputRef.current?.blur();
      if (isMobileExpanded) {
        onMobileExpandedChange?.(false);
      }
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

  const handleSearchIconClick = () => {
    if (disabled) return;
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      if (!isMobileExpanded) {
        openMobileSearch();
      } else {
        inputRef.current?.focus();
      }
      return;
    }
    setIsOpen(true);
    inputRef.current?.focus();
  };

  const isHighlightedBorder = isOpen || isMobileExpanded;

  return (
    <div
      ref={containerRef}
      className={`pointer-events-auto relative transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isMobileExpanded
          ? 'w-full md:w-44 lg:w-52 xl:w-60'
          : isOpen
            ? 'w-8 sm:w-9 md:w-44 lg:w-52 xl:w-60'
            : 'w-8 sm:w-9 md:w-36 lg:w-44 xl:w-52'
      }`}
    >
      {/* Frosted Smoked-Obsidian Glass Search Input / Mobile Circular Icon Trigger */}
      <div
        onClick={() => {
          if (
            !disabled &&
            !isMobileExpanded &&
            typeof window !== 'undefined' &&
            window.innerWidth < 768
          ) {
            openMobileSearch();
          }
        }}
        className={`group flex w-full items-center rounded-full border text-[#fbf7ee] shadow-[inset_0_1px_0_rgba(255,248,230,0.12),0_6px_20px_rgba(0,0,0,0.32)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isHighlightedBorder
            ? 'border-[#e8cc86]/90 bg-[#12100d]/85 ring-1 ring-[#e5be67]/25'
            : 'border-[#d4af64]/55 bg-[#12100d]/[0.72] hover:border-[#e5ca89]/80'
        } ${
          isMobileExpanded
            ? 'h-9 justify-start gap-2 px-3 sm:h-10 md:h-9 md:px-3'
            : 'h-8 cursor-pointer justify-center px-0 sm:h-9 md:h-9 md:cursor-default md:justify-start md:gap-2 md:px-3'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleSearchIconClick();
          }}
          disabled={disabled}
          tabIndex={disabled ? -1 : 0}
          aria-label={isMobileExpanded ? 'Focus plot search' : 'Open plot search'}
          aria-expanded={isMobileExpanded}
          className="flex shrink-0 items-center justify-center rounded-full p-0.5 transition-transform duration-200 active:scale-95 focus:outline-none"
        >
          <Search
            className={`h-3.5 w-3.5 shrink-0 transition-colors duration-200 ${
              isHighlightedBorder
                ? 'text-[#e8cc86]'
                : 'text-[#dfc07a] md:text-[#cfc3ac] md:group-focus-within:text-[#e8cc86]'
            }`}
          />
        </button>

        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          value={query}
          disabled={disabled}
          tabIndex={disabled ? -1 : undefined}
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
          className={`min-w-0 bg-transparent text-xs font-medium text-[#fbf7ee] placeholder:text-[#a89c86] transition-opacity duration-200 focus:outline-none md:pointer-events-auto md:flex-1 md:opacity-100 ${
            isMobileExpanded
              ? 'pointer-events-auto flex-1 opacity-100 delay-75'
              : 'max-md:pointer-events-none max-md:w-0 max-md:flex-none max-md:opacity-0'
          }`}
        />

        {/* Desktop Clear Query Button */}
        <button
          type="button"
          onClick={() => {
            setQuery('');
            inputRef.current?.focus();
          }}
          aria-label="Clear plot search"
          tabIndex={query && !disabled ? 0 : -1}
          className={`hidden shrink-0 rounded-full p-0.5 text-[#c9bea8] transition-all duration-200 hover:bg-[#2a2319] hover:text-[#fbf7ee] md:inline-flex ${
            query ? 'scale-100 opacity-100' : 'pointer-events-none scale-75 opacity-0'
          }`}
        >
          <X className="h-3.5 w-3.5" />
        </button>

        {/* Mobile Collapse Search Cross Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            collapseMobileSearch();
          }}
          aria-label="Collapse plot search"
          tabIndex={isMobileExpanded && !disabled ? 0 : -1}
          className={`flex shrink-0 items-center justify-center rounded-full border border-[#d4af64]/45 bg-[#241e16] text-[#e5be67] transition-all duration-200 hover:bg-[#32291d] hover:text-[#fbf7ee] active:scale-95 md:hidden ${
            isMobileExpanded
              ? 'h-6 w-6 scale-100 opacity-100'
              : 'pointer-events-none h-0 w-0 scale-75 overflow-hidden border-0 opacity-0'
          }`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Smoothly Animated Dark-Gold Results Dropdown */}
      <div
        id="plot-search-listbox"
        role="listbox"
        aria-hidden={!isOpen}
        className={`absolute right-0 top-full z-40 mt-2 w-full origin-top overflow-hidden rounded-2xl border border-[#d4af64]/45 bg-[#12100d]/[0.88] text-[#fbf7ee] shadow-2xl shadow-black/50 backdrop-blur-2xl transition-all duration-200 ease-out md:w-80 ${
          isOpen
            ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
            : 'pointer-events-none -translate-y-2 scale-[0.97] opacity-0'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#d4af64]/20 px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#b9ac94]">
          <span>{query.trim() ? 'Matching Plots' : 'All Plots'}</span>
          <span className="tabular-nums text-[#e5be67]">{results.length} found</span>
        </div>

        <div className="custom-scrollbar max-h-[min(52dvh,16rem)] overflow-y-auto p-1.5">
          {results.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-[#b9ac94]">
              No plot found for &ldquo;<span className="font-semibold text-[#fbf7ee]">{query}</span>&rdquo;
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
                      ? 'bg-[#e5be67]/15 text-[#fbf7ee]'
                      : isHighlighted
                        ? 'bg-[#2a2319] text-[#fbf7ee]'
                        : 'hover:bg-[#231d15]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold tabular-nums transition-colors duration-150 ${
                        isSelected
                          ? 'border-[#e5be67]/60 bg-gradient-to-br from-[#e5be67] to-[#cfa044] text-[#1a140c]'
                          : 'border-[#d4af64]/25 bg-[#221d15] text-[#e5be67] group-hover:border-[#e5be67]/50'
                      }`}
                    >
                      {num !== null ? `#${num}` : 'Agri'}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold text-[#fbf7ee]">
                          {plot.code}
                        </span>
                        <span className={`inline-flex items-center gap-1 text-[10px] font-semibold ${meta.textClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-[#a89c86]">
                        {formatPlotArea(plot)}
                        {plot.facing ? ` · ${plot.facing}` : ''}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#a89c86] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#e5be67]" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
