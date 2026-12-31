'use client';

import { memo, useEffect, useState } from 'react';
import { SITE_LOCATION_SHORT } from '@/data/plots';
import type { SceneLoadStage } from '@/types/plot';

interface AerialArrivalOverlayProps {
  stage: SceneLoadStage;
  loadProgress: number | null;
  isSceneReady: boolean;
  isFading: boolean;
  loadError: string | null;
  onEnterNow: () => void;
  onRetry: () => void;
}

export const AerialArrivalOverlay = memo(function AerialArrivalOverlay({
  isSceneReady,
  isFading,
  loadError,
  onEnterNow,
  onRetry,
}: AerialArrivalOverlayProps) {
  const [isSlowNetwork, setIsSlowNetwork] = useState(false);

  useEffect(() => {
    if (isSceneReady || loadError) {
      setIsSlowNetwork(false);
      return;
    }
    const timer = window.setTimeout(() => setIsSlowNetwork(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [isSceneReady, loadError]);

  const blocksInteraction = !isSceneReady || Boolean(loadError);
  const showBackdrop = !isSceneReady || Boolean(loadError);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={!isSceneReady && !loadError}
      aria-label="Al Jannat Discovery Farm Houses — Preparing 3D Scene"
      className={`fixed inset-0 z-40 h-[100dvh] w-screen touch-none overflow-hidden transition-opacity duration-[650ms] ease-out ${
        isFading ? 'opacity-0' : 'opacity-100'
      } ${blocksInteraction && !isFading ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      {/* Clear Gate backdrop (reduced blur so the gate, doors & palms stay recognizable) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden bg-[#12110d] transition-opacity duration-[750ms] ease-out ${
          showBackdrop ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <img
          src="/images/logos/Gate.webp"
          alt=""
          decoding="async"
          fetchPriority="high"
          className="h-full w-full scale-[1.02] object-cover object-center blur-[1px]"
        />
        <div className="absolute inset-0 bg-[#12110d]/46" />
        <div
          style={{
            background:
              'radial-gradient(ellipse 62% 56% at 50% 48%, rgba(14,13,9,0.56) 0%, rgba(14,13,9,0.22) 60%, rgba(14,13,9,0.68) 100%)',
          }}
          className="absolute inset-0"
        />
      </div>

      {/* Centered Borderless Brand Lockup — continuously animated while loading */}
      <div
        className={`relative z-10 flex h-full w-full max-w-full flex-col items-center justify-center overflow-hidden px-5 py-6 text-center transition-opacity duration-[600ms] ease-out ${
          isSceneReady && !loadError ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="flex max-w-full flex-col items-center">
          <div className="animate-loader-rise-1">
            <p className="animate-brand-breath font-display text-[clamp(1.45rem,4.5vw,2.3rem)] font-normal uppercase leading-none tracking-[0.18em] drop-shadow-[0_3px_14px_rgba(8,8,5,0.75)]">
              <span className="animate-gold-text-shimmer inline-block bg-gradient-to-r from-[#C6A254] via-[#FFF4C8] to-[#C6A254] bg-[length:220%_100%] bg-clip-text text-transparent">
                Al Jannat
              </span>
            </p>
          </div>

          <div className="animate-loader-rise-2">
            <h1
              style={{ animationDelay: '350ms' }}
              className="animate-brand-breath mt-1 font-display text-[clamp(2.85rem,10.5vw,5.4rem)] font-normal uppercase leading-[0.94] tracking-[0.06em] drop-shadow-[0_5px_20px_rgba(8,8,5,0.78)]"
            >
              <span className="animate-gold-text-shimmer inline-block bg-gradient-to-r from-[#C29B4E] via-[#FFF4C6] to-[#C29B4E] bg-[length:220%_100%] bg-clip-text text-transparent">
                Discovery
              </span>
            </h1>
          </div>

          <div className="animate-loader-rise-3">
            <p
              style={{ animationDelay: '700ms' }}
              className="animate-brand-breath mt-2 font-display text-[clamp(0.95rem,3vw,1.45rem)] font-normal uppercase tracking-[0.26em] drop-shadow-[0_2px_12px_rgba(8,8,5,0.72)]"
            >
              <span className="animate-gold-text-shimmer inline-block bg-gradient-to-r from-[#E2D4B6] via-[#FFF8E4] to-[#E2D4B6] bg-[length:220%_100%] bg-clip-text text-transparent">
                Farm Houses
              </span>
            </p>
          </div>

          <p className="animate-loader-rise-3 mt-2 text-[10.5px] font-medium uppercase tracking-[0.2em] text-[#EFE3C8]/90 [text-shadow:0_2px_10px_rgba(8,8,5,0.75)] sm:text-xs">
            {SITE_LOCATION_SHORT}
          </p>
        </div>

        <span
          aria-hidden="true"
          className="my-4 h-px w-16 bg-gradient-to-r from-transparent via-[#DFBE72]/80 to-transparent sm:my-5"
        />

        <img
          src="/images/logos/al-jannat-logo-replaced.webp"
          alt="Al Jannat Farmhouse Discovery"
          decoding="async"
          fetchPriority="high"
          className="animate-logo-float-soft h-[clamp(4.2rem,11vh,6.75rem)] w-auto shrink-0 object-contain drop-shadow-[0_10px_26px_rgba(8,8,5,0.78)]"
        />

        <div className="mt-5 max-w-full sm:mt-6">
          {loadError ? (
            <div className="pointer-events-auto flex flex-col items-center gap-2.5 text-center">
              <p className="text-xs leading-relaxed text-[#E8DEC6]/95">
                The 3D masterplan could not be loaded on this connection.
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="border-b border-[#B99A5C] pb-0.5 text-xs font-medium uppercase tracking-[0.08em] text-[#E8DEC6] transition-colors hover:border-[#E8DEC6] hover:text-white"
              >
                Reload
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="inline-flex items-center justify-center gap-2">
                <span className="animate-status-breath font-display text-[14px] font-normal uppercase tracking-[0.22em] text-[#FFF1CB] [text-shadow:0_2px_12px_rgba(8,8,5,0.85)] sm:text-[16px]">
                  Preparing 3D Scene
                </span>
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span
                    style={{ animationDelay: '0ms' }}
                    className="animate-dot-wave h-1.5 w-1.5 rounded-full bg-[#F2D58C]"
                  />
                  <span
                    style={{ animationDelay: '220ms' }}
                    className="animate-dot-wave h-1.5 w-1.5 rounded-full bg-[#F2D58C]"
                  />
                  <span
                    style={{ animationDelay: '440ms' }}
                    className="animate-dot-wave h-1.5 w-1.5 rounded-full bg-[#F2D58C]"
                  />
                </span>
              </div>
              {isSlowNetwork && (
                <p className="text-[10.5px] font-normal text-[#EFE3C8]/80 [text-shadow:0_1px_8px_rgba(8,8,5,0.8)]">
                  Taking a little longer on this connection
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Subtle lower-right handover link once live 3D aerial view is running */}
      {isSceneReady && !isFading && !loadError && (
        <button
          type="button"
          onClick={onEnterNow}
          className="pointer-events-auto fixed bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] right-[calc(env(safe-area-inset-right)+1.5rem)] z-20 border-b border-[#B99A5C]/65 pb-0.5 text-[11px] font-medium tracking-[0.08em] text-[#E8DEC6]/90 transition-colors hover:border-[#E8DEC6] hover:text-white sm:bottom-10 sm:right-10"
        >
          Enter masterplan
        </button>
      )}
    </div>
  );
});
