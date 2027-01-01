'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AerialArrivalOverlay } from '@/components/AerialArrivalOverlay';
import { DomeHeader } from '@/components/DomeHeader';
import { EstateInfoPanel } from '@/components/EstateInfoPanel';
import { EstatePlanModal } from '@/components/EstatePlanModal';
import { IntroVideoOverlay } from '@/components/IntroVideoOverlay';
import { PlotDetailDrawer } from '@/components/PlotDetailDrawer';
import { StatusFilterBar } from '@/components/StatusFilterBar';
import { CAMERA_FOCUS_TARGETS } from '@/data/estateInfo';
import { findPlotByShareParam, getPlotShareSlug } from '@/data/plots';
import { applyStatusOverrides, fetchLivePlotStatuses } from '@/lib/sheetStatuses';
import type {
  CameraCommand,
  CameraInteractionMode,
  DiscoveredPlot,
  InfoPanelTab,
  PlotStatus,
  SceneBoundsInfo,
  SceneLoadStage,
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

// Temporarily disabled; flip back to `true` to re-enable the intro video overlay.
const ENABLE_INTRO_VIDEO = false;

export function LandShowcaseApp() {
  const [plots, setPlots] = useState<DiscoveredPlot[]>([]);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, PlotStatus>>({});
  const lastStatusFetchRef = useRef(0);

  const [selectedPlotName, setSelectedPlotName] = useState<string | null>(null);
  const [isCameraTransitioning, setIsCameraTransitioning] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('3d');
  const [interactionMode, setInteractionMode] = useState<CameraInteractionMode>('pan');
  const [isAutoOrbiting, setIsAutoOrbiting] = useState(false);
  const [isVillageFocused, setIsVillageFocused] = useState(false);
  const [activeInfoTab, setActiveInfoTab] = useState<InfoPanelTab | null>(null);
  const [isPlanOpen, setIsPlanOpen] = useState(false);

  const [isSceneReady, setIsSceneReady] = useState(false);
  const [loadStage, setLoadStage] = useState<SceneLoadStage>('landscape');
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [introPhase, setIntroPhase] = useState<IntroPhase>('loading');
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [skipVideo, setSkipVideo] = useState(!ENABLE_INTRO_VIDEO);
  const [isArrivalActive, setIsArrivalActive] = useState(true);
  const [canStartDescent, setCanStartDescent] = useState(false);
  const [arrivalFading, setArrivalFading] = useState(false);
  const [arrivalDismissed, setArrivalDismissed] = useState(false);
  const [uiEntranceComplete, setUiEntranceComplete] = useState(false);
  const dismissTimerRef = useRef<number | null>(null);
  const mountTimeRef = useRef<number>(Date.now());

  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    type: 'overview',
    nonce: 0,
  });

  const scheduleArrivalDismiss = useCallback((delayMs: number) => {
    if (dismissTimerRef.current !== null) return;
    dismissTimerRef.current = window.setTimeout(() => {
      dismissTimerRef.current = null;
      setArrivalDismissed(true);
    }, delayMs);
  }, []);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
    };
  }, []);

  const handleLoadStageChange = useCallback((nextStage: SceneLoadStage) => {
    const order: Record<SceneLoadStage, number> = {
      landscape: 0,
      plots: 1,
      orchards: 2,
      arriving: 3,
      ready: 4,
      error: 99,
    };
    setLoadStage((prev) => {
      if (nextStage === 'error') return 'error';
      if (prev === 'error') return prev;
      return order[nextStage] > order[prev] ? nextStage : prev;
    });
  }, []);

  const handleSceneError = useCallback((error: Error) => {
    setLoadStage('error');
    setLoadError(error.message || 'Unable to load 3D masterplan.');
  }, []);

  const handleArrivalFadeStart = useCallback(() => {
    setArrivalFading(true);
    setIntroPhase('revealed');
  }, []);

  const handleArrivalComplete = useCallback(() => {
    setIsArrivalActive(false);
    setCanStartDescent(false);
    setArrivalFading(true);
    setIntroPhase('revealed');
    setLoadStage((prev) => (prev === 'error' ? prev : 'ready'));
    scheduleArrivalDismiss(750);
  }, [scheduleArrivalDismiss]);

  const handleRetryLoad = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  }, []);

  // Skip aerial arrival for shared plot links or reduced-motion preferences
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasPlotParam = Boolean(new URLSearchParams(window.location.search).get('plot'));
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (hasPlotParam || prefersReducedMotion) {
      setSkipVideo(true);
      setIsArrivalActive(false);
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
    setArrivalFading(true);
    scheduleArrivalDismiss(350);
  }, [skipVideo, isVideoReady, introPhase, scheduleArrivalDismiss]);

  // Deep-link / reduced-motion path: reveal immediately once WebGL paints frame 1
  useEffect(() => {
    if (!skipVideo || !isSceneReady || isArrivalActive || arrivalFading) return;
    setIntroPhase('revealed');
    setArrivalFading(true);
    setLoadStage((prev) => (prev === 'error' ? prev : 'ready'));
    scheduleArrivalDismiss(650);
  }, [skipVideo, isSceneReady, isArrivalActive, arrivalFading, scheduleArrivalDismiss]);

  // Start live 3D satellite descent as soon as scene is ready without stalling slow loads.
  // On ultra-fast warm caches (< 2.0s), allow just enough breathing room for blueprint -> brand.
  useEffect(() => {
    if (!skipVideo || !isSceneReady || !isArrivalActive || canStartDescent) return;
    const elapsed = Date.now() - mountTimeRef.current;
    const remaining = Math.max(0, 3800 - elapsed);
    if (remaining === 0) {
      setCanStartDescent(true);
      return;
    }
    const timer = window.setTimeout(() => setCanStartDescent(true), remaining);
    return () => window.clearTimeout(timer);
  }, [skipVideo, isSceneReady, isArrivalActive, canStartDescent]);

  // Safety fallback: never leave the arrival overlay active indefinitely once descent starts
  useEffect(() => {
    if (!skipVideo || !canStartDescent || !isArrivalActive) return;
    const fallbackTimer = window.setTimeout(() => {
      handleArrivalComplete();
    }, 11_500);
    return () => window.clearTimeout(fallbackTimer);
  }, [skipVideo, canStartDescent, isArrivalActive, handleArrivalComplete]);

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
            setIsCameraTransitioning(true);
            setSelectedPlotName(matched.meshName);
            setCameraCommand((prev) => ({
              type: 'plot',
              plotName: matched.meshName,
              transitionStyle: 'jump',
              nonce: prev.nonce + 1,
            }));
          }
        }
      }
    },
    []
  );

  const handleSelectPlot = useCallback((meshName: string) => {
    setIsAutoOrbiting(false);
    setIsVillageFocused(false);
    setActiveInfoTab(null);
    setIsCameraTransitioning(true);
    setSelectedPlotName(meshName);
    setCameraCommand((prev) => ({
      type: 'plot',
      plotName: meshName,
      transitionStyle: 'jump',
      nonce: prev.nonce + 1,
    }));
  }, []);

  const handleBackToOverview = useCallback(() => {
    setIsAutoOrbiting(false);
    setIsVillageFocused(false);
    setActiveInfoTab(null);
    setViewMode('3d');
    setSelectedPlotName(null);
    setCameraCommand((prev) => ({
      type: 'overview',
      transitionStyle: 'jump',
      nonce: prev.nonce + 1,
    }));
  }, []);

  const handleSwitchViewMode = useCallback((nextMode: ViewMode) => {
    setIsAutoOrbiting(false);
    setIsVillageFocused(false);
    setActiveInfoTab(null);
    setViewMode(nextMode);
    setSelectedPlotName(null);
    setCameraCommand((prev) => ({
      type: 'overview',
      transitionStyle: 'jump',
      nonce: prev.nonce + 1,
    }));
  }, []);

  const handleToggleAutoOrbit = useCallback(() => {
    setSelectedPlotName(null);
    setIsVillageFocused(false);
    setActiveInfoTab(null);
    setIsAutoOrbiting((prev) => {
      const next = !prev;
      if (next) {
        setViewMode((current) => (current === 'top' ? '3d' : current));
      }
      return next;
    });
  }, []);

  const handleToggleInteractionMode = useCallback(() => {
    setInteractionMode((prev) => (prev === 'pan' ? 'orbit' : 'pan'));
  }, []);

  const handleFocusPlace = useCallback((placeId: string) => {
    setIsAutoOrbiting(false);
    setSelectedPlotName(null);
    const focusingVillage = placeId === 'village';
    setIsVillageFocused(focusingVillage);
    if (placeId === 'overview') {
      setViewMode('3d');
      setCameraCommand((prev) => ({
        type: 'overview',
        transitionStyle: 'jump',
        nonce: prev.nonce + 1,
      }));
      return;
    }
    const target = CAMERA_FOCUS_TARGETS[placeId];
    if (!target) return;
    if (focusingVillage) {
      setIsCameraTransitioning(true);
    }
    setCameraCommand((prev) => ({
      type: 'location',
      targetPoint: target.targetPoint,
      cameraPosition: target.cameraPosition,
      transitionStyle: 'jump',
      nonce: prev.nonce + 1,
    }));
  }, []);

  const handleOpenInfoTab = useCallback(
    (tab: InfoPanelTab) => {
      setIsAutoOrbiting(false);
      setIsVillageFocused(false);
      setSelectedPlotName(null);
      setActiveInfoTab(tab);
      const target = CAMERA_FOCUS_TARGETS[tab];
      if (target) {
        setCameraCommand((prev) => ({
          type: 'location',
          targetPoint: target.targetPoint,
          cameraPosition: target.cameraPosition,
          transitionStyle: 'jump',
          nonce: prev.nonce + 1,
        }));
      }
    },
    []
  );

  const handleToggleHeaderInfoTab = useCallback(
    (tab: InfoPanelTab) => {
      if (activeInfoTab === tab) {
        setActiveInfoTab(null);
        return;
      }
      handleOpenInfoTab(tab);
    },
    [activeInfoTab, handleOpenInfoTab]
  );

  const handleCloseInfoPanel = useCallback(() => {
    setActiveInfoTab(null);
  }, []);

  const handleOpenPlan = useCallback(() => setIsPlanOpen(true), []);
  const handleClosePlan = useCallback(() => setIsPlanOpen(false), []);
  const handleSwitchToTopView = useCallback(() => {
    handleSwitchViewMode('top');
  }, [handleSwitchViewMode]);

  // Escape key closes info panel or returns to overview
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activeInfoTab) {
        setActiveInfoTab(null);
      } else if (selectedPlotName) {
        handleBackToOverview();
      } else if (isVillageFocused) {
        setIsVillageFocused(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeInfoTab, selectedPlotName, isVillageFocused, handleBackToOverview]);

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

  const showPlotDetails = Boolean(selectedPlot) && !isCameraTransitioning;

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#24251D] select-none">
      {/* Full-Viewport Interactive 3D Scene */}
      <LandCanvas
        selectedPlotName={selectedPlotName}
        statusFilter={statusFilter}
        statusOverrides={statusOverrides}
        cameraCommand={cameraCommand}
        viewMode={viewMode}
        interactionMode={interactionMode}
        isAutoOrbiting={isAutoOrbiting}
        isCameraTransitioning={isCameraTransitioning}
        isVillageFocused={isVillageFocused}
        isArrivalActive={isArrivalActive}
        isSceneReady={isSceneReady}
        canStartDescent={canStartDescent}
        onCameraTransitionChange={setIsCameraTransitioning}
        onAutoOrbitChange={setIsAutoOrbiting}
        onFocusLandmark={handleFocusPlace}
        onLoadStageChange={handleLoadStageChange}
        onLoadProgress={setLoadProgress}
        onSceneError={handleSceneError}
        onArrivalFadeStart={handleArrivalFadeStart}
        onArrivalComplete={handleArrivalComplete}
        onSceneDiscovered={handleSceneDiscovered}
        onSelectPlot={handleSelectPlot}
        onSceneReady={handleSceneReady}
      />

      {/* Intro Video Overlay (plays while 3D scene prepares silently underneath) */}
      {ENABLE_INTRO_VIDEO && !skipVideo && introPhase !== 'revealed' && (
        <IntroVideoOverlay
          isPlaying={introPhase === 'playing'}
          isTransitioning={introPhase === 'transitioning'}
          isSceneReady={isSceneReady}
          onVideoReady={handleVideoReady}
          onStartTransition={handleStartTransition}
          onVideoError={handleVideoError}
        />
      )}

      {/* Cinematic Arrival Loader over Gate Backdrop & Unobstructed 3D Satellite Descent */}
      {!arrivalDismissed && (
        <AerialArrivalOverlay
          stage={loadStage}
          isSceneReady={skipVideo ? isSceneReady : isVideoReady}
          isDescentActive={skipVideo ? canStartDescent && isArrivalActive : false}
          isFading={arrivalFading}
          loadError={loadError}
          onEnterNow={handleArrivalComplete}
          onRetry={handleRetryLoad}
        />
      )}

      {/* Floating Segmented Header */}
      <DomeHeader
        plots={effectivePlots}
        selectedPlotName={selectedPlotName}
        hasSelectedPlot={Boolean(selectedPlot)}
        viewMode={viewMode}
        interactionMode={interactionMode}
        isAutoOrbiting={isAutoOrbiting}
        activeInfoTab={activeInfoTab}
        isPlanOpen={isPlanOpen}
        onSwitchViewMode={handleSwitchViewMode}
        onToggleInteractionMode={handleToggleInteractionMode}
        onToggleAutoOrbit={handleToggleAutoOrbit}
        onOpenInfoTab={handleToggleHeaderInfoTab}
        onSelectPlot={handleSelectPlot}
        onResetToOverview={handleBackToOverview}
        onViewPlan={handleOpenPlan}
        isRevealed={uiRevealed}
        isEntranceComplete={uiEntranceComplete}
      />

      {/* Non-Blocking Estate Info Panel (About / About Land / Payment Plan / Places) */}
      {activeInfoTab && !selectedPlot && (
        <EstateInfoPanel
          activeTab={activeInfoTab}
          onSelectTab={handleOpenInfoTab}
          onFocusPlace={handleFocusPlace}
          onClose={handleCloseInfoPanel}
        />
      )}

      {/* Masterplan Overview Modal */}
      <EstatePlanModal
        isOpen={isPlanOpen}
        plots={effectivePlots}
        onClose={handleClosePlan}
        onSwitchToTopView={handleSwitchToTopView}
      />

      {/* Bottom Centered Availability Filter Tabs (hides when a plot is focused) */}
      <div
        aria-hidden={!uiRevealed || Boolean(selectedPlot)}
        className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+2.75rem)] left-3 right-3 z-20 flex justify-center sm:bottom-[calc(env(safe-area-inset-bottom)+1rem)] sm:left-4 sm:right-4"
      >
        <div
          className={`ease-[cubic-bezier(0.22,1,0.36,1)] ${
            !uiEntranceComplete
              ? 'transition-all duration-[600ms] delay-[560ms]'
              : 'transition-all duration-300 delay-0'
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
          decoding="async"
          className="h-7 w-auto object-contain drop-shadow-[0_1px_5px_rgba(0,0,0,0.45)] sm:h-10"
        />
      </div>

      {/* Slide-out Detail Panel */}
      {showPlotDetails && selectedPlot && (
        <PlotDetailDrawer
          key={selectedPlot.meshName}
          plot={selectedPlot}
          plots={drawerPlots}
          onSelectPlot={handleSelectPlot}
          onBackToOverview={handleBackToOverview}
        />
      )}
    </main>
  );
}
