'use client';

import { useEffect, useRef } from 'react';
import { Maximize2, Ruler } from 'lucide-react';
import { formatPlotArea, formatPrice } from '@/data/plots';
import type { DiscoveredPlot, PlotStatus } from '@/types/plot';

interface HoverTooltipProps {
  plot: DiscoveredPlot | null;
  visible: boolean;
}

const STATUS_BADGE: Record<PlotStatus, { label: string; classes: string; dot: string }> = {
  available: {
    label: 'Available',
    classes: 'bg-emerald-900/10 text-[#1d4b31] border-emerald-800/20',
    dot: 'bg-emerald-600',
  },
  reserved: {
    label: 'Reserved',
    classes: 'bg-amber-900/10 text-amber-900 border-amber-700/25',
    dot: 'bg-amber-600',
  },
  sold: {
    label: 'Sold',
    classes: 'bg-[#e5dccb] text-[#5c5144] border-[#c9bda8]',
    dot: 'bg-[#8d806e]',
  },
};

function positionTooltipElement(el: HTMLDivElement, clientX: number, clientY: number) {
  const cardWidth = 256;
  const cardHeight = 138;
  const padding = 16;

  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;

  let left = clientX + 18;
  let top = clientY + 18;

  if (left + cardWidth + padding > viewportW) {
    left = Math.max(padding, clientX - cardWidth - 18);
  }
  if (top + cardHeight + padding > viewportH) {
    top = Math.max(padding, clientY - cardHeight - 18);
  }

  el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
}

export function HoverTooltip({ plot, visible }: HoverTooltipProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      lastPosRef.current = { x: e.clientX, y: e.clientY };
      if (cardRef.current) {
        positionTooltipElement(cardRef.current, e.clientX, e.clientY);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

  useEffect(() => {
    if (visible && plot && cardRef.current && lastPosRef.current) {
      positionTooltipElement(cardRef.current, lastPosRef.current.x, lastPosRef.current.y);
    }
  }, [visible, plot]);

  if (!visible || !plot) return null;

  const badge = STATUS_BADGE[plot.status];
  const areaText = formatPlotArea(plot);
  const dims = plot.dimensions ?? plot.bounds.measuredDimensions;

  return (
    <div
      ref={cardRef}
      style={{
        transform: lastPosRef.current
          ? undefined
          : 'translate3d(-9999px, -9999px, 0)',
      }}
      className="pointer-events-none fixed left-0 top-0 z-40 w-[256px] rounded-2xl border border-[#c9bda8]/85 bg-[#f6f1e7]/95 p-3.5 text-[#262019] shadow-glass backdrop-blur-2xl transition-opacity duration-150"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold tracking-tight text-[#262019]">{plot.code}</h3>
          <p className="mt-0.5 text-[11px] font-medium text-[#6d6152]">{plot.type}</p>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.classes}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
          {badge.label}
        </span>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[#d8cdba] pt-2.5 text-xs">
        <div className="flex items-center gap-1.5 text-[#3c3328]">
          <Maximize2 className="h-3.5 w-3.5 text-[#245539]" />
          <span className="font-semibold tabular-nums">{areaText}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[#5c5144]">
          <Ruler className="h-3.5 w-3.5 text-[#8d806e]" />
          <span className="truncate font-medium">{dims}</span>
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between">
        <span className="text-base font-bold tracking-tight text-[#262019] tabular-nums">
          {formatPrice(plot.price, plot.currency)}
        </span>
        <span className="text-[11px] font-semibold text-[#245539]">Inspect →</span>
      </div>
    </div>
  );
}
