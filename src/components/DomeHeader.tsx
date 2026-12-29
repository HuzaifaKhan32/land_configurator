'use client';

import { memo, useEffect, useState } from 'react';
import { Box, LayoutGrid, Map as MapIcon, RotateCcw } from 'lucide-react';
import { PlotSearchBox } from '@/components/PlotSearchBox';
import type { DiscoveredPlot, ViewMode } from '@/types/plot';

interface DomeHeaderProps {
  plots: DiscoveredPlot[];
  selectedPlotName: string | null;
  hasSelectedPlot: boolean;
  viewMode: ViewMode;
  isPlanOpen?: boolean;
  onSwitchViewMode: (mode: ViewMode) => void;
  onSelectPlot: (meshName: string) => void;
  onResetToOverview: () => void;
  onViewPlan: () => void;
  isRevealed?: boolean;
  isEntranceComplete?: boolean;
}

const TAB_BTN_BASE_CLASS =
  'group relative flex h-9 w-9 items-center justify-center rounded-xl text-[#111111] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 active:scale-95 sm:h-10 sm:w-10';
const TAB_BTN_ACTIVE_CLASS =
  'bg-gradient-to-br from-[#fffef2] via-[#fef9c3] to-[#fde68a] text-[#111111] ring-1 ring-white/90 shadow-[0_2px_10px_rgba(254,240,138,0.55),inset_0_1px_0_rgba(255,255,255,0.9)]';
const TAB_BTN_IDLE_CLASS =
  'bg-transparent text-[#111111] hover:bg-[#fffef2]/35';
const TOOLTIP_CLASS =
  'pointer-events-none absolute left-full top-1/2 ml-3 hidden -translate-y-1/2 whitespace-nowrap rounded-full border border-white/90 bg-gradient-to-br from-[#fffef2]/[0.94] via-[#fef9c3]/[0.92] to-[#fde68a]/[0.94] px-2.5 py-1 text-[10.5px] font-semibold text-[#111111] opacity-0 shadow-[0_6px_16px_rgba(92,66,18,0.22)] backdrop-blur-sm transition-all duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 sm:block';

const OMEGA_CLIP_PATH =
  'M 0.13125 0.93878 C 0.20625 0.93878, 0.23125 0.83673, 0.25625 0.63265 C 0.29375 0.30612, 0.36875 0.06122, 0.5 0.06122 C 0.63125 0.06122, 0.70625 0.30612, 0.74375 0.63265 C 0.76875 0.83673, 0.79375 0.93878, 0.86875 0.93878 Z';

const OMEGA_CONTOUR_PATH =
  'M 12 92 L 42 92 C 66 92, 74 82, 82 62 C 94 30, 118 6, 160 6 C 202 6, 226 30, 238 62 C 246 82, 254 92, 278 92 L 308 92';

const OMEGA_INNER_HIGHLIGHT_PATH =
  'M 78 72 C 92 36, 118 10, 160 10 C 202 10, 228 36, 242 72';

export const DomeHeader = memo(function DomeHeader({
  plots,
  selectedPlotName,
  hasSelectedPlot,
  viewMode,
  isPlanOpen = false,
  onSwitchViewMode,
  onSelectPlot,
  onResetToOverview,
  onViewPlan,
  isRevealed = true,
  isEntranceComplete = true,
}: DomeHeaderProps) {
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);

  useEffect(() => {
    if (hasSelectedPlot) {
      setIsSearchExpanded(false);
    }
  }, [hasSelectedPlot]);

  const isHeaderVisible = isRevealed && !hasSelectedPlot;
  const isAerialActive = viewMode === '3d' && !isPlanOpen;
  const isTopActive = viewMode === 'top' && !isPlanOpen;

  // On desktop (md+), logo & left tab bar remain visible while search card is open.
  // On mobile (< md), they exit first and re-enter after the search bar collapses.
  const logoAnimClass = !isEntranceComplete
    ? 'transition-[transform,opacity] duration-700 delay-[120ms]'
    : isSearchExpanded
      ? 'transition-[transform,opacity] duration-[180ms] delay-0'
      : 'transition-[transform,opacity] duration-[240ms] delay-0 max-md:delay-[170ms]';

  const navAnimClass = !isEntranceComplete
    ? 'transition-[transform,opacity] duration-[600ms] delay-[300ms]'
    : isSearchExpanded
      ? 'transition-[transform,opacity] duration-[180ms] delay-0'
      : 'transition-[transform,opacity] duration-[240ms] delay-0 max-md:delay-[170ms]';

  return (
    <>
      <header
        aria-hidden={!isHeaderVisible || undefined}
        className="pointer-events-none fixed left-[calc(env(safe-area-inset-left)+0.75rem)] right-[calc(env(safe-area-inset-right)+0.75rem)] top-[calc(env(safe-area-inset-top)+0.625rem)] z-30 sm:left-4 sm:right-4 sm:top-[calc(env(safe-area-inset-top)+0.875rem)] lg:left-5 lg:right-5"
      >
        {/* Shared normalized clipPath for Omega dome frosted glass */}
        <svg width="0" height="0" aria-hidden="true" className="absolute">
          <defs>
            <clipPath id="omegaLogoGlassClip" clipPathUnits="objectBoundingBox">
              <path d={OMEGA_CLIP_PATH} />
            </clipPath>
          </defs>
        </svg>

        <div className="relative flex min-h-[58px] w-full items-center justify-center sm:min-h-[68px] md:min-h-[76px]">
          {/* Center Omega-Shaped Brand Logo Dome */}
          <div
            className={`absolute left-1/2 -translate-x-1/2 ease-[cubic-bezier(0.22,1,0.36,1)] ${logoAnimClass} ${
              !isHeaderVisible
                ? 'pointer-events-none -translate-y-3 scale-[0.97] opacity-0'
                : isSearchExpanded
                  ? 'pointer-events-auto translate-y-0 scale-100 opacity-100 max-md:pointer-events-none max-md:-translate-y-3 max-md:scale-95 max-md:opacity-0'
                  : 'pointer-events-auto translate-y-0 scale-100 opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={onResetToOverview}
              disabled={!isHeaderVisible}
              tabIndex={isHeaderVisible ? 0 : -1}
              aria-label="Al Jannat Farmhouse Discovery - Back to Overview"
              title="Back to Overview"
              className="group relative flex h-[58px] items-center justify-center rounded-2xl border-[1.5px] border-white/90 bg-gradient-to-br from-[#f3dc9b]/[0.88] via-[#e2c06b]/[0.86] to-[#c99e46]/[0.88] px-4 shadow-[0_8px_24px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-sm transition-all duration-200 hover:from-[#f8e7b4]/[0.95] hover:via-[#ecd082]/[0.94] hover:to-[#d7b058]/[0.95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fef08a]/80 sm:h-[68px] sm:px-5 sm:backdrop-blur-md md:h-[76px] md:px-6"
            >
              {/* Temporarily commented out: Omega dome background & contour
              <span
                aria-hidden="true"
                style={{ clipPath: 'url(#omegaLogoGlassClip)' }}
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#f3dc9b]/[0.88] via-[#e2c06b]/[0.86] to-[#c99e46]/[0.88] backdrop-blur-sm transition-all duration-200 group-hover:from-[#f8e7b4]/[0.95] group-hover:via-[#ecd082]/[0.94] group-hover:to-[#d7b058]/[0.95] sm:backdrop-blur-md"
              />

              <svg
                viewBox="0 0 320 98"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <defs>
                  <linearGradient id="omegaStrokeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0.2" />
                    <stop offset="14%" stopColor="#fffef2" stopOpacity="0.95" />
                    <stop offset="50%" stopColor="#ffffff" stopOpacity="1" />
                    <stop offset="86%" stopColor="#fffef2" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#ffffff" stopOpacity="0.2" />
                  </linearGradient>
                </defs>
                <path
                  d={OMEGA_CONTOUR_PATH}
                  fill="none"
                  stroke="url(#omegaStrokeGrad)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={OMEGA_INNER_HIGHLIGHT_PATH}
                  fill="none"
                  stroke="rgba(255,250,235,0.55)"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
                <line
                  x1="12"
                  y1="92"
                  x2="308"
                  y2="92"
                  stroke="url(#omegaStrokeGrad)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
              */}

              {/* Precisely Centered Medium Al Jannat Logo */}
              <span className="relative z-10 flex h-full w-full items-center justify-center">
                <img
                  src="/images/logos/al-jannat-logo-replaced.webp"
                  alt="Al Jannat Farmhouse Discovery"
                  decoding="async"
                  className="h-[84%] w-auto translate-y-[2%] object-contain drop-shadow-[0_1px_4px_rgba(36,24,6,0.45)] transition-transform duration-200 group-hover:scale-[1.04]"
                />
              </span>
            </button>
          </div>

          {/* Far-Right Expandable Search Control */}
          <div
            aria-hidden={!isHeaderVisible || undefined}
            className={`pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-end ease-[cubic-bezier(0.22,1,0.36,1)] ${
              !isEntranceComplete
                ? 'transition-[transform,opacity] duration-500 delay-[420ms]'
                : 'transition-[transform,opacity] duration-300 delay-0'
            } ${
              isHeaderVisible
                ? 'translate-x-0 scale-100 opacity-100'
                : 'translate-x-4 scale-95 opacity-0'
            }`}
          >
            <PlotSearchBox
              plots={plots}
              selectedPlotName={selectedPlotName}
              onSelectPlot={onSelectPlot}
              isExpanded={isSearchExpanded}
              onExpandedChange={setIsSearchExpanded}
              disabled={!isHeaderVisible}
            />
          </div>
        </div>
      </header>

      {/* Left-Side Vertical Tab Bar */}
      <nav
        aria-label="Primary navigation"
        aria-hidden={!isHeaderVisible || undefined}
        className={`fixed left-[calc(env(safe-area-inset-left)+0.75rem)] top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border-[1.5px] border-white/90 bg-gradient-to-br from-[#f3dc9b]/[0.88] via-[#e2c06b]/[0.86] to-[#c99e46]/[0.88] p-1 shadow-[0_8px_24px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-sm ease-[cubic-bezier(0.22,1,0.36,1)] sm:left-4 sm:backdrop-blur-md lg:left-5 ${navAnimClass} ${
          !isHeaderVisible
            ? 'pointer-events-none -translate-x-6 opacity-0'
            : isSearchExpanded
              ? 'pointer-events-auto translate-x-0 opacity-100 max-md:pointer-events-none max-md:-translate-x-5 max-md:opacity-0'
              : 'pointer-events-auto translate-x-0 opacity-100'
        }`}
      >
        {/* Aerial View */}
        <button
          type="button"
          onClick={() => onSwitchViewMode('3d')}
          disabled={!isHeaderVisible}
          tabIndex={isHeaderVisible ? 0 : -1}
          aria-label="Aerial View"
          aria-pressed={isAerialActive}
          className={`${TAB_BTN_BASE_CLASS} ${
            isAerialActive ? TAB_BTN_ACTIVE_CLASS : TAB_BTN_IDLE_CLASS
          }`}
        >
          <Box className="h-4 w-4 shrink-0" />
          <span aria-hidden="true" className={TOOLTIP_CLASS}>
            Aerial View
          </span>
        </button>

        {/* 90° Top View */}
        <button
          type="button"
          onClick={() => onSwitchViewMode('top')}
          disabled={!isHeaderVisible}
          tabIndex={isHeaderVisible ? 0 : -1}
          aria-label="90° Top View"
          aria-pressed={isTopActive}
          className={`${TAB_BTN_BASE_CLASS} ${
            isTopActive ? TAB_BTN_ACTIVE_CLASS : TAB_BTN_IDLE_CLASS
          }`}
        >
          <MapIcon className="h-4 w-4 shrink-0" />
          <span aria-hidden="true" className={TOOLTIP_CLASS}>
            90° Top View
          </span>
        </button>

        {/* View Plan */}
        <button
          type="button"
          onClick={onViewPlan}
          disabled={!isHeaderVisible}
          tabIndex={isHeaderVisible ? 0 : -1}
          aria-label="View Plan"
          aria-pressed={isPlanOpen}
          className={`${TAB_BTN_BASE_CLASS} ${
            isPlanOpen ? TAB_BTN_ACTIVE_CLASS : TAB_BTN_IDLE_CLASS
          }`}
        >
          <LayoutGrid className="h-4 w-4 shrink-0" />
          <span aria-hidden="true" className={TOOLTIP_CLASS}>
            View Plan
          </span>
        </button>

        {/* Reset View */}
        <button
          type="button"
          onClick={onResetToOverview}
          disabled={!isHeaderVisible}
          tabIndex={isHeaderVisible ? 0 : -1}
          aria-label="Reset View"
          className={`${TAB_BTN_BASE_CLASS} ${TAB_BTN_IDLE_CLASS}`}
        >
          <RotateCcw className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:-rotate-45" />
          <span aria-hidden="true" className={TOOLTIP_CLASS}>
            Reset View
          </span>
        </button>
      </nav>
    </>
  );
});
