'use client';

import { memo, useMemo } from 'react';
import {
  MASTERPLAN_SVG_BOUNDARY,
  MASTERPLAN_SVG_LANDMARKS,
  MASTERPLAN_SVG_PLOTS,
  MASTERPLAN_SVG_ROADS,
  MASTERPLAN_SVG_VIEWBOX,
} from '@/data/masterplanSvg';

export type BlueprintVisualPhase = 'blueprint' | 'converged' | 'hidden';

interface MasterplanBlueprintSvgProps {
  phase: BlueprintVisualPhase;
  className?: string;
}

/**
 * Zero-lag GPU-composited masterplan SVG built from the real 50 plots,
 * 13-vertex estate boundary, 11 roads, and 3 landmarks of land_4.glb.
 * Merges geometry into 4 lightweight compound paths so the browser runs a
 * smooth sequential compositor-thread opacity wave with zero CPU repaints.
 */
export const MasterplanBlueprintSvg = memo(function MasterplanBlueprintSvg({
  phase,
  className = 'w-[min(68vw,220px)] max-h-[18vh] sm:w-[320px] sm:max-h-[21vh]',
}: MasterplanBlueprintSvgProps) {
  const paths = useMemo(() => {
    const wideRoads = MASTERPLAN_SVG_ROADS.filter((r) => r.width === 'wide')
      .map((r) => r.d)
      .join(' ');
    const innerRoads = MASTERPLAN_SVG_ROADS.filter((r) => r.width === 'inner')
      .map((r) => r.d)
      .join(' ');
    const standardPlots = MASTERPLAN_SVG_PLOTS.filter((p) => !p.highlight)
      .map((p) => p.d)
      .join(' ');
    const highlightPlots = MASTERPLAN_SVG_PLOTS.filter((p) => p.highlight)
      .map((p) => p.d)
      .join(' ');

    return {
      boundary: MASTERPLAN_SVG_BOUNDARY.d,
      wideRoads,
      innerRoads,
      standardPlots,
      highlightPlots,
    };
  }, []);

  const phaseClass =
    phase === 'blueprint'
      ? 'opacity-100 scale-100'
      : phase === 'converged'
        ? 'opacity-[0.22] scale-[0.95]'
        : 'opacity-0 scale-[0.92]';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none relative flex items-center justify-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${phaseClass}`}
    >
      <svg
        viewBox={MASTERPLAN_SVG_VIEWBOX}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`h-auto overflow-visible [filter:drop-shadow(0_0_8px_rgba(255,222,130,0.85))] sm:[filter:drop-shadow(0_0_8px_rgba(255,222,130,0.9))_drop-shadow(0_0_22px_rgba(223,176,68,0.62))] ${className}`}
      >
        {/* Subtle static architectural datum */}
        <g opacity="0.34">
          <line x1="20" y1="220" x2="540" y2="220" stroke="#FFE69B" strokeWidth="0.7" />
          <line x1="280" y1="16" x2="280" y2="424" stroke="#FFE69B" strokeWidth="0.7" />
          <circle cx="280" cy="220" r="196" stroke="#FFE69B" strokeWidth="0.7" opacity="0.72" />
        </g>

        {/* Layer 1 — Estate perimeter boundary */}
        <g className="animate-bp-wave-1">
          <path
            d={paths.boundary}
            stroke="#FFE69B"
            strokeWidth="2.8"
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="none"
          />
        </g>

        {/* Layer 2 — Road network */}
        <g className="animate-bp-wave-2">
          <path
            d={paths.wideRoads}
            stroke="#FFF8E3"
            strokeWidth="2.8"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d={paths.innerRoads}
            stroke="#F2D896"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeOpacity="0.92"
            fill="none"
          />
        </g>

        {/* Layer 3 — Standard farmhouse plots (41 plots merged into 1 path) */}
        <g className="animate-bp-wave-3">
          <path
            d={paths.standardPlots}
            fill="rgba(255, 240, 195, 0.14)"
            stroke="#F5E1AE"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </g>

        {/* Layer 4 — Highlighted gold plots & landmark nodes (9 plots merged into 1 path) */}
        <g className="animate-bp-wave-4">
          <path
            d={paths.highlightPlots}
            fill="rgba(248, 210, 110, 0.38)"
            stroke="#FFF0B8"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          {MASTERPLAN_SVG_LANDMARKS.map((lm) => (
            <g key={lm.id}>
              <circle
                cx={lm.cx}
                cy={lm.cy}
                r="7.2"
                stroke="#FFF2C2"
                strokeWidth="1.3"
                fill="none"
              />
              <circle cx={lm.cx} cy={lm.cy} r="3.1" fill="#FFF2C2" />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
});
