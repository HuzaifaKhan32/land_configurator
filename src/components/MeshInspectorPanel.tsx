'use client';

import { useMemo, useState } from 'react';
import { Check, Copy, Eye, Layers, Search, Terminal, X } from 'lucide-react';
import { generatePlotsTsSnippet } from '@/lib/plotDiscovery';
import type { MeshInspectionRecord } from '@/types/plot';

interface MeshInspectorPanelProps {
  open: boolean;
  records: MeshInspectionRecord[];
  onClose: () => void;
  onFocusPlot: (meshName: string) => void;
  onTogglePlotOverride: (meshName: string, nextIsPlot: boolean) => void;
}

export function MeshInspectorPanel({
  open,
  records,
  onClose,
  onFocusPlot,
  onTogglePlotOverride,
}: MeshInspectorPanelProps) {
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.parentName && r.parentName.toLowerCase().includes(q))
    );
  }, [records, query]);

  if (process.env.NODE_ENV !== 'development' || !open) return null;

  const plotCount = records.filter((r) => r.isPlot).length;
  const fallbackCount = records.filter((r) => r.isPlot && !r.hasExplicitMetadata).length;

  const handleLogConsole = () => {
    console.group('[3D Land Showcase] Detected .glb Scene Meshes');
    console.table(
      records.map((r) => ({
        meshName: r.name,
        interactivePlot: r.isPlot,
        inPlotsTs: r.hasExplicitMetadata,
        triangles: r.triangles,
        sizeMeters: r.boundsSize.join(' × '),
      }))
    );
    console.groupEnd();
  };

  const handleCopySnippet = async () => {
    const snippet = generatePlotsTsSnippet(records);
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      console.info(snippet);
    }
  };

  return (
    <div className="pointer-events-auto fixed bottom-4 left-4 top-20 z-30 flex w-[calc(100vw-2rem)] max-w-[380px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-950/90 shadow-glass backdrop-blur-2xl">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Layers className="h-4 w-4 text-sky-400" />
            GLB Scene Mesh Inspector
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {records.length} meshes · {plotCount} bound plots ({fallbackCount} auto-fallback)
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Search */}
      <div className="border-b border-white/10 px-4 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter mesh names..."
            className="w-full rounded-xl border border-white/10 bg-white/5 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
          />
        </div>
      </div>

      {/* Mesh List */}
      <div className="custom-scrollbar flex-1 space-y-1.5 overflow-y-auto p-3">
        {filtered.map((rec) => (
          <div
            key={rec.uuid}
            className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <code className="truncate font-mono font-semibold text-slate-100">{rec.name}</code>
              <div className="flex shrink-0 items-center gap-1">
                {rec.isPlot ? (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      rec.hasExplicitMetadata
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-violet-500/20 text-violet-300'
                    }`}
                  >
                    {rec.hasExplicitMetadata ? 'Metadata' : 'Auto-Plot'}
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-700/60 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                    Environment
                  </span>
                )}
              </div>
            </div>

            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span className="tabular-nums">
                {rec.triangles.toLocaleString()} tris · {rec.boundsSize[0]}×{rec.boundsSize[2]}m
              </span>

              <div className="flex items-center gap-1.5">
                {rec.isPlot && (
                  <button
                    type="button"
                    onClick={() => onFocusPlot(rec.name)}
                    className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/25"
                  >
                    <Eye className="h-3 w-3" />
                    Focus
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onTogglePlotOverride(rec.name, !rec.isPlot)}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  {rec.isPlot ? 'Unbind' : 'Bind Plot'}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Footer Utilities */}
      <div className="flex items-center gap-2 border-t border-white/10 bg-slate-950/90 p-3">
        <button
          type="button"
          onClick={handleLogConsole}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
        >
          <Terminal className="h-3.5 w-3.5 text-amber-300" />
          Log Console
        </button>
        <button
          type="button"
          onClick={handleCopySnippet}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500/20 px-3 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/30"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied!' : 'Copy plots.ts'}
        </button>
      </div>
    </div>
  );
}
