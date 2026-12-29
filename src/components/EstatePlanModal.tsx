'use client';

import { memo, useEffect, useState } from 'react';
import { ExternalLink, Map as MapIcon, MapPin, X } from 'lucide-react';
import { GOOGLE_MAPS_URL, SITE_LOCATION_SHORT } from '@/data/plots';
import type { DiscoveredPlot } from '@/types/plot';

interface EstatePlanModalProps {
  isOpen: boolean;
  plots: DiscoveredPlot[];
  onClose: () => void;
  onSwitchToTopView: () => void;
}

export const EstatePlanModal = memo(function EstatePlanModal({
  isOpen,
  plots,
  onClose,
  onSwitchToTopView,
}: EstatePlanModalProps) {
  const [hasBeenOpened, setHasBeenOpened] = useState(isOpen);

  useEffect(() => {
    if (isOpen) {
      setHasBeenOpened(true);
    }
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const totalCount = plots.length;
  const availableCount = plots.filter((p) => p.status === 'available').length;
  const reservedCount = plots.filter((p) => p.status === 'reserved').length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Al Jannat Farmhouse Discovery Masterplan"
      aria-hidden={!isOpen}
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 transition-all duration-300 ease-out ${
        isOpen
          ? 'pointer-events-auto bg-black/35 opacity-100 backdrop-blur-sm'
          : 'pointer-events-none bg-black/0 opacity-0'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-2xl overflow-hidden rounded-2xl border border-[#f6e3b0]/80 bg-gradient-to-br from-[#faecc4]/[0.93] via-[#efd58c]/[0.91] to-[#d9b259]/[0.93] text-[#111111] shadow-[0_20px_50px_rgba(92,66,18,0.3),inset_0_1px_0_rgba(255,252,240,0.85)] backdrop-blur-md transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isOpen ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-4 scale-[0.97] opacity-0'
        }`}
      >
        {/* Modal Header */}
        <div className="relative flex items-center justify-between border-b border-[#8a6518]/15 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-[0.12em] text-[#111111]">
              Masterplan Overview
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#4a3712]">
              Al Jannat Farmhouse Discovery
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plan overview"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] text-[#111111] transition hover:from-[#fffef2] hover:to-[#fde68a]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Aerial Masterplan Preview (lazy-mounted on first open to save initial load bandwidth) */}
        <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#8a6518]/15 bg-[#fffef2]/20">
          {hasBeenOpened && (
            <img
              src="/images/gallery/aerial-estate.webp"
              alt="Al Jannat Farmhouse Discovery aerial estate plan"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent"
          />
          <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fef9c3] bg-gradient-to-br from-[#fffef2]/[0.92] via-[#fef9c3]/[0.88] to-[#fde68a]/[0.92] px-3 py-1 text-[11px] font-semibold text-[#111111] shadow-[0_6px_16px_rgba(92,66,18,0.22)] backdrop-blur-sm">
              <MapPin className="h-3 w-3 text-[#111111]" />
              {SITE_LOCATION_SHORT}
            </span>
          </div>
        </div>

        {/* Segmented Live Plot Counts */}
        <div className="grid grid-cols-3 divide-x divide-[#8a6518]/15 border-b border-[#8a6518]/15 bg-[#fffef2]/[0.58]">
          <div className="px-3 py-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4a3712]">
              Total Plots
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[#111111]">
              {totalCount}
            </div>
          </div>
          <div className="px-3 py-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4a3712]">
              Available
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-emerald-800">
              {availableCount}
            </div>
          </div>
          <div className="px-3 py-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4a3712]">
              Reserved
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-orange-800">
              {reservedCount}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5">
          <a
            href={GOOGLE_MAPS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] px-3.5 py-2 text-xs font-semibold text-[#111111] shadow-sm transition hover:from-[#fffef2] hover:to-[#fde68a]"
          >
            <span>Open in Google Maps</span>
            <ExternalLink className="h-3.5 w-3.5 text-[#111111]" />
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] px-3.5 py-2 text-xs font-semibold text-[#111111] transition hover:from-[#fffef2] hover:to-[#fde68a]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onSwitchToTopView();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#111111] px-4 py-2 text-xs font-semibold text-[#fef9c3] shadow-[0_6px_16px_rgba(36,27,9,0.28)] transition hover:bg-[#241d10]"
            >
              <MapIcon className="h-3.5 w-3.5 text-[#fef9c3]" />
              <span>90° Interactive Map</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
