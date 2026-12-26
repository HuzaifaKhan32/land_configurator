'use client';

import { useEffect, useState } from 'react';
import { PlotSearchBox } from '@/components/PlotSearchBox';
import type { DiscoveredPlot, ViewMode } from '@/types/plot';

interface DomeHeaderProps {
  plots: DiscoveredPlot[];
  selectedPlotName: string | null;
  hasSelectedPlot: boolean;
  viewMode: ViewMode;
  onSwitchViewMode: (mode: ViewMode) => void;
  onSelectPlot: (meshName: string) => void;
  onResetToOverview: () => void;
  isRevealed?: boolean;
  isEntranceComplete?: boolean;
}

const OUTER_SILHOUETTE_PATH =
  'M 4 102 L 4 84 C 4 64, 18 50, 40 50 L 152 50 C 184 50, 196 44, 212 34 C 236 19, 268 4, 300 4 C 332 4, 364 19, 388 34 C 404 44, 416 50, 448 50 L 560 50 C 582 50, 596 64, 596 84 L 596 102 Z';

const OUTER_CONTOUR_PATH =
  'M 4 102 L 4 84 C 4 64, 18 50, 40 50 L 152 50 C 184 50, 196 44, 212 34 C 236 19, 268 4, 300 4 C 332 4, 364 19, 388 34 C 404 44, 416 50, 448 50 L 560 50 C 582 50, 596 64, 596 84 L 596 102';

const DOME_GLASS_CLIP_PATH =
  'M 0.00667 0.96226 L 0.00667 0.79245 C 0.00667 0.60377, 0.03 0.4717, 0.06667 0.4717 L 0.25333 0.4717 C 0.30667 0.4717, 0.32667 0.41509, 0.35333 0.32075 C 0.39333 0.17925, 0.44667 0.03774, 0.5 0.03774 C 0.55333 0.03774, 0.60667 0.17925, 0.64667 0.32075 C 0.67333 0.41509, 0.69333 0.4717, 0.74667 0.4717 L 0.93333 0.4717 C 0.97 0.4717, 0.99333 0.60377, 0.99333 0.79245 L 0.99333 0.96226 Z';

const LEFT_WING_FILL_PATH =
  'M 4 102 L 4 84 C 4 64, 18 50, 40 50 L 156 50 C 180 50, 196 72, 196 102 Z';

const RIGHT_WING_FILL_PATH =
  'M 404 102 C 404 72, 420 50, 444 50 L 560 50 C 582 50, 596 64, 596 84 L 596 102 Z';

const LEFT_SEAM_PATH = 'M 156 50 C 180 50, 196 72, 196 102';
const RIGHT_SEAM_PATH = 'M 444 50 C 420 50, 404 72, 404 102';

function DroneIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Propellers */}
      <path d="M2.5 7h5.5" />
      <path d="M16 7h5.5" />
      <path d="M4.5 16.5h4.5" />
      <path d="M15 16.5h4.5" />
      {/* Arms & struts */}
      <path d="M5.25 7v2.4L9.2 11.4" />
      <path d="M18.75 7v2.4L14.8 11.4" />
      <path d="M6.75 16.5v-1.8l2.5-1.6" />
      <path d="M17.25 16.5v-1.8l-2.5-1.6" />
      {/* Body */}
      <rect x="9.2" y="10.2" width="5.6" height="3.8" rx="1.4" fill="currentColor" stroke="none" />
      {/* Center lens */}
      <circle cx="12" cy="12.1" r="0.9" fill="currentColor" opacity="0.35" stroke="none" />
    </svg>
  );
}

function MapPinIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Folded map */}
      <path d="M3.5 9.2 8.5 7l7 2.2 5-2.2v10.8l-5 2.2-7-2.2-5 2.2V9.2Z" />
      <path d="M8.5 7v10.8" />
      <path d="M15.5 9.2V20" />
      {/* Location pin */}
      <path
        d="M12 13.6s3-2.6 3-5a3 3 0 1 0-6 0c0 2.4 3 5 3 5Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="0.6"
      />
      <circle cx="12" cy="8.5" r="1" fill="#15120d" fillOpacity="0.45" stroke="none" />
    </svg>
  );
}

export function DomeHeader({
  plots,
  selectedPlotName,
  hasSelectedPlot,
  viewMode,
  onSwitchViewMode,
  onSelectPlot,
  onResetToOverview,
  isRevealed = true,
  isEntranceComplete = true,
}: DomeHeaderProps) {
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [hoveredSection, setHoveredSection] = useState<'3d' | 'top' | 'center' | null>(null);

  useEffect(() => {
    if (hasSelectedPlot) {
      setIsMobileSearchOpen(false);
    }
  }, [hasSelectedPlot]);

  const isHeaderVisible = isRevealed && !hasSelectedPlot;
  const isAerialActive = viewMode === '3d';
  const isTopActive = viewMode === 'top';
  const isAerialHovered = hoveredSection === '3d';
  const isTopHovered = hoveredSection === 'top';
  const isCenterHovered = hoveredSection === 'center';

  return (
    <header
      aria-hidden={!isHeaderVisible || undefined}
      className={`pointer-events-none fixed left-[calc(env(safe-area-inset-left)+0.625rem)] right-[calc(env(safe-area-inset-right)+0.625rem)] top-[calc(env(safe-area-inset-top)+0.5rem)] z-30 sm:left-4 sm:right-4 sm:top-[calc(env(safe-area-inset-top)+0.625rem)] lg:left-5 lg:right-5`}
    >
      {/* Shared normalized clipPath for frosted smoked-glass dome backdrop */}
      <svg width="0" height="0" aria-hidden="true" className="absolute">
        <defs>
          <clipPath id="domeGlassClip" clipPathUnits="objectBoundingBox">
            <path d={DOME_GLASS_CLIP_PATH} />
          </clipPath>
        </defs>
      </svg>

      <div className="relative flex w-full items-end justify-center">
        {/* Centered Floating Smoked-Glass Dome Unit (Aerial View | Logo Dome | 90° Top View) */}
        <div
          aria-hidden={isMobileSearchOpen || !isHeaderVisible || undefined}
          className={`flex justify-center pr-[38px] ease-[cubic-bezier(0.22,1,0.36,1)] sm:pr-0 ${
            !isEntranceComplete
              ? 'transition-all duration-700 delay-[120ms]'
              : 'transition-all duration-300 delay-0'
          } ${
            !isHeaderVisible
              ? 'pointer-events-none -translate-y-6 scale-[0.97] opacity-0'
              : isMobileSearchOpen
                ? 'max-md:pointer-events-none max-md:-translate-y-4 max-md:scale-95 max-md:opacity-0'
                : 'translate-y-0 scale-100 opacity-100'
          }`}
        >
          <div className="pointer-events-none relative h-[52px] w-[256px] min-[390px]:h-[54px] min-[390px]:w-[274px] sm:h-[60px] sm:w-[328px] md:h-[64px] md:w-[352px] lg:h-[70px] lg:w-[400px] xl:h-[76px] xl:w-[444px]">
            {/* Frosted Smoked-Obsidian Glass Layer with Natural Layered Shadow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.28)] drop-shadow-[0_14px_26px_rgba(0,0,0,0.34)]"
            >
              <div
                className="h-full w-full bg-[#12100d]/[0.72] backdrop-blur-xl backdrop-saturate-150"
                style={{
                  clipPath: 'url(#domeGlassClip)',
                  WebkitClipPath: 'url(#domeGlassClip)',
                }}
              />
            </div>

            {/* Glass Specular Sheen, Micro-Bevels & Brushed Champagne-Gold Trim SVG */}
            <svg
              viewBox="0 0 600 106"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <defs>
                <linearGradient id="domeDepthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(255,250,238,0.08)" />
                  <stop offset="45%" stopColor="rgba(20,17,13,0.12)" />
                  <stop offset="100%" stopColor="rgba(8,7,5,0.42)" />
                </linearGradient>

                <linearGradient id="glassSheenGrad" x1="0.15" y1="0" x2="0.85" y2="0.9">
                  <stop offset="0%" stopColor="rgba(255,250,238,0.09)" />
                  <stop offset="38%" stopColor="rgba(255,250,238,0.02)" />
                  <stop offset="100%" stopColor="rgba(255,250,238,0)" />
                </linearGradient>

                <radialGradient id="centerGlowGrad" cx="50%" cy="56%" r="54%">
                  <stop offset="0%" stopColor="rgba(218,179,98,0.12)" />
                  <stop offset="60%" stopColor="rgba(218,179,98,0.03)" />
                  <stop offset="100%" stopColor="rgba(218,179,98,0)" />
                </radialGradient>

                <linearGradient id="goldBorderGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#8f713a" />
                  <stop offset="22%" stopColor="#e5ca89" />
                  <stop offset="50%" stopColor="#bfa05c" />
                  <stop offset="78%" stopColor="#eed89e" />
                  <stop offset="100%" stopColor="#8a6c37" />
                </linearGradient>

                <linearGradient id="goldBaseGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#8a6c37" />
                  <stop offset="25%" stopColor="#ecd496" />
                  <stop offset="50%" stopColor="#c7a55f" />
                  <stop offset="75%" stopColor="#e8cc86" />
                  <stop offset="100%" stopColor="#8a6c37" />
                </linearGradient>

                <linearGradient id="activeWingGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(229,190,103,0.14)" />
                  <stop offset="100%" stopColor="rgba(212,175,100,0.02)" />
                </linearGradient>

                <linearGradient id="hoverWingGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(255,248,230,0.06)" />
                  <stop offset="100%" stopColor="rgba(255,248,230,0)" />
                </linearGradient>

                <clipPath id="domeSilhouetteClip">
                  <path d={OUTER_SILHOUETTE_PATH} />
                </clipPath>
              </defs>

              {/* Translucent Smoked-Glass Depth & Specular Highlights */}
              <path d={OUTER_SILHOUETTE_PATH} fill="url(#domeDepthGrad)" />
              <path d={OUTER_SILHOUETTE_PATH} fill="url(#glassSheenGrad)" />

              {/* Subtle Wing Active & Hover Glass Washes */}
              <path
                d={LEFT_WING_FILL_PATH}
                fill={
                  isAerialActive
                    ? 'url(#activeWingGrad)'
                    : isAerialHovered
                      ? 'url(#hoverWingGrad)'
                      : 'transparent'
                }
                className="transition-[fill] duration-200"
              />
              <path
                d={RIGHT_WING_FILL_PATH}
                fill={
                  isTopActive
                    ? 'url(#activeWingGrad)'
                    : isTopHovered
                      ? 'url(#hoverWingGrad)'
                      : 'transparent'
                }
                className="transition-[fill] duration-200"
              />

              {/* Inner Glass Rim Bevel & Soft Center Logo Depth */}
              <g clipPath="url(#domeSilhouetteClip)">
                <ellipse
                  cx="300"
                  cy="60"
                  rx="102"
                  ry="44"
                  fill="url(#centerGlowGrad)"
                  opacity={isCenterHovered ? 1 : 0.72}
                  className="transition-opacity duration-200"
                />
                <path
                  d={OUTER_CONTOUR_PATH}
                  transform="translate(0 1.2)"
                  fill="none"
                  stroke="rgba(255,248,232,0.16)"
                  strokeWidth="0.8"
                  vectorEffect="non-scaling-stroke"
                />
              </g>

              {/* Delicate Curved Inner Seam Dividers */}
              <path
                d={LEFT_SEAM_PATH}
                fill="none"
                stroke="url(#goldBorderGrad)"
                strokeWidth="1"
                strokeOpacity={isAerialActive || isAerialHovered ? 0.62 : 0.36}
                vectorEffect="non-scaling-stroke"
                className="transition-opacity duration-200"
              />
              <path
                d={RIGHT_SEAM_PATH}
                fill="none"
                stroke="url(#goldBorderGrad)"
                strokeWidth="1"
                strokeOpacity={isTopActive || isTopHovered ? 0.62 : 0.36}
                vectorEffect="non-scaling-stroke"
                className="transition-opacity duration-200"
              />

              {/* Brushed Champagne-Gold Micro Outer Trim */}
              <path
                d={OUTER_CONTOUR_PATH}
                fill="none"
                stroke="url(#goldBorderGrad)"
                strokeWidth="1.2"
                strokeOpacity="0.88"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />

              {/* Flat Bottom Brushed-Gold Rail with Hairline Top Bevel */}
              <line
                x1="3"
                y1="100.8"
                x2="597"
                y2="100.8"
                stroke="rgba(255,246,220,0.38)"
                strokeWidth="0.65"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1="2"
                y1="102"
                x2="598"
                y2="102"
                stroke="url(#goldBaseGrad)"
                strokeWidth="1.8"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />

              {/* Active Wing Subtle Bottom Highlight Segment */}
              {isAerialActive && (
                <line
                  x1="6"
                  y1="101.6"
                  x2="195"
                  y2="101.6"
                  stroke="#f2d896"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {isTopActive && (
                <line
                  x1="405"
                  y1="101.6"
                  x2="594"
                  y2="101.6"
                  stroke="#f2d896"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>

            {/* Left Wing Button: Aerial View */}
            <button
              type="button"
              onClick={() => onSwitchViewMode('3d')}
              disabled={!isHeaderVisible}
              tabIndex={isHeaderVisible ? 0 : -1}
              aria-pressed={isAerialActive}
              onMouseEnter={() => setHoveredSection('3d')}
              onMouseLeave={() => setHoveredSection(null)}
              className="group pointer-events-auto absolute bottom-[3px] left-[2px] flex h-[50%] w-[32%] items-center justify-center rounded-tl-[22px] px-1 transition-colors duration-200 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e8cc86] sm:px-2 lg:px-2.5"
            >
              <span
                className={`flex items-center justify-center gap-1 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] min-[390px]:gap-1 sm:gap-1.5 lg:gap-2 ${
                  !isEntranceComplete ? 'delay-[300ms]' : 'delay-0'
                } ${isHeaderVisible ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'}`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full transition-all duration-200 min-[390px]:h-[18px] min-[390px]:w-[18px] sm:h-5 sm:w-5 lg:h-[22px] lg:w-[22px] xl:h-6 xl:w-6 ${
                    isAerialActive
                      ? 'bg-gradient-to-b from-[#e8cc86] to-[#be9647] text-[#15120d] ring-1 ring-[#f6e3b0]/55 shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_2px_8px_rgba(212,175,100,0.28)]'
                      : 'bg-[#191510]/85 text-[#d4b672] ring-1 ring-[#d4af64]/40 group-hover:text-[#f0d696] group-hover:ring-[#e5ca89]/70'
                  }`}
                >
                  <DroneIcon className="h-2.5 w-2.5 sm:h-3 sm:w-3 xl:h-3.5 xl:w-3.5" />
                </span>
                <span
                  aria-hidden="true"
                  className="hidden h-3 w-px shrink-0 bg-gradient-to-b from-transparent via-[#d4af64]/40 to-transparent sm:block lg:h-3.5"
                />
                <span
                  className={`whitespace-nowrap text-[8.5px] font-medium tracking-[0.01em] transition-colors duration-200 min-[390px]:text-[9px] sm:text-[10.5px] md:text-[11px] lg:text-xs xl:text-[12.5px] ${
                    isAerialActive
                      ? 'text-[#fbf7ee]'
                      : 'text-[#cfc3ac] group-hover:text-[#fbf7ee]'
                  }`}
                >
                  Aerial View
                </span>
              </span>
            </button>

            {/* Center Dome Button: Al Jannat Logo */}
            <button
              type="button"
              onClick={onResetToOverview}
              disabled={!isHeaderVisible}
              tabIndex={isHeaderVisible ? 0 : -1}
              aria-label="Al Jannat Farmhouse Discovery - Reset to Overview"
              title="Back to Overview"
              onMouseEnter={() => setHoveredSection('center')}
              onMouseLeave={() => setHoveredSection(null)}
              className="pointer-events-auto absolute bottom-[3px] left-[32%] top-[3px] flex w-[36%] items-center justify-center rounded-t-[999px] transition-transform duration-200 hover:scale-[1.03] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e8cc86] active:scale-[0.99]"
            >
              <img
                src="/images/logos/al-jannat-logo.webp"
                alt="Al Jannat Farmhouse Discovery"
                className="h-[126%] w-auto max-w-none -translate-x-[2%] translate-y-[3%] object-contain brightness-105 contrast-105 drop-shadow-[0_1px_5px_rgba(0,0,0,0.45)]"
              />
            </button>

            {/* Right Wing Button: 90° Top View */}
            <button
              type="button"
              onClick={() => onSwitchViewMode('top')}
              disabled={!isHeaderVisible}
              tabIndex={isHeaderVisible ? 0 : -1}
              aria-pressed={isTopActive}
              onMouseEnter={() => setHoveredSection('top')}
              onMouseLeave={() => setHoveredSection(null)}
              className="group pointer-events-auto absolute bottom-[3px] right-[2px] flex h-[50%] w-[32%] items-center justify-center rounded-tr-[22px] px-1 transition-colors duration-200 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e8cc86] sm:px-2 lg:px-2.5"
            >
              <span
                className={`flex items-center justify-center gap-1 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] min-[390px]:gap-1 sm:gap-1.5 lg:gap-2 ${
                  !isEntranceComplete ? 'delay-[420ms]' : 'delay-0'
                } ${isHeaderVisible ? 'translate-x-0 opacity-100' : 'translate-x-2 opacity-0'}`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full transition-all duration-200 min-[390px]:h-[18px] min-[390px]:w-[18px] sm:h-5 sm:w-5 lg:h-[22px] lg:w-[22px] xl:h-6 xl:w-6 ${
                    isTopActive
                      ? 'bg-gradient-to-b from-[#e8cc86] to-[#be9647] text-[#15120d] ring-1 ring-[#f6e3b0]/55 shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_2px_8px_rgba(212,175,100,0.28)]'
                      : 'bg-[#191510]/85 text-[#d4b672] ring-1 ring-[#d4af64]/40 group-hover:text-[#f0d696] group-hover:ring-[#e5ca89]/70'
                  }`}
                >
                  <MapPinIcon className="h-2.5 w-2.5 sm:h-3 sm:w-3 xl:h-3.5 xl:w-3.5" />
                </span>
                <span
                  aria-hidden="true"
                  className="hidden h-3 w-px shrink-0 bg-gradient-to-b from-transparent via-[#d4af64]/40 to-transparent sm:block lg:h-3.5"
                />
                <span
                  className={`whitespace-nowrap text-[8px] font-medium tracking-[0.01em] transition-colors duration-200 min-[390px]:text-[8.5px] sm:text-[10.5px] md:text-[11px] lg:text-xs xl:text-[12.5px] ${
                    isTopActive
                      ? 'text-[#fbf7ee]'
                      : 'text-[#cfc3ac] group-hover:text-[#fbf7ee]'
                  }`}
                >
                  90° Top View
                </span>
              </span>
            </button>
          </div>
        </div>

        {/* Right-End Search Bar (expands smoothly across header on mobile) */}
        <div
          aria-hidden={!isHeaderVisible || undefined}
          className={`pointer-events-none absolute bottom-0 right-0 flex w-full justify-end transition-all ease-[cubic-bezier(0.22,1,0.36,1)] md:w-auto ${
            !isEntranceComplete ? 'duration-[600ms] delay-[520ms]' : 'duration-300 delay-0'
          } ${
            !isHeaderVisible
              ? 'pointer-events-none translate-x-4 scale-95 opacity-0'
              : 'translate-x-0 scale-100 opacity-100'
          }`}
        >
          <PlotSearchBox
            plots={plots}
            selectedPlotName={selectedPlotName}
            onSelectPlot={onSelectPlot}
            isMobileExpanded={isMobileSearchOpen}
            onMobileExpandedChange={setIsMobileSearchOpen}
            disabled={!isHeaderVisible}
          />
        </div>
      </div>
    </header>
  );
}
