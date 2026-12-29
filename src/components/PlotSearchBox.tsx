'use client';

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { formatPlotArea } from '@/data/plots';
import type { DiscoveredPlot, PlotStatus } from '@/types/plot';

interface PlotSearchBoxProps {
  plots: DiscoveredPlot[];
  selectedPlotName: string | null;
  onSelectPlot: (meshName: string) => void;
  isExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  disabled?: boolean;
}

const STATUS_META: Record<PlotStatus, { label: string; dotClass: string; textClass: string }> = {
  available: {
    label: 'Available',
    dotClass: 'bg-emerald-600',
    textClass: 'text-emerald-900',
  },
  reserved: {
    label: 'Reserved',
    dotClass: 'bg-orange-600',
    textClass: 'text-orange-900',
  },
};

function extractPlotNumber(plot: DiscoveredPlot): number | null {
  const match = plot.code.match(/\d+/);
  return match ? Number(match[0]) : null;
}

export const PlotSearchBox = memo(function PlotSearchBox({
  plots,
  selectedPlotName,
  onSelectPlot,
  isExpanded = false,
  onExpandedChange,
  disabled = false,
}: PlotSearchBoxProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [shouldRenderList, setShouldRenderList] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusTimerRef = useRef<number | null>(null);
  const unmountTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    if (unmountTimerRef.current !== null) {
      window.clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  // Mount result options immediately on open; unmount cleanly after exit transition finishes
  useEffect(() => {
    if (isExpanded) {
      if (unmountTimerRef.current !== null) {
        window.clearTimeout(unmountTimerRef.current);
        unmountTimerRef.current = null;
      }
      setShouldRenderList(true);
    } else if (shouldRenderList) {
      unmountTimerRef.current = window.setTimeout(() => {
        setShouldRenderList(false);
        unmountTimerRef.current = null;
      }, 220);
    }
  }, [isExpanded, shouldRenderList]);

  const collapseSearch = useCallback(() => {
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    setQuery('');
    inputRef.current?.blur();
    onExpandedChange?.(false);
  }, [onExpandedChange]);

  const expandSearch = useCallback(() => {
    if (disabled) return;
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    setShouldRenderList(true);
    onExpandedChange?.(true);
    const delayMs =
      typeof window !== 'undefined' && window.innerWidth < 768 ? 250 : 60;
    focusTimerRef.current = window.setTimeout(() => {
      inputRef.current?.focus();
      focusTimerRef.current = null;
    }, delayMs);
  }, [disabled, onExpandedChange]);

  const toggleSearch = useCallback(() => {
    if (disabled) return;
    if (isExpanded) {
      collapseSearch();
    } else {
      expandSearch();
    }
  }, [collapseSearch, disabled, expandSearch, isExpanded]);

  useEffect(() => {
    if (disabled) {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      inputRef.current?.blur();
    }
  }, [disabled]);

  useEffect(() => {
    if (!isExpanded) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        collapseSearch();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [collapseSearch, isExpanded]);

  const results = useMemo(() => {
    if (!shouldRenderList) return [];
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
  }, [plots, query, shouldRenderList]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, isExpanded]);

  const selectPlotAndClose = useCallback(
    (plot: DiscoveredPlot) => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      onSelectPlot(plot.meshName);
      setQuery('');
      inputRef.current?.blur();
      onExpandedChange?.(false);
    },
    [onExpandedChange, onSelectPlot]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      collapseSearch();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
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
    <div
      ref={containerRef}
      className="pointer-events-auto relative flex w-full justify-end md:w-auto"
    >
      {/* Circular Search Toggle Button (pinned top-right on desktop; fades smoothly as bar enters on mobile) */}
      <button
        type="button"
        onClick={toggleSearch}
        disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        aria-label={isExpanded ? 'Close plot search' : 'Open plot search'}
        aria-expanded={isExpanded}
        aria-controls="plot-search-panel"
        className={`relative z-20 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-white/90 text-[#111111] backdrop-blur-sm transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 sm:h-10 sm:w-10 sm:backdrop-blur-md ${
          isExpanded
            ? 'bg-gradient-to-br from-[#fffef2] via-[#fef9c3] to-[#fde68a] shadow-[0_6px_18px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] max-md:pointer-events-none max-md:scale-90 max-md:opacity-0 max-md:delay-[130ms]'
            : 'bg-gradient-to-br from-[#f3dc9b]/[0.88] via-[#e2c06b]/[0.86] to-[#c99e46]/[0.88] shadow-[0_6px_18px_rgba(92,66,18,0.24),inset_0_1px_0_rgba(255,255,255,0.75)] hover:from-[#f8e7b4]/[0.95] hover:via-[#ecd082]/[0.94] hover:to-[#d7b058]/[0.95] max-md:delay-[120ms]'
        }`}
      >
        {isExpanded ? (
          <X className="h-4 w-4 shrink-0 text-[#111111]" />
        ) : (
          <Search className="h-4 w-4 shrink-0 text-[#111111]" />
        )}
      </button>

      {/* Static Positioner for Search Panel (mobile full-width top bar; desktop compact 25vw vertical card) */}
      <div className="pointer-events-none absolute right-0 top-0 z-30 w-full md:top-full md:mt-2.5 md:w-[clamp(250px,25vw,340px)]">
        <div
          id="plot-search-panel"
          aria-hidden={!isExpanded}
          className={`origin-right will-change-[transform,opacity] md:origin-top-right ${
            isExpanded
              ? 'pointer-events-auto translate-x-0 translate-y-0 scale-100 opacity-100 transition-[transform,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] max-md:delay-[170ms] md:delay-0'
              : 'pointer-events-none opacity-0 transition-[transform,opacity] duration-[180ms] ease-in delay-0 max-md:translate-x-2 max-md:scale-x-90 md:-translate-y-2 md:scale-95'
          }`}
        >
          {/* Unified Vertical Card on Desktop; Capsule Input + Stacked Results Card on Mobile */}
          <div className="flex flex-col gap-2 md:gap-0 md:overflow-hidden md:rounded-2xl md:border-[1.5px] md:border-white/90 md:bg-gradient-to-br md:from-[#faecc4]/[0.94] md:via-[#efd58c]/[0.92] md:to-[#d9b259]/[0.94] md:shadow-[0_18px_42px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,252,240,0.85)] md:backdrop-blur-md">
            {/* Input Row */}
            <div className="flex h-10 items-center gap-2 rounded-full border-[1.5px] border-white/90 bg-gradient-to-br from-[#fffef2]/[0.95] via-[#fef9c3]/[0.92] to-[#fde68a]/[0.94] px-3 text-[#111111] shadow-[0_10px_28px_rgba(92,66,18,0.25),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-sm md:m-2 md:h-9 md:rounded-xl md:border md:border-[#8a6518]/15 md:bg-[#fffef2]/[0.86] md:bg-none md:px-2.5 md:shadow-none md:backdrop-blur-none">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#4a3712]" />
              <input
                ref={inputRef}
                type="text"
                inputMode="search"
                value={query}
                disabled={disabled}
                tabIndex={isExpanded && !disabled ? 0 : -1}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Search plot #..."
                aria-label="Search plot by number"
                aria-expanded={isExpanded}
                aria-controls="plot-search-listbox"
                role="combobox"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-xs font-medium text-[#111111] placeholder:text-[#5c461a] focus:outline-none sm:text-[13px] md:text-xs"
              />

              {/* Mobile: Inline close button; Desktop: Clear query button when text entered */}
              <button
                type="button"
                onClick={collapseSearch}
                aria-label="Close plot search"
                tabIndex={isExpanded && !disabled ? 0 : -1}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#d4af64]/60 bg-gradient-to-br from-[#f3dc9b]/90 to-[#d4af64]/90 text-[#111111] transition-transform duration-150 active:scale-95 md:hidden"
              >
                <X className="h-3.5 w-3.5" />
              </button>

              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search query"
                  className="hidden h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#111111]/10 text-[#111111] transition-colors hover:bg-[#111111]/20 md:flex"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Compact Scrollable Results Card */}
            <div
              id="plot-search-listbox"
              role="listbox"
              className="overflow-hidden rounded-2xl border-[1.5px] border-white/90 bg-gradient-to-br from-[#faecc4]/[0.94] via-[#efd58c]/[0.92] to-[#d9b259]/[0.94] text-[#111111] shadow-[0_18px_42px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,252,240,0.8)] backdrop-blur-sm md:rounded-none md:border-0 md:border-t md:border-[#8a6518]/15 md:bg-none md:shadow-none md:backdrop-blur-none"
            >
              <div className="flex items-center justify-between border-b border-[#8a6518]/15 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4a3712]">
                <span>{query.trim() ? 'Matching Plots' : 'All Plots'}</span>
                <span className="tabular-nums text-[#111111]">{results.length} found</span>
              </div>

              {shouldRenderList && (
                <div className="custom-scrollbar max-h-[min(48dvh,15rem)] overflow-y-auto p-1.5 md:max-h-[min(38dvh,13.5rem)]">
                  {results.length === 0 ? (
                    <div className="px-3 py-5 text-center text-xs text-[#4a3712]">
                      No plot found for &ldquo;
                      <span className="font-semibold text-[#111111]">{query}</span>&rdquo;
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
                          className={`group flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition-colors duration-150 ${
                            isSelected
                              ? 'bg-gradient-to-r from-[#fffef2]/[0.88] to-[#fef9c3]/[0.82] text-[#111111] ring-1 ring-[#fef08a]'
                              : isHighlighted
                                ? 'bg-[#fffef2]/[0.62] text-[#111111]'
                                : 'hover:bg-[#fffef2]/[0.48]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums transition-colors duration-150 ${
                                isSelected
                                  ? 'bg-[#111111] text-[#fef9c3]'
                                  : 'border border-[#8a6518]/15 bg-[#fffef2]/[0.68] text-[#111111] group-hover:bg-[#fffef2]/[0.88]'
                              }`}
                            >
                              {num !== null ? `#${num}` : 'Agri'}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-bold text-[#111111]">
                                  {plot.code}
                                </span>
                                <span
                                  className={`inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold ${meta.textClass}`}
                                >
                                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                                  {meta.label}
                                </span>
                              </div>
                              <div className="truncate text-[10.5px] text-[#4a3712]">
                                {formatPlotArea(plot)}
                                {plot.facing ? ` · ${plot.facing}` : ''}
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#4a3712] transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#111111]" />
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
