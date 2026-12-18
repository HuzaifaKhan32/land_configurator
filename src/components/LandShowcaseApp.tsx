'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { HoverTooltip } from '@/components/HoverTooltip';
import { PlotDetailDrawer } from '@/components/PlotDetailDrawer';
import { PlotSearchBox } from '@/components/PlotSearchBox';
import { StatusFilterBar } from '@/components/StatusFilterBar';
import { findPlotByShareParam, getPlotShareSlug } from '@/data/plots';
import type {
  CameraCommand,
  DiscoveredPlot,
  SceneBoundsInfo,
  StatusFilter,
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

  const [selectedPlotName, setSelectedPlotName] = useState<string | null>(null);
  const [hoveredPlotName, setHoveredPlotName] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [isDragging, setIsDragging] = useState(false);
  const [isSceneReady, setIsSceneReady] = useState(false);
  const [displayProgress, setDisplayProgress] = useState(15);
  const [loaderFading, setLoaderFading] = useState(false);
  const [loaderDismissed, setLoaderDismissed] = useState(false);

  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    type: 'overview',
    nonce: 0,
  });

  // Smooth monotonic trickle so the unified loader never stalls or bounces backward
  useEffect(() => {
    if (isSceneReady) return;
    const id = window.setInterval(() => {
      setDisplayProgress((prev) => {
        if (prev >= 88) return prev;
        return Math.min(88, +(prev + Math.max(0.5, (88 - prev) * 0.08)).toFixed(1));
      });
    }, 120);
    return () => window.clearInterval(id);
  }, [isSceneReady]);

  // Fade out and unmount the unified loader once the first 3D frame is ready
  useEffect(() => {
    if (!isSceneReady) return;
    setDisplayProgress(100);
    const fadeTimer = window.setTimeout(() => setLoaderFading(true), 220);
    const dismissTimer = window.setTimeout(() => setLoaderDismissed(true), 750);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(dismissTimer);
    };
  }, [isSceneReady]);

  const handleLoadProgress = useCallback((progress: number) => {
    if (isSceneReady) return;
    const clamped = Math.min(94, Math.max(15, Math.round(progress)));
    setDisplayProgress((prev) => (clamped > prev ? clamped : prev));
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

  const handleSelectLocation = useCallback((point: [number, number, number]) => {
    setSelectedPlotName(null);
    setCameraCommand((prev) => ({
      type: 'location',
      targetPoint: point,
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

  const selectedPlot = useMemo(
    () => plots.find((p) => p.meshName === selectedPlotName) ?? null,
    [plots, selectedPlotName]
  );

  useEffect(() => {
    if (plots.length === 0) return;
    syncPlotUrl(selectedPlot);
  }, [plots.length, selectedPlot, syncPlotUrl]);

  const hoveredPlot = useMemo(
    () => plots.find((p) => p.meshName === hoveredPlotName) ?? null,
    [plots, hoveredPlotName]
  );

  const drawerPlots = useMemo(() => {
    if (statusFilter === 'all') return plots;
    const filtered = plots.filter((p) => p.status === statusFilter);
    if (selectedPlot && !filtered.some((p) => p.meshName === selectedPlot.meshName)) {
      return plots;
    }
    return filtered;
  }, [plots, statusFilter, selectedPlot]);

  return (
    <main
      onPointerLeave={() => {
        setHoveredPlotName(null);
      }}
      className="relative h-[100dvh] w-screen overflow-hidden bg-[#ede6d8] select-none"
    >
      {/* Full-Viewport Interactive 3D Scene */}
      <LandCanvas
        selectedPlotName={selectedPlotName}
        hoveredPlotName={hoveredPlotName}
        statusFilter={statusFilter}
        cameraCommand={cameraCommand}
        onSceneDiscovered={handleSceneDiscovered}
        onHoverPlot={setHoveredPlotName}
        onSelectPlot={handleSelectPlot}
        onSelectLocation={handleSelectLocation}
        onDragStateChange={setIsDragging}
        onLoadProgress={handleLoadProgress}
        onSceneReady={handleSceneReady}
      />

      {/* Single Unified Startup Loader */}
      {!loaderDismissed && (
        <div
          aria-live="polite"
          aria-busy={!isSceneReady}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#ede6d8] transition-opacity duration-500 ease-out ${
            loaderFading ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
        >
          <div className="flex flex-col items-center rounded-3xl border border-[#c9bda8]/85 bg-[#f6f1e7]/95 px-8 py-6 shadow-glass">
            <img
              src="/images/logos/al-jannat-logo.webp"
              alt="Al Jannat Farmhouse Discovery"
              className="mb-3 h-14 w-auto object-contain sm:h-16"
            />
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#245539]" />
              <p className="text-sm font-semibold text-[#262019]">
                Loading Al Jannat Farmhouse Discovery
              </p>
            </div>
            <div className="mt-3 h-1.5 w-52 overflow-hidden rounded-full bg-[#dfd5c3]">
              <div
                className="h-full rounded-full bg-[#245539] transition-[width] duration-200 ease-out"
                style={{ width: `${Math.round(displayProgress)}%` }}
              />
            </div>
            <span className="mt-1.5 font-mono text-[11px] font-medium text-[#6d6152] tabular-nums">
              {Math.round(displayProgress)}%
            </span>
          </div>
        </div>
      )}

      {/* Top HUD Bar */}
      <header
        className={`pointer-events-none fixed left-3 right-3 top-3 flex items-center justify-between gap-2 sm:left-5 sm:right-5 sm:top-4 ${
          selectedPlot ? 'z-20' : 'z-30'
        }`}
      >
        <button
          type="button"
          onClick={handleBackToOverview}
          aria-label="Al Jannat Farmhouse Discovery - Reset View"
          className="pointer-events-auto shrink-0 transition-transform duration-200 hover:scale-[1.02] active:scale-[0.99]"
        >
          <img
            src="/images/logos/al-jannat-logo.webp"
            alt="Al Jannat Farmhouse Discovery"
            className="h-12 w-auto object-contain drop-shadow-[0_2px_8px_rgba(38,32,25,0.28)] sm:h-20"
          />
        </button>

        {/* Search Box (hidden smoothly when inspecting a plot) & Reset View Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div
            aria-hidden={Boolean(selectedPlot)}
            className={`transition-all duration-200 ease-out ${
              selectedPlot
                ? 'pointer-events-none w-0 scale-95 overflow-hidden opacity-0'
                : 'scale-100 opacity-100'
            }`}
          >
            <PlotSearchBox
              plots={plots}
              selectedPlotName={selectedPlotName}
              onSelectPlot={handleSelectPlot}
            />
          </div>
          <button
            type="button"
            onClick={handleBackToOverview}
            aria-label="Reset View"
            title="Reset View"
            className="group inline-flex items-center gap-1.5 rounded-full border border-[#c5b69d]/90 bg-[#f4ecdd]/95 p-2 text-xs font-semibold text-[#262019] shadow-glass backdrop-blur-2xl transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#ebe0cb] active:translate-y-0 sm:px-4 sm:py-2"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#245539] transition-transform duration-300 group-hover:-rotate-45" />
            <span className="hidden sm:inline">Reset View</span>
          </button>
        </div>
      </header>

      {/* Bottom Filter Bar & Controls Hint (smooth slide+fade when a plot is focused) */}
      <div
        aria-hidden={Boolean(selectedPlot)}
        className={`pointer-events-none fixed bottom-12 left-3 right-3 z-20 flex flex-col items-center gap-2 transition-all duration-300 ease-out sm:bottom-4 sm:left-4 sm:right-4 ${
          selectedPlot ? 'translate-y-4 opacity-0' : 'translate-y-0 opacity-100'
        }`}
      >
        <StatusFilterBar
          plots={plots}
          activeFilter={statusFilter}
          onFilterChange={setStatusFilter}
          disabled={Boolean(selectedPlot)}
        />

        <p className="hidden rounded-full border border-[#c5b69d]/90 bg-[#f4ecdd]/95 px-3.5 py-1 text-[11px] font-medium text-[#5c5144] shadow-sm backdrop-blur-xl sm:block">
          Drag to pan · Scroll to zoom · Click any plot for 90° top view ·{' '}
          <kbd className="rounded border border-[#c9bda8] bg-[#ede6d8] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#3c3328]">
            Esc
          </kbd>{' '}
          to reset
        </p>
      </div>

      {/* HyperHex Company Watermark */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed bottom-2.5 right-3 z-20 select-none transition-opacity duration-200 sm:bottom-4 sm:right-5 ${
          selectedPlot ? 'opacity-0 md:opacity-80' : 'opacity-85'
        }`}
      >
        <img
          src="/images/logos/hyperhex-logo.webp"
          alt="HyperHex"
          className="h-7 w-auto object-contain drop-shadow-[0_1px_5px_rgba(0,0,0,0.45)] sm:h-10"
        />
      </div>

      {/* Floating Cursor Tooltip */}
      <HoverTooltip
        plot={hoveredPlot}
        visible={Boolean(hoveredPlot && !isDragging && !selectedPlot)}
      />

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
