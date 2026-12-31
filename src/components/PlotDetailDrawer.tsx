'use client';

import { memo, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  ExternalLink,
  MapPin,
  Maximize2,
  MessageCircle,
  Ruler,
  Share2,
  X,
} from 'lucide-react';
import { PlotImageCarousel } from '@/components/PlotImageCarousel';
import {
  GOOGLE_MAPS_URL,
  PLOT_GALLERY_IMAGES,
  SITE_LOCATION_SHORT,
  buildPlotShareUrl,
  buildWhatsAppUrl,
  formatPlotArea,
  formatPlotAreaSqFt,
  formatPrice,
} from '@/data/plots';
import {
  formatPlotDimensionsFeet,
  getPlotAllEdgeDimensions,
} from '@/lib/plotDimensions';
import type { DiscoveredPlot, PlotStatus } from '@/types/plot';

interface PlotDetailDrawerProps {
  plot: DiscoveredPlot | null;
  plots: DiscoveredPlot[];
  onSelectPlot: (meshName: string) => void;
  onBackToOverview: () => void;
}

const STATUS_STYLES: Record<PlotStatus, { label: string; badge: string; dot: string }> = {
  available: {
    label: 'Available',
    badge: 'border-emerald-700/30 bg-emerald-500/20 text-emerald-900',
    dot: 'bg-emerald-600',
  },
  reserved: {
    label: 'Reserved',
    badge: 'border-orange-700/35 bg-orange-500/20 text-orange-900',
    dot: 'bg-orange-600',
  },
};

export const PlotDetailDrawer = memo(function PlotDetailDrawer({
  plot,
  plots,
  onSelectPlot,
  onBackToOverview,
}: PlotDetailDrawerProps) {
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  // Reset mobile drawer & share state whenever user selects a different plot
  useEffect(() => {
    setIsMobileExpanded(false);
    setCopied(false);
  }, [plot?.meshName]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  if (!plot) return null;

  const activePlot = plot;
  const statusStyle = STATUS_STYLES[activePlot.status];
  const areaText = formatPlotArea(activePlot);
  const areaSqFtText = formatPlotAreaSqFt(activePlot);
  const dims = formatPlotDimensionsFeet(activePlot);
  const allEdges = getPlotAllEdgeDimensions(activePlot);
  const currentIndex = plots.findIndex((p) => p.meshName === activePlot.meshName);
  const prevPlot = currentIndex > 0 ? plots[currentIndex - 1] : plots[plots.length - 1];
  const nextPlot = currentIndex < plots.length - 1 ? plots[currentIndex + 1] : plots[0];
  const whatsAppUrl = buildWhatsAppUrl(activePlot);

  const handleShare = async () => {
    const shareUrl = buildPlotShareUrl(activePlot);
    const shareTitle = `${activePlot.code} — Al Jannat Farmhouse Discovery`;
    const shareText = `Check out ${activePlot.code} (${areaText}) at Al Jannat Farmhouse Discovery`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        return;
      }
    } catch {
      // Fallback below
    }

    if (typeof document !== 'undefined') {
      const input = document.createElement('textarea');
      input.value = shareUrl;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      try {
        input.select();
        if (document.execCommand('copy')) {
          setCopied(true);
        }
      } finally {
        document.body.removeChild(input);
      }
    }
  };

  return (
    <aside
      aria-label="Selected plot details"
      className="animate-plot-detail-fade-in pointer-events-auto fixed bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] left-3 right-3 z-30 opacity-0 md:bottom-4 md:left-auto md:right-4 md:top-4 md:w-[320px] lg:bottom-5 lg:right-5 lg:top-5 lg:w-[356px]"
    >
      {/* Mobile-only tooltip above the expand button */}
      <div
        className={`pointer-events-none absolute -top-9 right-10 z-40 flex flex-col items-end transition-all duration-200 md:hidden ${
          !isMobileExpanded ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
        }`}
      >
        <span className="rounded-full border border-[#fef9c3] bg-gradient-to-br from-[#fffef2]/[0.95] via-[#fef9c3]/[0.92] to-[#fde68a]/[0.95] px-2.5 py-1 text-[11px] font-semibold tracking-tight text-[#111111] shadow-[0_6px_16px_rgba(92,66,18,0.22)] backdrop-blur-sm">
          Click for details
        </span>
        <span className="mr-4 h-2 w-2 -translate-y-1 rotate-45 border-b border-r border-[#fef9c3] bg-[#fde68a]" />
      </div>

      <div
        className={`flex flex-col overflow-hidden rounded-2xl border border-[#f6e3b0]/80 bg-gradient-to-br from-[#faecc4]/[0.94] via-[#efd58c]/[0.92] to-[#d9b259]/[0.94] text-[#111111] shadow-[0_18px_46px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,252,240,0.8)] max-sm:backdrop-blur-none transition-all duration-300 ease-out sm:backdrop-blur-md md:h-full md:max-h-none ${
          isMobileExpanded ? 'max-h-[78dvh]' : 'max-h-[36dvh]'
        }`}
      >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[#8a6518]/15 px-4 pb-2.5 pt-3 sm:px-5 md:pb-3.5 md:pt-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display truncate text-[1.6rem] font-normal leading-none tracking-[0.02em] text-[#111111] md:text-[1.85rem]">
              {activePlot.code}
            </h2>
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusStyle.badge}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
              {statusStyle.label}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs font-medium text-[#4a3712]">{activePlot.type}</p>
        </div>

        {/* Mobile Header Controls: Collapse only when expanded; Expand + Close when collapsed */}
        <div className="flex shrink-0 items-center gap-1.5 md:hidden">
          {isMobileExpanded ? (
            <button
              type="button"
              onClick={() => setIsMobileExpanded(false)}
              aria-label="Collapse details"
              title="Collapse details"
              className="rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] p-2 text-[#111111] transition hover:from-[#fffef2] hover:to-[#fde68a]"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setIsMobileExpanded(true)}
                aria-label="Click for details"
                title="Click for details"
                className="rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] p-2 text-[#111111] transition hover:from-[#fffef2] hover:to-[#fde68a]"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onBackToOverview}
                aria-label="Close details"
                title="Back to Estate Overview"
                className="rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] p-2 text-[#111111] transition hover:from-[#fffef2] hover:to-[#fde68a]"
              >
                <X className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        {/* Desktop Close Button */}
        <button
          type="button"
          onClick={onBackToOverview}
          title="Back to Estate Overview (Esc)"
          className="hidden rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] p-2 text-[#111111] transition hover:from-[#fffef2] hover:to-[#fde68a] md:inline-flex"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Compact Mobile Summary Row (only visible when collapsed on mobile) */}
      {!isMobileExpanded && (
        <div className="flex items-center justify-between gap-3 px-4 py-2 text-xs md:hidden">
          <div className="type-technical flex items-center gap-1.5 font-semibold text-[#111111]">
            <Maximize2 className="h-3.5 w-3.5 text-[#3b2c0c]" />
            <span>{areaText}</span>
          </div>
          <span className="type-technical text-base font-bold tracking-tight text-[#111111]">
            {formatPrice(activePlot.price, activePlot.currency)}
          </span>
        </div>
      )}

      {/* Scrollable Body (always shown on md+, shown on mobile when expanded) */}
      <div
        className={`custom-scrollbar flex-1 space-y-4 overflow-y-auto px-5 py-4 ${
          isMobileExpanded ? 'block' : 'hidden md:block'
        }`}
      >
        {/* Site & Cattle Farm Image Carousel */}
        <PlotImageCarousel images={PLOT_GALLERY_IMAGES} />

        {/* Price & Specs */}
        <div className="rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.64] p-3.5">
          <div className="flex items-baseline justify-between">
            <span className="type-label text-[11px] text-[#4a3712]">
              Listed Price
            </span>
            <span className="type-technical text-xl font-bold tracking-tight text-[#111111]">
              {formatPrice(activePlot.price, activePlot.currency)}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#8a6518]/15 pt-3 text-xs">
            <div className="rounded-lg border border-[#8a6518]/15 bg-[#fffef2]/[0.66] px-2.5 py-2">
              <div className="flex items-center gap-1 text-[11px] font-medium text-[#4a3712]">
                <Maximize2 className="h-3 w-3 text-[#111111]" />
                <span>Size</span>
              </div>
              <div className="type-technical mt-0.5 font-semibold text-[#111111]">{areaText}</div>
              <div className="type-technical text-[10px] font-medium text-[#4a3712]">{areaSqFtText}</div>
            </div>

            <div className="rounded-lg border border-[#8a6518]/15 bg-[#fffef2]/[0.66] px-2.5 py-2">
              <div className="flex items-center gap-1 text-[11px] font-medium text-[#4a3712]">
                <Ruler className="h-3 w-3 text-[#111111]" />
                <span>Dimensions</span>
              </div>
              <div className="type-technical mt-0.5 font-semibold text-[#111111]">{dims}</div>
              <div className="text-[10px] font-medium text-[#4a3712]">Feet &amp; Inches</div>
            </div>

            {allEdges.length > 0 && (
              <div className="col-span-2 rounded-lg border border-[#8a6518]/15 bg-[#fffef2]/[0.66] px-2.5 py-2">
                <div className="type-label mb-1.5 flex items-center justify-between text-[10.5px] text-[#4a3712]">
                  <span>Boundary Dimensions (Ft &amp; In)</span>
                  <span className="type-technical text-[#111111]">{allEdges.length} Sides</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {allEdges.map((edge, idx) => (
                    <div
                      key={`${edge.side}-${idx}-${edge.label}`}
                      className="flex items-center justify-between rounded-md border border-[#8a6518]/12 bg-[#fffef2]/80 px-2 py-1 text-[11px]"
                    >
                      <span className="font-medium text-[#4a3712]">{edge.side}</span>
                      <span className="type-technical font-bold text-[#111111]">{edge.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activePlot.facing && (
              <div className="col-span-2 flex items-center justify-between rounded-lg border border-[#8a6518]/15 bg-[#fffef2]/[0.66] px-2.5 py-2">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#4a3712]">
                  <Compass className="h-3.5 w-3.5 text-[#111111]" />
                  Facing
                </span>
                <span className="font-semibold text-[#111111]">{activePlot.facing}</span>
              </div>
            )}
          </div>
        </div>

        {/* Concise Description */}
        <div>
          <h3 className="type-label text-[11px] text-[#4a3712]">
            Description
          </h3>
          <p className="type-body mt-1 text-[13px] text-[#241b09]">{activePlot.description}</p>
        </div>

        {/* Concise Location + Google Maps Link */}
        <a
          href={GOOGLE_MAPS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-2 rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.64] px-3.5 py-2.5 text-xs transition hover:bg-[#fffef2]/[0.86]"
        >
          <span className="flex min-w-0 items-center gap-2 font-medium text-[#241b09]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#111111]" />
            <span className="truncate">{SITE_LOCATION_SHORT}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#111111]">
            Google Maps
            <ExternalLink className="h-3 w-3" />
          </span>
        </a>
      </div>

      {/* Footer Actions */}
      <div className="space-y-2 border-t border-[#8a6518]/15 bg-[#fffef2]/[0.52] px-4 py-2.5 sm:px-5 md:py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onBackToOverview}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] px-3 py-1.5 text-xs font-semibold text-[#111111] shadow-sm transition hover:from-[#fffef2] hover:to-[#fde68a]"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#111111]" />
              Overview
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label={`Share ${activePlot.code} link`}
              title="Copy or share direct plot link"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm transition-all duration-200 ${
                copied
                  ? 'border-emerald-700/35 bg-emerald-500/20 text-emerald-900'
                  : 'border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] text-[#111111] hover:from-[#fffef2] hover:to-[#fde68a]'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-800" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-[#111111]" />
                  <span>Share</span>
                </>
              )}
            </button>
          </div>

          {plots.length > 1 && (
            <div className="inline-flex items-center gap-1 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] p-0.5 shadow-sm">
              <button
                type="button"
                onClick={() => prevPlot && onSelectPlot(prevPlot.meshName)}
                aria-label="Previous plot"
                className="rounded-full p-1 text-[#111111] transition hover:bg-[#fde68a]/60 md:p-1.5"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="type-technical min-w-[44px] text-center text-[11px] font-semibold text-[#111111]">
                {currentIndex + 1} / {plots.length}
              </span>
              <button
                type="button"
                onClick={() => nextPlot && onSelectPlot(nextPlot.meshName)}
                aria-label="Next plot"
                className="rounded-full p-1 text-[#111111] transition hover:bg-[#fde68a]/60 md:p-1.5"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <a
          href={whatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#111111] px-4 py-2 text-xs font-bold text-[#fef9c3] shadow-[0_6px_18px_rgba(36,27,9,0.28)] transition-all duration-200 hover:bg-[#241d10] active:scale-[0.99] md:py-2.5 md:text-sm"
        >
          <MessageCircle className="h-4 w-4" />
          Inquire via WhatsApp ({activePlot.code})
        </a>
      </div>
      </div>
    </aside>
  );
});
