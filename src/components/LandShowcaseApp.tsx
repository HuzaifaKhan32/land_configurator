'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DomeHeader } from '@/components/DomeHeader';
import { IntroVideoOverlay } from '@/components/IntroVideoOverlay';
import { PlotDetailDrawer } from '@/components/PlotDetailDrawer';
import { StatusFilterBar } from '@/components/StatusFilterBar';
import { findPlotByShareParam, getPlotShareSlug } from '@/data/plots';
import { applyStatusOverrides, fetchLivePlotStatuses } from '@/lib/sheetStatuses';
import type {
  CameraCommand,
  DiscoveredPlot,
  PlotStatus,
  SceneBoundsInfo,
  StatusFilter,
  ViewMode,
} from '@/types/plot';

const LandCanvas = dynamic(
  () => import('@/components/LandCanvas').then((mod) => mod.LandCanvas),
  {
    ssr: false,
    loading: () => null,
  }
);

type IntroPhase = 'loading' | 'playing' | 'transitioning' | 'revealed';

export function LandShowcaseApp() {
  const [plots, setPlots] = useState<DiscoveredPlot[]>([]);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, PlotStatus>>({});
  const lastStatusFetchRef = useRef(0);

  const [selectedPlotName, setSelectedPlotName] = useState<string | null>(null);
  const [hoveredPlotName, setHoveredPlotName] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('3d');

  const [isSceneReady, setIsSceneReady] = useState(false);
  const [introPhase, setIntroPhase] = useState<IntroPhase>('loading');
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [skipVideo, setSkipVideo] = useState(false);
  const [loaderFading, setLoaderFading] = useState(false);
  const [loaderDismissed, setLoaderDismissed] = useState(false);
  const [uiEntranceComplete, setUiEntranceComplete] = useState(false);

  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    type: 'overview',
    nonce: 0,
  });

  // Skip the intro video for shared plot links or reduced-motion preferences
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasPlotParam = Boolean(new URLSearchParams(window.location.search).get('plot'));
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (hasPlotParam || prefersReducedMotion) {
      setSkipVideo(true);
    }
  }, []);

  // Safety timeout so a stalled video download never traps the user on the loader
  useEffect(() => {
    if (introPhase !== 'loading' || skipVideo || isVideoReady) return;
    const timer = window.setTimeout(() => setSkipVideo(true), 4500);
    return () => window.clearTimeout(timer);
  }, [introPhase, skipVideo, isVideoReady]);

  // Normal path: start intro video and dismiss loader once video can play
  useEffect(() => {
    if (skipVideo || !isVideoReady || introPhase !== 'loading') return;
    setIntroPhase('playing');
    setLoaderFading(true);
    const dismissTimer = window.setTimeout(() => setLoaderDismissed(true), 350);
    return () => window.clearTimeout(dismissTimer);
  }, [skipVideo, isVideoReady, introPhase]);

  // Skip/fallback path: reveal 3D scene directly once WebGL paints frame 1
  useEffect(() => {
    if (!skipVideo || !isSceneReady || introPhase !== 'loading') return;
    setIntroPhase('revealed');
    setLoaderFading(true);
    const dismissTimer = window.setTimeout(() => setLoaderDismissed(true), 320);
    return () => window.clearTimeout(dismissTimer);
  }, [skipVideo, isSceneReady, introPhase]);

  // Unmount video overlay cleanly once crossfade completes
  useEffect(() => {
    if (introPhase !== 'transitioning') return;
    const timer = window.setTimeout(() => setIntroPhase('revealed'), 720);
    return () => window.clearTimeout(timer);
  }, [introPhase]);

  const uiRevealed = introPhase === 'transitioning' || introPhase === 'revealed';

  // Clear entrance transition delays once the one-by-one reveal finishes
  useEffect(() => {
    if (!uiRevealed) return;
    const timer = window.setTimeout(() => setUiEntranceComplete(true), 1200);
    return () => window.clearTimeout(timer);
  }, [uiRevealed]);

  const handleSceneReady = useCallback(() => {
    setIsSceneReady(true);
  }, []);

  const handleVideoReady = useCallback(() => {
    setIsVideoReady(true);
  }, []);

  const handleStartTransition = useCallback(() => {
    setIntroPhase((prev) => (prev === 'revealed' ? prev : 'transitioning'));
  }, []);

  const handleVideoError = useCallback(() => {
    setSkipVideo(true);
  }, []);

  const deepLinkAppliedRef = useRef(false);

  const syncPlotUrl = useCallback((plot: DiscoveredPlot | null) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (plot) {
      url.searchParams.set('plot', getPlotShareSlug(plot));
    } else {
      url.searchParams.delete('plot');
    }
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);

  const handleSceneDiscovered = useCallback(
    (data: {
      plots: DiscoveredPlot[];
      sceneBounds: SceneBoundsInfo;
    }) => {
      setPlots(data.plots);
      if (!deepLinkAppliedRef.current && data.plots.length > 0 && typeof window !== 'undefined') {
        deepLinkAppliedRef.current = true;
        const param = new URLSearchParams(window.location.search).get('plot');
        if (param) {
          const matched = findPlotByShareParam(data.plots, param);
          if (matched) {
            setSelectedPlotName(matched.meshName);
            setCameraCommand((prev) => ({
              type: 'plot',
              plotName: matched.meshName,
              nonce: prev.nonce + 1,
            }));
          }
        }
      }
    },
    []
  );

  const handleSelectPlot = useCallback((meshName: string) => {
    setSelectedPlotName(meshName);
    setCameraCommand((prev) => ({
      type: 'plot',
      plotName: meshName,
      nonce: prev.nonce + 1,
    }));
  }, []);

  const handleBackToOverview = useCallback(() => {
    setSelectedPlotName(null);
    setCameraCommand((prev) => ({
      type: 'overview',
      nonce: prev.nonce + 1,
    }));
  }, []);

  const handleSwitchViewMode = useCallback((nextMode: ViewMode) => {
    setViewMode(nextMode);
    setSelectedPlotName(null);
    setCameraCommand((prev) => ({
      type: 'overview',
      nonce: prev.nonce + 1,
    }));
  }, []);

  // Escape key returns to overview
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedPlotName) {
        handleBackToOverview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPlotName, handleBackToOverview]);

  // Fetch live status-only overrides from published Google Sheets CSV on mount
  // and refresh when the visitor returns to the tab (>= 60s throttle).
  useEffect(() => {
    const controller = new AbortController();

    const loadStatuses = async () => {
      lastStatusFetchRef.current = Date.now();
      const next = await fetchLivePlotStatuses(controller.signal);
      if (next && !controller.signal.aborted) {
        setStatusOverrides(next);
      }
    };

    void loadStatuses();

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastStatusFetchRef.current < 60_000) return;
      void loadStatuses();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const effectivePlots = useMemo(
    () => applyStatusOverrides(plots, statusOverrides),
    [plots, statusOverrides]
  );

  const selectedPlot = useMemo(
    () => effectivePlots.find((p) => p.meshName === selectedPlotName) ?? null,
    [effectivePlots, selectedPlotName]
  );

  useEffect(() => {
    if (effectivePlots.length === 0) return;
    syncPlotUrl(selectedPlot);
  }, [effectivePlots.length, selectedPlot, syncPlotUrl]);

  const drawerPlots = useMemo(() => {
    if (statusFilter === 'all') return effectivePlots;
    const filtered = effectivePlots.filter((p) => p.status === statusFilter);
    if (selectedPlot && !filtered.some((p) => p.meshName === selectedPlot.meshName)) {
      return effectivePlots;
    }
    return filtered;
  }, [effectivePlots, statusFilter, selectedPlot]);

  return (
    <main
      onPointerLeave={() => {
        setHoveredPlotName(null);
      }}
      className="relative h-[100dvh] w-screen overflow-hidden bg-[#16120c] select-none"
    >
      {/* Full-Viewport Interactive 3D Scene */}
      <LandCanvas
        selectedPlotName={selectedPlotName}
        hoveredPlotName={hoveredPlotName}
        statusFilter={statusFilter}
        statusOverrides={statusOverrides}
        cameraCommand={cameraCommand}
        viewMode={viewMode}
        onSceneDiscovered={handleSceneDiscovered}
        onHoverPlot={setHoveredPlotName}
        onSelectPlot={handleSelectPlot}
        onSceneReady={handleSceneReady}
      />

      {/* Intro Video Overlay (plays while 3D scene prepares silently underneath) */}
      {!skipVideo && introPhase !== 'revealed' && (
        <IntroVideoOverlay
          isPlaying={introPhase === 'playing'}
          isTransitioning={introPhase === 'transitioning'}
          isSceneReady={isSceneReady}
          onVideoReady={handleVideoReady}
          onStartTransition={handleStartTransition}
          onVideoError={handleVideoError}
        />
      )}

      {/* Fast Animated Logo Startup Loader */}
      {!loaderDismissed && (
        <div
          aria-live="polite"
          aria-busy={skipVideo ? !isSceneReady : !isVideoReady}
          aria-label="Loading Al Jannat Farmhouse Discovery"
          className={`fixed inset-0 z-50 flex items-center justify-center bg-[#16120c] transition-opacity duration-300 ease-out ${loaderFading ? 'pointer-events-none opacity-0' : 'opacity-100'
            }`}
        >
          <div className="relative flex h-44 w-44 items-center justify-center sm:h-52 sm:w-52">
            <span
              aria-hidden="true"
              className="animate-logo-ring absolute inset-0 rounded-full border-2 border-[#d4af64]/45 bg-[#d4af64]/10"
            />
            <span
              aria-hidden="true"
              className="animate-logo-ring-delayed absolute inset-0 rounded-full border border-[#e5be67]/30"
            />
            <img
              src="/images/logos/al-jannat-logo.webp"
              alt="Al Jannat Farmhouse Discovery"
              decoding="async"
              fetchPriority="high"
              className="animate-logo-float relative z-10 h-24 w-auto object-contain drop-shadow-[0_10px_22px_rgba(38,32,25,0.18)] sm:h-28"
            />
          </div>
        </div>
      )}

      {/* Floating Dome Header */}
      <DomeHeader
        plots={effectivePlots}
        selectedPlotName={selectedPlotName}
        hasSelectedPlot={Boolean(selectedPlot)}
        viewMode={viewMode}
        onSwitchViewMode={handleSwitchViewMode}
        onSelectPlot={handleSelectPlot}
        onResetToOverview={handleBackToOverview}
        isRevealed={uiRevealed}
        isEntranceComplete={uiEntranceComplete}
      />

      {/* Bottom Filter Bar & Controls Hint (staggered reveal after intro; hides when a plot is focused) */}
      <div
        aria-hidden={!uiRevealed || Boolean(selectedPlot)}
        className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+3rem)] left-3 right-3 z-20 flex flex-col items-center gap-2 sm:bottom-[calc(env(safe-area-inset-bottom)+1rem)] sm:left-4 sm:right-4"
      >
        <div
          className={`transition-all ease-[cubic-bezier(0.22,1,0.36,1)] ${
            !uiEntranceComplete ? 'duration-[600ms] delay-[640ms]' : 'duration-300 delay-0'
          } ${
            !uiRevealed || selectedPlot
              ? 'pointer-events-none translate-y-6 scale-95 opacity-0'
              : 'translate-y-0 scale-100 opacity-100'
          }`}
        >
          <StatusFilterBar
            plots={effectivePlots}
            activeFilter={statusFilter}
            onFilterChange={setStatusFilter}
            disabled={!uiRevealed || Boolean(selectedPlot)}
          />
        </div>

        <p
          className={`hidden rounded-full border border-[#d4af64]/45 bg-[#18140f]/95 px-3.5 py-1 text-[11px] font-medium text-[#fbf7ee] shadow-lg backdrop-blur-xl transition-all ease-[cubic-bezier(0.22,1,0.36,1)] sm:block ${
            !uiEntranceComplete ? 'duration-500 delay-[780ms]' : 'duration-300 delay-0'
          } ${
            !uiRevealed || selectedPlot
              ? 'translate-y-3 opacity-0'
              : 'translate-y-0 opacity-100'
          }`}
        >
          Drag to pan · Scroll to zoom · Click any plot for 90° top view ·{' '}
          <kbd className="rounded border border-[#d4af64]/40 bg-[#2a2319] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#e5be67]">
            Esc
          </kbd>{' '}
          to reset
        </p>
      </div>

      {/* HyperHex Company Watermark */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+0.625rem)] right-[calc(env(safe-area-inset-right)+0.75rem)] z-20 select-none transition-all ease-[cubic-bezier(0.22,1,0.36,1)] sm:bottom-[calc(env(safe-area-inset-bottom)+1rem)] sm:right-5 ${
          !uiEntranceComplete ? 'duration-500 delay-[880ms]' : 'duration-200 delay-0'
        } ${
          !uiRevealed
            ? 'translate-y-2 opacity-0'
            : selectedPlot
              ? 'translate-y-0 opacity-0 md:opacity-80'
              : 'translate-y-0 opacity-85'
        }`}
      >
        <img
          src="/images/logos/hyperhex-logo.webp"
          alt="HyperHex"
          className="h-7 w-auto object-contain drop-shadow-[0_1px_5px_rgba(0,0,0,0.45)] sm:h-10"
        />
      </div>

      {/* Slide-out Detail Panel */}
      <PlotDetailDrawer
        plot={selectedPlot}
        plots={drawerPlots}
        onSelectPlot={handleSelectPlot}
        onBackToOverview={handleBackToOverview}
      />
    </main>
  );
}
