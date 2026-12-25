'use client';

import { useEffect, useState } from 'react';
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
  formatPrice,
} from '@/data/plots';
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
    badge: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  reserved: {
    label: 'Reserved',
    badge: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
    dot: 'bg-amber-400',
  },
};

export function PlotDetailDrawer({
  plot,
  plots,
  onSelectPlot,
  onBackToOverview,
}: PlotDetailDrawerProps) {
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);
  const [cachedPlot, setCachedPlot] = useState<DiscoveredPlot | null>(plot);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (plot) {
      setCachedPlot(plot);
    }
  }, [plot]);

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

  const activePlot = plot ?? cachedPlot;
  if (!activePlot) return null;

  const isOpen = Boolean(plot);
  const statusStyle = STATUS_STYLES[activePlot.status];
  const areaText = formatPlotArea(activePlot);
  const dims = activePlot.dimensions ?? activePlot.bounds.measuredDimensions;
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
      aria-hidden={!isOpen}
      className={`fixed bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] left-3 right-3 z-30 transition-all duration-300 ease-out md:bottom-4 md:left-auto md:right-4 md:top-20 md:w-[320px] lg:bottom-5 lg:right-5 lg:top-24 lg:w-[356px] ${
        isOpen
          ? 'pointer-events-auto translate-y-0 opacity-100 md:translate-x-0'
          : 'pointer-events-none translate-y-6 opacity-0 md:translate-y-0 md:translate-x-8'
      }`}
    >
      {/* Mobile-only tooltip above the expand button */}
      <div
        className={`pointer-events-none absolute -top-9 right-10 z-40 flex flex-col items-end transition-all duration-200 md:hidden ${
          isOpen && !isMobileExpanded ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
        }`}
      >
        <span className="rounded-full border border-[#d4af64]/45 bg-[#18140f]/95 px-2.5 py-1 text-[11px] font-semibold tracking-tight text-[#fbf7ee] shadow-lg">
          Click for details
        </span>
        <span className="mr-4 h-2 w-2 -translate-y-1 rotate-45 border-b border-r border-[#d4af64]/45 bg-[#18140f]/95" />
      </div>

      <div
        className={`flex flex-col overflow-hidden rounded-3xl border border-[#d4af64]/45 bg-[#18140f]/95 text-[#fbf7ee] shadow-2xl shadow-black/50 transition-all duration-300 ease-out sm:backdrop-blur-xl md:h-full md:max-h-none ${
          isMobileExpanded ? 'max-h-[78dvh]' : 'max-h-[36dvh]'
        }`}
      >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[#d4af64]/20 px-4 pb-2.5 pt-3 sm:px-5 md:pb-3.5 md:pt-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-base font-bold tracking-tight text-[#fbf7ee] md:text-lg">
              {activePlot.code}
            </h2>
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusStyle.badge}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
              {statusStyle.label}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs font-medium text-[#b9ac94]">{activePlot.type}</p>
        </div>

        {/* Mobile Header Controls: Collapse only when expanded; Expand + Close when collapsed */}
        <div className="flex shrink-0 items-center gap-1.5 md:hidden">
          {isMobileExpanded ? (
            <button
              type="button"
              onClick={() => setIsMobileExpanded(false)}
              aria-label="Collapse details"
              title="Collapse details"
              className="rounded-full border border-[#d4af64]/30 bg-[#221d15] p-2 text-[#e5dcc9] transition hover:border-[#e5be67]/60 hover:bg-[#2d261b] hover:text-[#fbf7ee]"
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
                className="rounded-full border border-[#d4af64]/30 bg-[#221d15] p-2 text-[#e5dcc9] transition hover:border-[#e5be67]/60 hover:bg-[#2d261b] hover:text-[#fbf7ee]"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onBackToOverview}
                aria-label="Close details"
                title="Back to Estate Overview"
                className="rounded-full border border-[#d4af64]/30 bg-[#221d15] p-2 text-[#e5dcc9] transition hover:border-[#e5be67]/60 hover:bg-[#2d261b] hover:text-[#fbf7ee]"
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
          className="hidden rounded-full border border-[#d4af64]/30 bg-[#221d15] p-2 text-[#e5dcc9] transition hover:border-[#e5be67]/60 hover:bg-[#2d261b] hover:text-[#fbf7ee] md:inline-flex"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Compact Mobile Summary Row (only visible when collapsed on mobile) */}
      {!isMobileExpanded && (
        <div className="flex items-center justify-between gap-3 px-4 py-2 text-xs md:hidden">
          <div className="flex items-center gap-1.5 font-semibold text-[#fbf7ee] tabular-nums">
            <Maximize2 className="h-3.5 w-3.5 text-[#e5be67]" />
            <span>{areaText}</span>
          </div>
          <span className="text-base font-bold tracking-tight text-[#e5be67] tabular-nums">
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
        <div className="rounded-2xl border border-[#d4af64]/25 bg-[#221d15]/95 p-3.5">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#b9ac94]">
              Listed Price
            </span>
            <span className="text-xl font-bold tracking-tight text-[#e5be67] tabular-nums">
              {formatPrice(activePlot.price, activePlot.currency)}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#d4af64]/20 pt-3 text-xs">
            <div className="rounded-xl border border-[#d4af64]/20 bg-[#262118] px-2.5 py-2">
              <div className="flex items-center gap-1 text-[11px] font-medium text-[#b9ac94]">
                <Maximize2 className="h-3 w-3 text-[#e5be67]" />
                <span>Size</span>
              </div>
              <div className="mt-0.5 font-semibold text-[#fbf7ee] tabular-nums">{areaText}</div>
            </div>

            <div className="rounded-xl border border-[#d4af64]/20 bg-[#262118] px-2.5 py-2">
              <div className="flex items-center gap-1 text-[11px] font-medium text-[#b9ac94]">
                <Ruler className="h-3 w-3 text-[#e5be67]" />
                <span>Dimensions</span>
              </div>
              <div className="mt-0.5 font-semibold text-[#fbf7ee]">{dims}</div>
            </div>

            {activePlot.facing && (
              <div className="col-span-2 flex items-center justify-between rounded-xl border border-[#d4af64]/20 bg-[#262118] px-2.5 py-2">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#b9ac94]">
                  <Compass className="h-3.5 w-3.5 text-[#e5be67]" />
                  Facing
                </span>
                <span className="font-semibold text-[#fbf7ee]">{activePlot.facing}</span>
              </div>
            )}
          </div>
        </div>

        {/* Concise Description */}
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#b9ac94]">
            Description
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-[#e5dcc9]">{activePlot.description}</p>
        </div>

        {/* Concise Location + Google Maps Link */}
        <a
          href={GOOGLE_MAPS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-2 rounded-2xl border border-[#d4af64]/25 bg-[#221d15]/95 px-3.5 py-2.5 text-xs transition hover:border-[#e5be67]/55 hover:bg-[#272117]"
        >
          <span className="flex min-w-0 items-center gap-2 font-medium text-[#e5dcc9]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#e5be67]" />
            <span className="truncate">{SITE_LOCATION_SHORT}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#e5be67]">
            Google Maps
            <ExternalLink className="h-3 w-3" />
          </span>
        </a>
      </div>

      {/* Footer Actions */}
      <div className="space-y-2 border-t border-[#d4af64]/20 bg-[#18140f]/95 px-4 py-2.5 sm:px-5 md:py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onBackToOverview}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af64]/35 bg-[#221d15] px-3 py-1.5 text-xs font-semibold text-[#fbf7ee] shadow-sm transition hover:border-[#e5be67]/65 hover:bg-[#2d261b]"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#e5be67]" />
              Overview
            </button>

            <button
              type="button"
              onClick={handleShare}
              aria-label={`Share ${activePlot.code} link`}
              title="Copy or share direct plot link"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm transition-all duration-200 ${
                copied
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#d4af64]/35 bg-[#221d15] text-[#fbf7ee] hover:border-[#e5be67]/65 hover:bg-[#2d261b]'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-[#e5be67]" />
                  <span>Share</span>
                </>
              )}
            </button>
          </div>

          {plots.length > 1 && (
            <div className="inline-flex items-center gap-1 rounded-full border border-[#d4af64]/30 bg-[#221d15] p-0.5 shadow-sm">
              <button
                type="button"
                onClick={() => prevPlot && onSelectPlot(prevPlot.meshName)}
                aria-label="Previous plot"
                className="rounded-full p-1 text-[#c9bea8] transition hover:bg-[#2f281c] hover:text-[#e5be67] md:p-1.5"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[44px] text-center text-[11px] font-semibold text-[#e5dcc9] tabular-nums">
                {currentIndex + 1} / {plots.length}
              </span>
              <button
                type="button"
                onClick={() => nextPlot && onSelectPlot(nextPlot.meshName)}
                aria-label="Next plot"
                className="rounded-full p-1 text-[#c9bea8] transition hover:bg-[#2f281c] hover:text-[#e5be67] md:p-1.5"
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
          className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#e5be67] to-[#cfa044] px-4 py-2 text-xs font-bold text-[#1a140c] shadow-lg shadow-amber-950/35 transition-all duration-200 hover:-translate-y-0.5 hover:from-[#ecd07d] hover:to-[#d7ab4f] active:translate-y-0 active:scale-[0.99] md:py-2.5 md:text-sm"
        >
          <MessageCircle className="h-4 w-4" />
          Inquire via WhatsApp ({activePlot.code})
        </a>
      </div>
      </div>
    </aside>
  );
}
