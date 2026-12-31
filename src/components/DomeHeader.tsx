'use client';

import { memo, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Compass,
  CreditCard,
  Info,
  LayoutGrid,
  Map as MapIcon,
  Move,
  Orbit,
  Rotate3d,
  RotateCcw,
  SlidersHorizontal,
  Trees,
} from 'lucide-react';
import { PlotSearchBox } from '@/components/PlotSearchBox';
import { PERSPECTIVE_VIEWS } from '@/lib/fitPlanToCamera';
import type {
  CameraInteractionMode,
  DiscoveredPlot,
  InfoPanelTab,
  ViewMode,
} from '@/types/plot';

interface DomeHeaderProps {
  plots: DiscoveredPlot[];
  selectedPlotName: string | null;
  hasSelectedPlot: boolean;
  viewMode: ViewMode;
  interactionMode?: CameraInteractionMode;
  isAutoOrbiting?: boolean;
  activeInfoTab?: InfoPanelTab | null;
  isPlanOpen?: boolean;
  onSwitchViewMode: (mode: ViewMode) => void;
  onToggleInteractionMode?: () => void;
  onToggleAutoOrbit?: () => void;
  onOpenInfoTab?: (tab: InfoPanelTab) => void;
  onSelectPlot: (meshName: string) => void;
  onResetToOverview: () => void;
  onViewPlan: () => void;
  isRevealed?: boolean;
  isEntranceComplete?: boolean;
}

const TAB_BTN_BASE_CLASS =
  'group relative flex h-9 w-9 items-center justify-center rounded-xl text-[#111111] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 active:scale-95 sm:h-10 sm:w-10';

const HEADER_INFO_BTN_BASE =
  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-semibold tracking-[0.02em] text-[#111111] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 active:scale-95 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs';
const HEADER_INFO_BTN_ACTIVE =
  'bg-gradient-to-br from-[#fffef2] via-[#fef9c3] to-[#fde68a] text-[#111111] ring-1 ring-white/90 shadow-[0_2px_10px_rgba(254,240,138,0.55),inset_0_1px_0_rgba(255,255,255,0.9)]';
const HEADER_INFO_BTN_IDLE =
  'bg-transparent text-[#111111]/90 hover:bg-[#fffef2]/40 hover:text-[#111111]';

const HEADER_INFO_TABS: Array<{
  id: InfoPanelTab;
  label: string;
  menuLabel: string;
  icon: typeof Info;
}> = [
  { id: 'about', label: 'About', menuLabel: 'About Project', icon: Info },
  { id: 'land', label: 'About Land', menuLabel: 'About Land', icon: Trees },
  { id: 'payment', label: 'Payment Plan', menuLabel: 'Payment Plan', icon: CreditCard },
];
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
  interactionMode = 'pan',
  isAutoOrbiting = false,
  activeInfoTab = null,
  isPlanOpen = false,
  onSwitchViewMode,
  onToggleInteractionMode,
  onToggleAutoOrbit,
  onOpenInfoTab,
  onSelectPlot,
  onResetToOverview,
  onViewPlan,
  isRevealed = true,
  isEntranceComplete = true,
}: DomeHeaderProps) {
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [isViewsOpen, setIsViewsOpen] = useState(false);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isAboutMenuOpen, setIsAboutMenuOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const aboutMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hasSelectedPlot) {
      setIsSearchExpanded(false);
      setIsViewsOpen(false);
      setIsToolsOpen(false);
      setIsAboutMenuOpen(false);
    }
  }, [hasSelectedPlot]);

  useEffect(() => {
    if (isSearchExpanded) {
      setIsViewsOpen(false);
      setIsToolsOpen(false);
      setIsAboutMenuOpen(false);
    }
  }, [isSearchExpanded]);

  useEffect(() => {
    if (!isViewsOpen && !isToolsOpen && !isAboutMenuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (navRef.current && !navRef.current.contains(target)) {
        setIsViewsOpen(false);
        setIsToolsOpen(false);
      }
      if (aboutMenuRef.current && !aboutMenuRef.current.contains(target)) {
        setIsAboutMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsViewsOpen(false);
        setIsToolsOpen(false);
        setIsAboutMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isViewsOpen, isToolsOpen, isAboutMenuOpen]);

  const isHeaderVisible = isRevealed && !hasSelectedPlot;
  const isTopActive = viewMode === 'top' && !isPlanOpen && !isAutoOrbiting && !activeInfoTab;
  const isCustomViewActive =
    viewMode !== '3d' && !isPlanOpen && !isAutoOrbiting && !activeInfoTab;
  const isOrbitDrag = interactionMode === 'orbit';
  const hasActiveTool = isAutoOrbiting || isOrbitDrag;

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
          {/* Mobile & Tablet (< lg) Compact Single "About ▾" Dropdown on Left */}
          <div
            ref={aboutMenuRef}
            className={`absolute left-0 top-1/2 z-30 -translate-y-1/2 lg:hidden ease-[cubic-bezier(0.22,1,0.36,1)] ${logoAnimClass} ${
              !isHeaderVisible || isSearchExpanded
                ? 'pointer-events-none -translate-x-3 opacity-0'
                : 'pointer-events-auto translate-x-0 opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setIsViewsOpen(false);
                setIsToolsOpen(false);
                setIsAboutMenuOpen((prev) => !prev);
              }}
              disabled={!isHeaderVisible || isSearchExpanded}
              tabIndex={isHeaderVisible && !isSearchExpanded ? 0 : -1}
              aria-expanded={isAboutMenuOpen}
              aria-haspopup="menu"
              aria-label="Open estate information menu"
              className={`inline-flex h-9 items-center gap-1 rounded-full border-[1.5px] border-white/90 px-2.5 text-[11px] font-semibold tracking-[0.02em] text-[#111111] shadow-[0_6px_18px_rgba(92,66,18,0.24),inset_0_1px_0_rgba(255,255,255,0.75)] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 active:scale-95 sm:h-10 sm:gap-1.5 sm:px-3 sm:text-xs max-sm:backdrop-blur-none sm:backdrop-blur-md ${
                isAboutMenuOpen || Boolean(activeInfoTab)
                  ? 'bg-gradient-to-br from-[#fffef2] via-[#fef9c3] to-[#fde68a]'
                  : 'bg-gradient-to-br from-[#f3dc9b]/[0.92] via-[#e2c06b]/[0.90] to-[#c99e46]/[0.92]'
              }`}
            >
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>About</span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                  isAboutMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div
              role="menu"
              aria-label="Estate information"
              aria-hidden={!isAboutMenuOpen}
              className={`absolute left-0 top-full mt-2 w-48 max-w-[calc(100vw-1.5rem)] origin-top-left rounded-2xl border-[1.5px] border-white/90 bg-gradient-to-br from-[#faecc4]/[0.96] via-[#efd58c]/[0.94] to-[#d9b259]/[0.96] p-1.5 shadow-[0_14px_34px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,252,240,0.85)] max-sm:backdrop-blur-none sm:backdrop-blur-md transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isAboutMenuOpen
                  ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
                  : 'pointer-events-none -translate-y-1.5 scale-95 opacity-0'
              }`}
            >
              {HEADER_INFO_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeInfoTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsAboutMenuOpen(false);
                      onOpenInfoTab?.(tab.id);
                    }}
                    disabled={!isAboutMenuOpen}
                    tabIndex={isAboutMenuOpen ? 0 : -1}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#111111] transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 ${
                      isActive
                        ? 'bg-gradient-to-r from-[#fffef2] via-[#fef9c3] to-[#fde68a] ring-1 ring-white/90 shadow-sm'
                        : 'hover:bg-[#fffef2]/55'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#4a3712]" />
                    <span>{tab.menuLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center Brand Logo Dome — fades in cleanly with header once loading screen completes */}
          <div
            className={`absolute left-1/2 -translate-x-1/2 transition-opacity duration-500 ${
              !isHeaderVisible
                ? 'pointer-events-none opacity-0'
                : isSearchExpanded
                  ? 'pointer-events-auto opacity-100 max-md:pointer-events-none max-md:opacity-0 max-md:duration-150'
                  : 'pointer-events-auto opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={onResetToOverview}
              disabled={!isHeaderVisible}
              tabIndex={isHeaderVisible ? 0 : -1}
              aria-label="Al Jannat Farmhouse Discovery - Back to Overview"
              title="Back to Overview"
              className={`group relative flex h-[58px] items-center justify-center overflow-hidden rounded-2xl border-[1.5px] border-white/90 bg-gradient-to-br from-[#f3dc9b]/[0.90] via-[#e2c06b]/[0.88] to-[#c99e46]/[0.90] px-4 shadow-[0_8px_24px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,255,255,0.75)] max-sm:backdrop-blur-none transition-[background,box-shadow] duration-300 hover:from-[#f8e7b4]/[0.95] hover:via-[#ecd082]/[0.94] hover:to-[#d7b058]/[0.95] hover:shadow-[0_12px_28px_rgba(92,66,18,0.34),inset_0_1px_0_rgba(255,255,255,0.85)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fef08a]/80 sm:h-[68px] sm:px-5 sm:backdrop-blur-md md:h-[76px] md:px-6 ${
                isHeaderVisible ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
              }`}
            >
              {/* Subtle metallic gold sheen sweep (only active after handover) */}
              {isHeaderVisible && (
                <span
                  aria-hidden="true"
                  className="animate-gold-sheen pointer-events-none absolute inset-y-0 left-0 z-20 w-10 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                />
              )}
              {/* Precisely Centered Stationary Al Jannat Logo */}
              <span className="relative z-10 flex h-full w-full items-center justify-center">
                <img
                  src="/images/logos/al-jannat-logo-replaced.webp"
                  alt="Al Jannat Farmhouse Discovery"
                  decoding="async"
                  fetchPriority="high"
                  className="h-[84%] w-auto translate-y-[2%] object-contain drop-shadow-[0_1px_4px_rgba(36,24,6,0.45)]"
                />
              </span>
            </button>
          </div>

          {/* Far-Right Info Buttons (lg+) & Expandable Search Control */}
          <div
            aria-hidden={!isHeaderVisible || undefined}
            className={`pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center justify-end gap-2 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              !isEntranceComplete
                ? 'transition-[transform,opacity] duration-500 delay-[420ms]'
                : 'transition-[transform,opacity] duration-300 delay-0'
            } ${
              isHeaderVisible
                ? 'translate-x-0 scale-100 opacity-100'
                : 'translate-x-4 scale-95 opacity-0'
            }`}
          >
            {/* Desktop (lg+) Right-Side Info Pill Group */}
            <div
              role="group"
              aria-label="Estate information tabs"
              className="pointer-events-auto hidden items-center gap-0.5 rounded-full border-[1.5px] border-white/90 bg-gradient-to-br from-[#f3dc9b]/[0.88] via-[#e2c06b]/[0.86] to-[#c99e46]/[0.88] p-1 shadow-[0_6px_18px_rgba(92,66,18,0.24),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-md lg:inline-flex"
            >
              {HEADER_INFO_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeInfoTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setIsViewsOpen(false);
                      onOpenInfoTab?.(tab.id);
                    }}
                    disabled={!isHeaderVisible}
                    tabIndex={isHeaderVisible ? 0 : -1}
                    aria-pressed={isActive}
                    className={`${HEADER_INFO_BTN_BASE} ${
                      isActive ? HEADER_INFO_BTN_ACTIVE : HEADER_INFO_BTN_IDLE
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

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

      {/* Left-Side Calm 4-Button Architectural Dock */}
      <nav
        ref={navRef}
        aria-label="Primary navigation"
        aria-hidden={!isHeaderVisible || undefined}
        className={`fixed left-[calc(env(safe-area-inset-left)+0.75rem)] top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border-[1.5px] border-white/90 bg-gradient-to-br from-[#f3dc9b]/[0.90] via-[#e2c06b]/[0.88] to-[#c99e46]/[0.90] p-1 shadow-[0_8px_24px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,255,255,0.75)] max-sm:backdrop-blur-none ease-[cubic-bezier(0.22,1,0.36,1)] sm:left-4 sm:backdrop-blur-md lg:left-5 ${navAnimClass} ${
          !isHeaderVisible
            ? 'pointer-events-none -translate-x-6 opacity-0'
            : isSearchExpanded
              ? 'pointer-events-auto translate-x-0 opacity-100 max-md:pointer-events-none max-md:-translate-x-5 max-md:opacity-0'
              : 'pointer-events-auto translate-x-0 opacity-100'
        }`}
      >
        {/* 1. Perspectives / Views Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setIsToolsOpen(false);
              setIsViewsOpen((prev) => !prev);
            }}
            disabled={!isHeaderVisible}
            tabIndex={isHeaderVisible ? 0 : -1}
            aria-label="Perspectives"
            aria-expanded={isViewsOpen}
            aria-haspopup="menu"
            className={`${TAB_BTN_BASE_CLASS} ${
              isViewsOpen || isCustomViewActive ? TAB_BTN_ACTIVE_CLASS : TAB_BTN_IDLE_CLASS
            }`}
          >
            <Compass
              className={`h-4 w-4 shrink-0 transition-transform duration-300 ${
                isViewsOpen ? 'rotate-45' : ''
              }`}
            />
            {!isViewsOpen && !isToolsOpen && (
              <span aria-hidden="true" className={TOOLTIP_CLASS}>
                Perspectives
              </span>
            )}
          </button>

          {/* Frosted-Gold Floating Perspectives Popover */}
          <div
            role="menu"
            aria-label="Camera perspectives"
            aria-hidden={!isViewsOpen}
            className={`absolute left-full top-1/2 ml-3 w-52 max-w-[calc(100vw-5.5rem)] -translate-y-1/2 origin-left rounded-2xl border-[1.5px] border-white/90 bg-gradient-to-br from-[#faecc4]/[0.95] via-[#efd58c]/[0.93] to-[#d9b259]/[0.95] p-1.5 shadow-[0_14px_34px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,252,240,0.85)] backdrop-blur-md transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] sm:w-56 ${
              isViewsOpen
                ? 'pointer-events-auto translate-x-0 scale-100 opacity-100'
                : 'pointer-events-none -translate-x-2 scale-95 opacity-0'
            }`}
          >
            <div className="font-display px-2.5 pb-1 pt-0.5 text-[15px] font-normal tracking-[0.02em] text-[#3b2c0c]">
              Different Views
            </div>
            <div className="flex flex-col gap-0.5">
              {PERSPECTIVE_VIEWS.map((preset) => {
                const isSelected = viewMode === preset.id && !isAutoOrbiting;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onSwitchViewMode(preset.id);
                      setIsViewsOpen(false);
                    }}
                    disabled={!isViewsOpen}
                    tabIndex={isViewsOpen ? 0 : -1}
                    className={`flex w-full flex-col items-start rounded-xl px-2.5 py-1.5 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#fffef2] via-[#fef9c3] to-[#fde68a] text-[#111111] ring-1 ring-white/90 shadow-sm'
                        : 'text-[#111111] hover:bg-[#fffef2]/50'
                    }`}
                  >
                    <span className="font-display text-[15px] font-normal leading-tight tracking-[0.015em]">
                      {preset.label}
                    </span>
                    <span className="text-[10px] font-medium leading-snug text-[#4a3712]">
                      {preset.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 2. View Plan */}
        <button
          type="button"
          onClick={() => {
            setIsViewsOpen(false);
            setIsToolsOpen(false);
            onViewPlan();
          }}
          disabled={!isHeaderVisible}
          tabIndex={isHeaderVisible ? 0 : -1}
          aria-label="View Plan"
          aria-pressed={isPlanOpen}
          className={`${TAB_BTN_BASE_CLASS} ${
            isPlanOpen ? TAB_BTN_ACTIVE_CLASS : TAB_BTN_IDLE_CLASS
          }`}
        >
          <LayoutGrid className="h-4 w-4 shrink-0" />
          {!isViewsOpen && !isToolsOpen && (
            <span aria-hidden="true" className={TOOLTIP_CLASS}>
              View Plan
            </span>
          )}
        </button>

        {/* 3. Camera Controls Popover (Orbit, Drag Mode, Quick 90° Top) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setIsViewsOpen(false);
              setIsToolsOpen((prev) => !prev);
            }}
            disabled={!isHeaderVisible}
            tabIndex={isHeaderVisible ? 0 : -1}
            aria-label="Camera Controls"
            aria-expanded={isToolsOpen}
            aria-haspopup="menu"
            className={`${TAB_BTN_BASE_CLASS} ${
              isToolsOpen || hasActiveTool ? TAB_BTN_ACTIVE_CLASS : TAB_BTN_IDLE_CLASS
            }`}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
            {hasActiveTool && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#6E492D] ring-1 ring-white/90"
              />
            )}
            {!isViewsOpen && !isToolsOpen && (
              <span aria-hidden="true" className={TOOLTIP_CLASS}>
                Camera Tools
              </span>
            )}
          </button>

          <div
            role="menu"
            aria-label="Camera controls"
            aria-hidden={!isToolsOpen}
            className={`absolute left-full top-1/2 ml-3 w-52 max-w-[calc(100vw-5.5rem)] -translate-y-1/2 origin-left rounded-2xl border-[1.5px] border-white/90 bg-gradient-to-br from-[#faecc4]/[0.95] via-[#efd58c]/[0.93] to-[#d9b259]/[0.95] p-1.5 shadow-[0_14px_34px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,252,240,0.85)] backdrop-blur-md transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] sm:w-56 ${
              isToolsOpen
                ? 'pointer-events-auto translate-x-0 scale-100 opacity-100'
                : 'pointer-events-none -translate-x-2 scale-95 opacity-0'
            }`}
          >
            <div className="font-display px-2.5 pb-1 pt-0.5 text-[15px] font-normal tracking-[0.02em] text-[#3b2c0c]">
              Camera Controls
            </div>
            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleAutoOrbit?.();
                }}
                disabled={!isToolsOpen}
                tabIndex={isToolsOpen ? 0 : -1}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 ${
                  isAutoOrbiting
                    ? 'bg-gradient-to-r from-[#fffef2] via-[#fef9c3] to-[#fde68a] text-[#111111] ring-1 ring-white/90 shadow-sm'
                    : 'text-[#111111] hover:bg-[#fffef2]/50'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Orbit
                    className={`h-4 w-4 shrink-0 ${isAutoOrbiting ? 'animate-spin' : ''}`}
                    style={isAutoOrbiting ? { animationDuration: '8s' } : undefined}
                  />
                  <span className="text-xs font-semibold">360° Orbit Tour</span>
                </span>
                <span className="rounded-full bg-[#111111]/10 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider">
                  {isAutoOrbiting ? 'On' : 'Off'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleInteractionMode?.();
                }}
                disabled={!isToolsOpen}
                tabIndex={isToolsOpen ? 0 : -1}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 ${
                  isOrbitDrag
                    ? 'bg-gradient-to-r from-[#fffef2] via-[#fef9c3] to-[#fde68a] text-[#111111] ring-1 ring-white/90 shadow-sm'
                    : 'text-[#111111] hover:bg-[#fffef2]/50'
                }`}
              >
                <span className="flex items-center gap-2">
                  {isOrbitDrag ? (
                    <Rotate3d className="h-4 w-4 shrink-0" />
                  ) : (
                    <Move className="h-4 w-4 shrink-0" />
                  )}
                  <span className="text-xs font-semibold">Drag Mode</span>
                </span>
                <span className="rounded-full bg-[#111111]/10 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider">
                  {isOrbitDrag ? 'Orbit' : 'Pan'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSwitchViewMode(isTopActive ? '3d' : 'top');
                  setIsToolsOpen(false);
                }}
                disabled={!isToolsOpen}
                tabIndex={isToolsOpen ? 0 : -1}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/40 ${
                  isTopActive
                    ? 'bg-gradient-to-r from-[#fffef2] via-[#fef9c3] to-[#fde68a] text-[#111111] ring-1 ring-white/90 shadow-sm'
                    : 'text-[#111111] hover:bg-[#fffef2]/50'
                }`}
              >
                <span className="flex items-center gap-2">
                  <MapIcon className="h-4 w-4 shrink-0" />
                  <span className="text-xs font-semibold">90° Top View</span>
                </span>
                <span className="rounded-full bg-[#111111]/10 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider">
                  {isTopActive ? 'On' : 'View'}
                </span>
              </button>
            </div>
          </div>
        </div>

        <span aria-hidden="true" className="my-0.5 h-px w-5 bg-[#8a6518]/25" />

        {/* 4. Reset View */}
        <button
          type="button"
          onClick={() => {
            setIsViewsOpen(false);
            setIsToolsOpen(false);
            onResetToOverview();
          }}
          disabled={!isHeaderVisible}
          tabIndex={isHeaderVisible ? 0 : -1}
          aria-label="Reset View"
          className={`${TAB_BTN_BASE_CLASS} ${TAB_BTN_IDLE_CLASS}`}
        >
          <RotateCcw className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:-rotate-45" />
          {!isViewsOpen && !isToolsOpen && (
            <span aria-hidden="true" className={TOOLTIP_CLASS}>
              Reset View
            </span>
          )}
        </button>
      </nav>
    </>
  );
});
