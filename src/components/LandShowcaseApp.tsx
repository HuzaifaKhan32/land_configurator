'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Map as MapIcon, RotateCcw } from 'lucide-react';
import { PlotDetailDrawer } from '@/components/PlotDetailDrawer';
import { PlotSearchBox } from '@/components/PlotSearchBox';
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

export function LandShowcaseApp() {
  const [plots, setPlots] = useState<DiscoveredPlot[]>([]);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, PlotStatus>>({});
  const lastStatusFetchRef = useRef(0);

  const [selectedPlotName, setSelectedPlotName] = useState<string | null>(null);
  const [hoveredPlotName, setHoveredPlotName] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('3d');

  const [isSceneReady, setIsSceneReady] = useState(false);
  const [loaderFading, setLoaderFading] = useState(false);
  const [loaderDismissed, setLoaderDismissed] = useState(false);

  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    type: 'overview',
    nonce: 0,
  });

  // Dismiss the logo animation immediately once the first 3D frame is painted
  useEffect(() => {
    if (!isSceneReady) return;
    setLoaderFading(true);
    const dismissTimer = window.setTimeout(() => setLoaderDismissed(true), 320);
    return () => window.clearTimeout(dismissTimer);
  }, [isSceneReady]);

  const handleSceneReady = useCallback(() => {
    setIsSceneReady(true);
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

      {/* Fast Animated Logo Startup Loader */}
      {!loaderDismissed && (
        <div
          aria-live="polite"
          aria-busy={!isSceneReady}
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

      {/* Top HUD Bar */}
      <header
        className={`pointer-events-none fixed left-[calc(env(safe-area-inset-left)+0.75rem)] right-[calc(env(safe-area-inset-right)+0.75rem)] top-[calc(env(safe-area-inset-top)+0.625rem)] flex items-center justify-between gap-2 sm:left-5 sm:right-5 sm:top-[calc(env(safe-area-inset-top)+1rem)] ${selectedPlot ? 'z-20' : 'z-30'
          }`}
      >
        <button
          type="button"
          onClick={handleBackToOverview}
          aria-label="Al Jannat Farmhouse Discovery - Reset View"
          className="pointer-events-auto relative shrink-0 transition-transform duration-200 hover:scale-[1.02] active:scale-[0.99]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-5 -inset-y-2.5 rounded-full bg-[radial-gradient(closest-side,rgba(0,0,0,0.72)_0%,rgba(0,0,0,0.40)_54%,rgba(0,0,0,0)_100%)]"
          />
          <img
            src="/images/logos/al-jannat-logo.webp"
            alt="Al Jannat Farmhouse Discovery"
            className="relative z-10 h-10 w-auto object-contain min-[390px]:h-12 sm:h-16 lg:h-20"
          />
        </button>

        {/* Search Box, 3D/90° Top Switcher & Reset View Controls */}
        <div className="pointer-events-auto flex items-center gap-1 min-[390px]:gap-1.5 sm:gap-2">
          <div
            aria-hidden={Boolean(selectedPlot)}
            className={`transition-all duration-200 ease-out ${selectedPlot
              ? 'pointer-events-none w-0 scale-95 overflow-hidden opacity-0'
              : 'scale-100 opacity-100'
              }`}
          >
            <PlotSearchBox
              plots={effectivePlots}
              selectedPlotName={selectedPlotName}
              onSelectPlot={handleSelectPlot}
            />
          </div>

          <div
            role="group"
            aria-label="Camera View Mode"
            className="inline-flex items-center rounded-full border border-[#d4af64]/45 bg-[#18140f]/95 p-0.5 shadow-xl shadow-black/30 sm:backdrop-blur-2xl"
          >
            <button
              type="button"
              onClick={() => handleSwitchViewMode('3d')}
              aria-pressed={viewMode === '3d'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition-all duration-200 sm:px-3 sm:text-xs ${
                viewMode === '3d'
                  ? 'bg-[#e5be67] text-[#1a140c] shadow-sm'
                  : 'text-[#dfd4be] hover:text-[#fbf7ee]'
              }`}
            >
              <Box className="h-3 w-3 shrink-0" />
              <span className="sm:hidden">3D</span>
              <span className="hidden sm:inline">3D View</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchViewMode('top')}
              aria-pressed={viewMode === 'top'}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition-all duration-200 sm:px-3 sm:text-xs ${
                viewMode === 'top'
                  ? 'bg-[#e5be67] text-[#1a140c] shadow-sm'
                  : 'text-[#dfd4be] hover:text-[#fbf7ee]'
              }`}
            >
              <MapIcon className="h-3 w-3 shrink-0" />
              <span className="sm:hidden">90°</span>
              <span className="hidden sm:inline">90° Top</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleBackToOverview}
            aria-label="Reset View"
            title="Reset View"
            className="group inline-flex items-center gap-1.5 rounded-full border border-[#d4af64]/45 bg-[#18140f]/95 p-2 text-xs font-semibold text-[#fbf7ee] shadow-xl shadow-black/30 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#e5be67]/70 hover:bg-[#231d15] active:translate-y-0 sm:px-4 sm:py-2 sm:backdrop-blur-2xl"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#e5be67] transition-transform duration-300 group-hover:-rotate-45" />
            <span className="hidden sm:inline">Reset View</span>
          </button>
        </div>
      </header>

      {/* Bottom Filter Bar & Controls Hint (smooth slide+fade when a plot is focused) */}
      <div
        aria-hidden={Boolean(selectedPlot)}
        className={`pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+3rem)] left-3 right-3 z-20 flex flex-col items-center gap-2 transition-all duration-300 ease-out sm:bottom-[calc(env(safe-area-inset-bottom)+1rem)] sm:left-4 sm:right-4 ${selectedPlot ? 'translate-y-4 opacity-0' : 'translate-y-0 opacity-100'
          }`}
      >
        <StatusFilterBar
          plots={effectivePlots}
          activeFilter={statusFilter}
          onFilterChange={setStatusFilter}
          disabled={Boolean(selectedPlot)}
        />

        <p className="hidden rounded-full border border-[#d4af64]/45 bg-[#18140f]/95 px-3.5 py-1 text-[11px] font-medium text-[#fbf7ee] shadow-lg backdrop-blur-xl sm:block">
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
        className={`pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+0.625rem)] right-[calc(env(safe-area-inset-right)+0.75rem)] z-20 select-none transition-opacity duration-200 sm:bottom-[calc(env(safe-area-inset-bottom)+1rem)] sm:right-5 ${selectedPlot ? 'opacity-0 md:opacity-80' : 'opacity-85'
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
