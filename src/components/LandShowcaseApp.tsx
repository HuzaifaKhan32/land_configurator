'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { HoverTooltip } from '@/components/HoverTooltip';
import { PlotDetailDrawer } from '@/components/PlotDetailDrawer';
import { StatusFilterBar } from '@/components/StatusFilterBar';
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
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#ede6d8] text-sm font-medium text-[#5c5144]">
        Initializing 3D Viewport...
      </div>
    ),
  }
);

export function LandShowcaseApp() {
  const [plots, setPlots] = useState<DiscoveredPlot[]>([]);

  const [selectedPlotName, setSelectedPlotName] = useState<string | null>(null);
  const [hoveredPlotName, setHoveredPlotName] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [isDragging, setIsDragging] = useState(false);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);

  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({
    type: 'overview',
    nonce: 0,
  });

  const handleSceneDiscovered = useCallback(
    (data: {
      plots: DiscoveredPlot[];
      sceneBounds: SceneBoundsInfo;
    }) => {
      setPlots(data.plots);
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
      onPointerMove={(e) => setPointer({ x: e.clientX, y: e.clientY })}
      onPointerLeave={() => {
        setPointer(null);
        setHoveredPlotName(null);
      }}
      className="relative h-screen w-screen overflow-hidden bg-[#ede6d8] select-none"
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
        onDragStateChange={setIsDragging}
      />

      {/* Top HUD Bar */}
      <header className="pointer-events-none fixed left-3 right-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2.5 sm:left-5 sm:right-5 sm:top-4">
        <button
          type="button"
          onClick={handleBackToOverview}
          aria-label="Al Jannat Farmhouse Discovery - Reset View"
          className="pointer-events-auto transition-transform hover:scale-[1.02] active:scale-[0.99]"
        >
          <img
            src="/images/logos/al-jannat-logo.webp"
            alt="Al Jannat Farmhouse Discovery"
            className="h-14 w-auto object-contain drop-shadow-[0_2px_8px_rgba(38,32,25,0.28)] sm:h-20"
          />
        </button>

        {/* Cream Pill Reset Button */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleBackToOverview}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#c5b69d]/90 bg-[#f4ecdd]/95 px-4 py-2 text-xs font-semibold text-[#262019] shadow-glass backdrop-blur-2xl transition-all hover:-translate-y-0.5 hover:bg-[#ebe0cb] active:translate-y-0"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#245539]" />
            <span>Reset View</span>
          </button>
        </div>
      </header>

      {/* Bottom Filter Bar & Controls Hint (hidden when a plot is focused) */}
      {!selectedPlot && (
        <div className="pointer-events-none fixed bottom-4 left-4 right-4 z-20 flex flex-col items-center gap-2">
          <StatusFilterBar
            plots={plots}
            activeFilter={statusFilter}
            onFilterChange={setStatusFilter}
          />

          <p className="hidden rounded-full border border-[#c5b69d]/90 bg-[#f4ecdd]/95 px-3.5 py-1 text-[11px] font-medium text-[#5c5144] shadow-sm backdrop-blur-xl sm:block">
            Drag to pan · Scroll to zoom · Click any plot for 90° top view ·{' '}
            <kbd className="rounded border border-[#c9bda8] bg-[#ede6d8] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#3c3328]">
              Esc
            </kbd>{' '}
            to reset
          </p>
        </div>
      )}

      {/* HyperHex Company Watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-3 right-3 z-10 select-none opacity-80 sm:bottom-4 sm:right-5"
      >
        <img
          src="/images/logos/hyperhex-logo.webp"
          alt="HyperHex"
          className="h-8 w-auto object-contain drop-shadow-[0_1px_5px_rgba(0,0,0,0.45)] sm:h-11"
        />
      </div>

      {/* Floating Cursor Tooltip */}
      <HoverTooltip
        plot={hoveredPlot}
        pointer={pointer}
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
