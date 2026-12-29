'use client';

import { memo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { GalleryImage } from '@/data/plots';

interface PlotImageCarouselProps {
  images: GalleryImage[];
}

export const PlotImageCarousel = memo(function PlotImageCarousel({ images }: PlotImageCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef<number | null>(null);

  if (!images || images.length === 0) return null;

  const total = images.length;
  const goTo = (index: number) => {
    setActiveIndex(((index % total) + total) % total);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    startXRef.current = e.clientX;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || startXRef.current === null) return;
    setDragOffsetPx(e.clientX - startXRef.current);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const threshold = 42;
    if (dragOffsetPx <= -threshold) {
      goTo(activeIndex + 1);
    } else if (dragOffsetPx >= threshold) {
      goTo(activeIndex - 1);
    }

    startXRef.current = null;
    setIsDragging(false);
    setDragOffsetPx(0);
  };

  const width = containerRef.current?.clientWidth || 300;
  const dragPercent = (dragOffsetPx / Math.max(1, width)) * 100;

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className={`group relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#8a6518]/20 bg-[#fffef2]/20 shadow-sm touch-pan-y ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div
          style={{
            transform: `translate3d(calc(-${activeIndex * 100}% + ${dragPercent}%), 0, 0)`,
          }}
          className={`flex h-full w-full ${
            isDragging ? '' : 'transition-transform duration-300 ease-out'
          }`}
        >
          {images.map((img) => (
            <div key={img.src} className="relative h-full w-full shrink-0 select-none">
              <img
                src={img.src}
                alt={img.alt}
                draggable={false}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
              <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#f3dc9b]/[0.90] via-[#e2c06b]/[0.88] to-[#c99e46]/[0.90] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#111111] shadow-sm backdrop-blur-sm">
                {img.tag}
              </span>
            </div>
          ))}
        </div>

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={() => goTo(activeIndex - 1)}
              aria-label="Previous image"
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#f3dc9b]/[0.90] via-[#e2c06b]/[0.88] to-[#c99e46]/[0.90] p-1.5 text-[#111111] shadow-sm backdrop-blur-sm transition hover:from-[#fffef2] hover:to-[#fde68a]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => goTo(activeIndex + 1)}
              aria-label="Next image"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#f3dc9b]/[0.90] via-[#e2c06b]/[0.88] to-[#c99e46]/[0.90] p-1.5 text-[#111111] shadow-sm backdrop-blur-sm transition hover:from-[#fffef2] hover:to-[#fde68a]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        {/* Slide Dots */}
        {total > 1 && (
          <div className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#f3dc9b]/[0.90] via-[#e2c06b]/[0.88] to-[#c99e46]/[0.90] px-2.5 py-1 shadow-sm backdrop-blur-sm">
            {images.map((img, i) => (
              <span
                key={img.src}
                className={`h-1.5 rounded-full transition-all ${
                  i === activeIndex ? 'w-4 bg-[#111111]' : 'w-1.5 bg-[#111111]/30'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
