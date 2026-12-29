'use client';

import { memo, useCallback, useEffect, useRef, useState } from 'react';

interface IntroVideoOverlayProps {
  isPlaying: boolean;
  isTransitioning: boolean;
  isSceneReady: boolean;
  onVideoReady: () => void;
  onStartTransition: () => void;
  onVideoError: () => void;
}

export const IntroVideoOverlay = memo(function IntroVideoOverlay({
  isPlaying,
  isTransitioning,
  isSceneReady,
  onVideoReady,
  onStartTransition,
  onVideoError,
}: IntroVideoOverlayProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const readyNotifiedRef = useRef(false);
  const transitionStartedRef = useRef(false);
  const errorNotifiedRef = useRef(false);
  const [hasEnded, setHasEnded] = useState(false);

  const notifyError = useCallback(() => {
    if (errorNotifiedRef.current) return;
    errorNotifiedRef.current = true;
    onVideoError();
  }, [onVideoError]);

  const attemptStart = useCallback(() => {
    const video = videoRef.current;
    if (!video || readyNotifiedRef.current || errorNotifiedRef.current) return;

    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          if (!readyNotifiedRef.current && !errorNotifiedRef.current) {
            readyNotifiedRef.current = true;
            onVideoReady();
          }
        })
        .catch(() => {
          notifyError();
        });
    } else {
      readyNotifiedRef.current = true;
      onVideoReady();
    }
  }, [notifyError, onVideoReady]);

  const triggerTransition = useCallback(() => {
    if (transitionStartedRef.current) return;
    transitionStartedRef.current = true;
    onStartTransition();
  }, [onStartTransition]);

  // Handle cached videos that already reached readyState >= 2 before hydration
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.readyState >= 2) {
      attemptStart();
    }
  }, [attemptStart]);

  // If the video finishes before the 3D scene is ready on slow devices, hold on
  // the last frame and crossfade the instant WebGL reports ready.
  useEffect(() => {
    if (hasEnded && isSceneReady) {
      triggerTransition();
    }
  }, [hasEnded, isSceneReady, triggerTransition]);

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !isSceneReady || transitionStartedRef.current) return;
    if (video.duration > 0 && video.currentTime >= video.duration - 0.55) {
      triggerTransition();
    }
  };

  const handleEnded = () => {
    setHasEnded(true);
    if (isSceneReady) {
      triggerTransition();
    }
  };

  const showPreparingPill = hasEnded && !isSceneReady && !isTransitioning;
  const showSkipButton = isPlaying && isSceneReady && !isTransitioning;

  return (
    <div
      aria-label="Al Jannat Farmhouse Discovery aerial introduction"
      className={`fixed inset-0 z-40 overflow-hidden bg-[#16120c] transition-opacity duration-700 ease-out ${
        isTransitioning ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <video
        ref={videoRef}
        src="/videos/hero-intro.mp4"
        poster="/videos/hero-intro-poster.webp"
        muted
        playsInline
        preload="auto"
        onLoadedData={attemptStart}
        onCanPlay={attemptStart}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
        onError={notifyError}
        className="h-full w-full object-cover object-center"
      />

      {/* Shown only if the video finished before the 3D scene finished preparing */}
      <div
        aria-live="polite"
        className={`pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] left-1/2 z-10 -translate-x-1/2 transition-all duration-300 ease-out ${
          showPreparingPill ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
        }`}
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#f3dc9b]/[0.88] via-[#e2c06b]/[0.86] to-[#c99e46]/[0.88] px-4 py-1.5 text-xs font-semibold text-[#111111] shadow-[0_6px_18px_rgba(92,66,18,0.26)] backdrop-blur-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#111111]" />
          <span>Preparing 3D view...</span>
        </div>
      </div>

      {/* Subtle Skip Intro button once the background 3D scene is ready */}
      <button
        type="button"
        onClick={triggerTransition}
        tabIndex={showSkipButton ? 0 : -1}
        className={`fixed bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] right-[calc(env(safe-area-inset-right)+1.25rem)] z-10 inline-flex items-center gap-1.5 rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#f3dc9b]/[0.88] via-[#e2c06b]/[0.86] to-[#c99e46]/[0.88] px-4 py-1.5 text-xs font-semibold text-[#111111] shadow-[0_6px_18px_rgba(92,66,18,0.26)] backdrop-blur-sm transition-all duration-500 ease-out hover:from-[#fffef2] hover:via-[#fef9c3] hover:to-[#fde68a] ${
          showSkipButton
            ? 'translate-y-0 opacity-100 delay-700'
            : 'pointer-events-none translate-y-2 opacity-0 delay-0'
        }`}
      >
        <span>Skip Intro</span>
        <span aria-hidden="true" className="text-[#111111]">
          →
        </span>
      </button>
    </div>
  );
});
