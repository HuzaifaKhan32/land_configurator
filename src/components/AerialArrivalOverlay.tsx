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

const AL_JANNAT_CHARS = Array.from('AL JANNAT');
const DISCOVERY_CHARS = Array.from('DISCOVERY');

const GRAIN_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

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
      className={`fixed inset-0 z-40 h-[100dvh] w-screen touch-none overflow-hidden transition-opacity duration-[700ms] ease-out ${
        isFading ? 'opacity-0' : 'opacity-100'
      } ${blocksInteraction && !isFading ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      {/* Full-Viewport Borderless Gate Picture Backdrop */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden bg-[#181611] transition-opacity duration-[850ms] ease-out ${
          showBackdrop ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <img
          src="/images/logos/Gate.webp"
          alt=""
          decoding="async"
          fetchPriority="high"
          className="animate-backdrop-drift h-full w-full object-cover object-center"
        />

        {/* Warm architectural glaze keeping the gate & palms visible while framing gold typography */}
        <div
          style={{
            background:
              'linear-gradient(180deg, rgba(16,18,13,0.72) 0%, rgba(18,17,12,0.58) 45%, rgba(14,13,9,0.82) 100%)',
          }}
          className="absolute inset-0"
        />

        {/* Soft center vignette for luminous gold legibility with zero hard edges */}
        <div
          style={{
            background:
              'radial-gradient(ellipse 72% 62% at 50% 48%, rgba(15,15,11,0.56) 0%, rgba(15,15,11,0.22) 64%, rgba(15,15,11,0.62) 100%)',
          }}
          className="absolute inset-0"
        />

        {/* Subtle organic film grain */}
        <div
          style={{
            backgroundImage: GRAIN_DATA_URI,
            backgroundSize: '180px 180px',
          }}
          className="absolute inset-0 opacity-[0.035]"
        />
      </div>

      {/* Centered Borderless Brand Stack — clamped for zero mobile overflow or scroll */}
      <div
        className={`relative z-10 flex h-full w-full max-w-full flex-col items-center justify-center overflow-hidden px-4 py-5 text-center transition-opacity duration-[700ms] ease-out sm:px-6 ${
          isSceneReady && !loadError ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Logo-Proportioned Continuous Gold Brand Typography Lockup */}
        <div className="flex max-w-full flex-col items-center">
          {/* AL JANNAT — Top brand line */}
          <p
            aria-label="AL JANNAT"
            className="animate-title-clip font-display text-[clamp(1.65rem,5.2vw,2.75rem)] font-normal leading-[1.06] tracking-[0.12em] drop-shadow-[0_3px_14px_rgba(10,10,7,0.68)]"
          >
            {AL_JANNAT_CHARS.map((char, idx) => (
              <span
                key={`aj-${idx}-${char}`}
                aria-hidden="true"
                className="inline-block overflow-hidden align-bottom"
              >
                <span
                  style={{ animationDelay: `${120 + idx * 44}ms` }}
                  className="animate-char-rise inline-block"
                >
                  <span
                    style={{
                      animationDelay: `${idx * 160}ms, ${880 + idx * 130}ms`,
                    }}
                    className="animate-letter-luminous inline-block bg-gradient-to-r from-[#B99A5C] via-[#FAF0C8] to-[#B99A5C] bg-[length:240%_100%] bg-clip-text text-transparent"
                  >
                    {char === ' ' ? '\u00A0' : char}
                  </span>
                </span>
              </span>
            ))}
          </p>

          {/* DISCOVERY — Largest centerpiece matching logo & gate wall proportions */}
          <h1
            aria-label="DISCOVERY"
            style={{ animationDelay: '460ms' }}
            className="animate-title-clip mt-0.5 font-display text-[clamp(2.65rem,9.5vw,5.4rem)] font-normal leading-[0.98] tracking-[0.06em] drop-shadow-[0_5px_22px_rgba(10,10,7,0.72)]"
          >
            {DISCOVERY_CHARS.map((char, idx) => (
              <span
                key={`disc-${idx}-${char}`}
                aria-hidden="true"
                className="inline-block overflow-hidden align-bottom"
              >
                <span
                  style={{ animationDelay: `${520 + idx * 42}ms` }}
                  className="animate-char-rise inline-block"
                >
                  <span
                    style={{
                      animationDelay: `${260 + idx * 150}ms, ${1150 + idx * 120}ms`,
                    }}
                    className="animate-letter-luminous inline-block bg-gradient-to-r from-[#B8924C] via-[#FFF2C4] to-[#B8924C] bg-[length:240%_100%] bg-clip-text text-transparent"
                  >
                    {char}
                  </span>
                </span>
              </span>
            ))}
          </h1>

          {/* FARM HOUSES — Increased secondary line in matching editorial serif */}
          <div className="mt-1.5 overflow-hidden">
            <p
              style={{ animationDelay: '1180ms' }}
              className="animate-location-rise font-display text-[clamp(1rem,3.2vw,1.55rem)] font-normal uppercase tracking-[0.22em] text-[#EFE4CC] [text-shadow:0_2px_14px_rgba(10,10,7,0.68)]"
            >
              <span className="animate-farmhouses-cadence inline-block">
                Farm Houses
              </span>
            </p>
          </div>

          {/* Location */}
          <div className="mt-2 overflow-hidden">
            <p className="animate-location-rise text-[11px] font-medium uppercase tracking-[0.16em] text-[#E8DEC6]/75 [text-shadow:0_2px_10px_rgba(10,10,7,0.65)] sm:text-xs">
              {SITE_LOCATION_SHORT}
            </p>
          </div>
        </div>

        {/* Minimal Gold Hairline Divider */}
        <span
          aria-hidden="true"
          className="my-4 h-px w-14 bg-gradient-to-r from-transparent via-[#C7A661]/70 to-transparent sm:my-5 sm:w-20"
        />

        {/* Centered Original Al Jannat Logo (unmodified artwork & proportions) */}
        <img
          src="/images/logos/al-jannat-logo-replaced.webp"
          alt="Al Jannat Farmhouse Discovery"
          decoding="async"
          fetchPriority="high"
          className="h-[clamp(4.25rem,11.5vh,7.25rem)] w-auto shrink-0 object-contain drop-shadow-[0_10px_28px_rgba(10,10,6,0.72)]"
        />

        {/* No Loading Bar — Smooth Luminous "Preparing 3D Scene" Status */}
        <div className="mt-5 max-w-full sm:mt-6">
          {loadError ? (
            <div className="pointer-events-auto flex flex-col items-center gap-2.5 text-center">
              <p className="text-xs leading-relaxed text-[#E8DEC6]/90">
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
              <div className="inline-flex items-center justify-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="animate-status-dot h-1.5 w-1.5 bg-[#E8C97E] shadow-[0_0_8px_rgba(232,201,126,0.75)]"
                />
                <span className="animate-status-sweep inline-block bg-gradient-to-r from-[#C8B280] via-[#FFF3C8] to-[#C8B280] bg-[length:240%_100%] bg-clip-text font-display text-[15px] font-normal uppercase tracking-[0.2em] text-transparent sm:text-[17px]">
                  Preparing 3D Scene
                </span>
                <span
                  aria-hidden="true"
                  style={{ animationDelay: '1.3s' }}
                  className="animate-status-dot h-1.5 w-1.5 bg-[#E8C97E] shadow-[0_0_8px_rgba(232,201,126,0.75)]"
                />
              </div>

              {isSlowNetwork && (
                <p className="text-[10.5px] font-normal text-[#E8DEC6]/65">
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
