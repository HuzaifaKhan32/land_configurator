'use client';

import { memo, useEffect, useState } from 'react';
import { MasterplanBlueprintSvg, type BlueprintVisualPhase } from '@/components/MasterplanBlueprintSvg';
import { SITE_LOCATION_SHORT } from '@/data/plots';
import type { SceneLoadStage } from '@/types/plot';

interface AerialArrivalOverlayProps {
  stage: SceneLoadStage;
  isSceneReady: boolean;
  isDescentActive: boolean;
  isFading: boolean;
  loadError: string | null;
  onEnterNow: () => void;
  onRetry: () => void;
}

const LOADING_PHRASES = [
  'Preparing 3D Scene',
  'Mapping the masterplan',
  'Connecting the farmhouse plots',
  'Bringing the landscape to life',
  'Preparing the 3D environment',
];

function resolveStatusPhrase(stage: SceneLoadStage, cycleIndex: number): string {
  if (stage === 'arriving' || stage === 'ready') {
    return 'Your discovery begins here';
  }
  return LOADING_PHRASES[cycleIndex % LOADING_PHRASES.length];
}

/**
 * Full-screen borderless loader over crisp Gate.webp (zero blur filter lag).
 * Strict "one thing at a time" GPU-composited entrance sequence:
 *   0.00s: AL JANNAT
 *   0.46s: DISCOVERY
 *   1.02s: FARM HOUSES
 *   1.32s: GADAP, KARACHI
 *   1.58s: Gold hairline divider + untouched original logo (then lock completely fixed)
 *   2.05s+: ONLY the changing status text & 4-layer GPU-composited blueprint SVG animate
 *           until the background 3D scene finishes rendering.
 */
export const AerialArrivalOverlay = memo(function AerialArrivalOverlay({
  stage,
  isSceneReady,
  isDescentActive,
  isFading,
  loadError,
  onEnterNow,
  onRetry,
}: AerialArrivalOverlayProps) {
  const [showStageTwo, setShowStageTwo] = useState(false);
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [isSlowNetwork, setIsSlowNetwork] = useState(false);

  const targetPhrase = resolveStatusPhrase(stage, phraseIndex);
  const [displayedPhrase, setDisplayedPhrase] = useState(targetPhrase);
  const [phraseExiting, setPhraseExiting] = useState(false);

  // Stage 2 mounts cleanly once Stage 1 brand & logo have settled (~2.05s)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShowStageTwo(true);
      return;
    }
    const timer = window.setTimeout(() => setShowStageTwo(true), 2050);
    return () => window.clearTimeout(timer);
  }, []);

  // Continuously cycle contextual loading phrases strictly after Stage 2 mounts
  useEffect(() => {
    if (!showStageTwo || isSceneReady || loadError || isDescentActive) return;
    const interval = window.setInterval(() => {
      setPhraseIndex((prev) => prev + 1);
    }, 2400);
    return () => window.clearInterval(interval);
  }, [showStageTwo, isSceneReady, loadError, isDescentActive]);

  // Slow-connection whisper after 10 seconds
  useEffect(() => {
    if (isSceneReady || loadError) {
      setIsSlowNetwork(false);
      return;
    }
    const timer = window.setTimeout(() => setIsSlowNetwork(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [isSceneReady, loadError]);

  // Smooth exit-before-enter phrase swap
  useEffect(() => {
    if (targetPhrase === displayedPhrase) return;
    setPhraseExiting(true);
    const swap = window.setTimeout(() => {
      setDisplayedPhrase(targetPhrase);
      setPhraseExiting(false);
    }, 320);
    return () => window.clearTimeout(swap);
  }, [targetPhrase, displayedPhrase]);

  const showPreDescentBackdrop = !isDescentActive || Boolean(loadError);
  const blueprintPhase: BlueprintVisualPhase =
    isDescentActive && !loadError ? 'hidden' : 'blueprint';
  const blocksInteraction = !isDescentActive || Boolean(loadError);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={!isSceneReady && !loadError}
      aria-label="Al Jannat Discovery Farm Houses"
      className={`fixed inset-0 z-40 h-[100dvh] w-screen touch-none overflow-hidden transition-opacity duration-[700ms] ease-out ${
        isFading ? 'opacity-0' : 'opacity-100'
      } ${blocksInteraction && !isFading ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      {/* Crisp Gate.webp Backdrop (no full-screen blur filter = zero GPU lag) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden bg-[#12110d] transition-opacity duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          showPreDescentBackdrop ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <img
          src="/images/logos/Gate.webp"
          alt=""
          decoding="async"
          fetchPriority="high"
          className="h-full w-full scale-[1.01] object-cover object-center"
        />
        <div className="absolute inset-0 bg-[#12110d]/46" />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 64% 58% at 50% 48%, rgba(14,13,9,0.58) 0%, rgba(14,13,9,0.24) 60%, rgba(14,13,9,0.70) 100%)',
          }}
        />
      </div>

      {/* Exact Centered Vertical Stack (fades out cleanly before unobstructed 3D descent) */}
      <div
        className={`relative z-10 flex h-full w-full flex-col items-center justify-center px-5 py-6 text-center transition-opacity duration-[750ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isDescentActive && !loadError ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Stage 1 (0–2.05s): Strict one-by-one reveal, then 100% still & fixed */}
        <div className="flex max-w-full flex-col items-center">
          <p
            className="animate-loader-step font-display text-[clamp(1.35rem,4.2vw,2.2rem)] font-normal uppercase leading-none tracking-[0.18em] text-[#DFBE72] [text-shadow:0_3px_14px_rgba(8,8,5,0.75)]"
            style={{ animationDelay: '0ms', animationDuration: '480ms' }}
          >
            Al Jannat
          </p>

          <h1
            className="animate-loader-step mt-1 font-display text-[clamp(2.65rem,9.8vw,5.15rem)] font-normal uppercase leading-[0.94] tracking-[0.06em] text-[#EFE0B4] [text-shadow:0_5px_20px_rgba(8,8,5,0.78)]"
            style={{ animationDelay: '460ms', animationDuration: '560ms' }}
          >
            Discovery
          </h1>

          <p
            className="animate-loader-step mt-1.5 font-display text-[clamp(0.9rem,2.8vw,1.38rem)] font-normal uppercase tracking-[0.26em] text-[#E6D6B4] [text-shadow:0_2px_12px_rgba(8,8,5,0.72)]"
            style={{ animationDelay: '1020ms', animationDuration: '380ms' }}
          >
            Farm Houses
          </p>

          <p
            className="animate-loader-step mt-2 text-[10.5px] font-medium uppercase tracking-[0.2em] text-[#EFE3C8]/90 [text-shadow:0_2px_10px_rgba(8,8,5,0.75)] sm:text-xs"
            style={{ animationDelay: '1320ms', animationDuration: '340ms' }}
          >
            {SITE_LOCATION_SHORT}
          </p>

          <span
            aria-hidden="true"
            className="animate-loader-rule my-3.5 h-px w-16 bg-gradient-to-r from-transparent via-[#DFBE72]/80 to-transparent sm:my-4"
            style={{ animationDelay: '1580ms' }}
          />

          <img
            src="/images/logos/al-jannat-logo-replaced.webp"
            alt="Al Jannat Farmhouse Discovery"
            decoding="async"
            fetchPriority="high"
            className="animate-loader-logo h-[clamp(3.6rem,9.5vh,5.8rem)] w-auto shrink-0 object-contain drop-shadow-[0_10px_26px_rgba(8,8,5,0.78)]"
            style={{ animationDelay: '1580ms' }}
          />
        </div>

        {/* Stage 2 (2.05s+): ONLY changing status text & lightweight GPU blueprint SVG animate */}
        <div
          className={`mt-4 flex min-h-[24vh] w-full flex-col items-center justify-start transition-opacity duration-500 ease-out sm:mt-5 ${
            showStageTwo || Boolean(loadError) ? 'opacity-100' : 'opacity-0'
          }`}
        >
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
          ) : showStageTwo ? (
            <>
              <div className="flex h-7 items-center justify-center overflow-hidden">
                <p
                  key={displayedPhrase}
                  className={`font-display text-[13.5px] font-normal uppercase tracking-[0.22em] text-[#FFF1CB] [text-shadow:0_2px_12px_rgba(8,8,5,0.85)] sm:text-[15px] ${
                    phraseExiting ? 'animate-status-line-out' : 'animate-status-line-in'
                  }`}
                >
                  {displayedPhrase}
                </p>
              </div>
              {isSlowNetwork && (
                <p className="mt-0.5 text-[10px] font-normal tracking-[0.06em] text-[#EFE3C8]/75 [text-shadow:0_1px_8px_rgba(8,8,5,0.8)]">
                  Taking a little longer on this connection
                </p>
              )}

              <div className="mt-3 flex items-center justify-center sm:mt-3.5">
                <MasterplanBlueprintSvg
                  phase={blueprintPhase}
                  className="w-[min(76vw,260px)] sm:w-[320px] max-h-[21vh]"
                />
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* Discreet lower-right handover link once the 3D scene is ready */}
      {isSceneReady && !isFading && !loadError && (
        <button
          type="button"
          onClick={onEnterNow}
          className="pointer-events-auto fixed bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] right-[calc(env(safe-area-inset-right)+1.5rem)] z-30 border-b border-[#DFBE72]/70 pb-0.5 text-[11px] font-medium tracking-[0.08em] text-[#F4E6C6]/90 [text-shadow:0_1px_8px_rgba(8,8,5,0.65)] transition-colors hover:border-[#FFF5DC] hover:text-white sm:bottom-9 sm:right-10"
        >
          Enter masterplan
        </button>
      )}
    </div>
  );
});
