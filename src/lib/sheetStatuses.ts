import { getPlotShareSlug } from '@/data/plots';
import type { DiscoveredPlot, PlotStatus } from '@/types/plot';

const VALID_STATUSES = new Set<PlotStatus>(['available', 'reserved']);
const MAX_CSV_BYTES = 200_000;
const FETCH_TIMEOUT_MS = 8_000;
const CACHE_BUCKET_MS = 30_000;

/**
 * Accepts only HTTPS Google Sheets URLs on docs.google.com/spreadsheets/*
 * so misconfigured env values can never trigger arbitrary external requests.
 */
export function resolveSafeSheetUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'docs.google.com' &&
      parsed.pathname.startsWith('/spreadsheets/')
    ) {
      return parsed.toString();
    }
  } catch {
    // Invalid URL — ignore silently and fall back to built-in defaults
  }
  return null;
}

export const STATUS_SHEET_URL = resolveSafeSheetUrl(
  typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_STATUS_SHEET_URL : undefined
);

/**
 * Normalizes a plot identifier from either Google Sheets or runtime metadata:
 * - "Plot 24", "plot-24", "24" -> "24"
 * - "Agriculture Land 1", "Agri 1", "agriculture-1" -> "agriculture1"
 */
export function normalizePlotStatusKey(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';

  const plotNumMatch = trimmed.match(/^(?:plot[\s_-]*)?(\d{1,3})$/);
  if (plotNumMatch) {
    return String(Number(plotNumMatch[1]));
  }

  const agriMatch = trimmed.match(/^(?:agri(?:culture)?[\s_-]*(?:land)?[\s_-]*)([12])$/);
  if (agriMatch) {
    return `agriculture${agriMatch[1]}`;
  }

  return trimmed.replace(/[^a-z0-9]/g, '');
}

function unquoteCsvField(field: string): string {
  const trimmed = field.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"').trim();
  }
  return trimmed;
}

/**
 * Splits the first two CSV columns safely, respecting double-quoted values.
 */
function parseFirstTwoCsvColumns(line: string): [string, string] | null {
  const cols: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length && cols.length < 2; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(unquoteCsvField(current));
      current = '';
    } else {
      current += ch;
    }
  }

  if (cols.length < 2) {
    cols.push(unquoteCsvField(current));
  }

  if (cols.length < 2) return null;
  return [cols[0], cols[1]];
}

/**
 * Parses a 2-column (Plot, Status) published Google Sheets CSV into a strict
 * status-only lookup map. Any unknown status, oversized file, or extra column is ignored.
 */
export function parseStatusCsv(csvText: string): Record<string, PlotStatus> {
  if (!csvText || csvText.length > MAX_CSV_BYTES) {
    return {};
  }

  const result: Record<string, PlotStatus> = {};
  const lines = csvText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const cols = parseFirstTwoCsvColumns(line);
    if (!cols) continue;

    const [rawPlot, rawStatus] = cols;
    const keyLower = rawPlot.toLowerCase();
    const rawStatusLower = rawStatus.toLowerCase();

    // Skip header row
    if (
      keyLower === 'plot' ||
      keyLower === 'plot name' ||
      keyLower === 'name' ||
      keyLower === 'id' ||
      rawStatusLower === 'status'
    ) {
      continue;
    }

    const statusLower = (rawStatusLower === 'sold' ? 'reserved' : rawStatusLower) as PlotStatus;
    if (!VALID_STATUSES.has(statusLower)) continue;

    const normalizedKey = normalizePlotStatusKey(rawPlot);
    if (!normalizedKey) continue;

    result[normalizedKey] = statusLower;
  }

  return result;
}

/**
 * Fetches live plot statuses from `/api/plot-statuses` (Vercel /admin backend),
 * falling back to the optional published Google Sheets CSV URL if unavailable.
 * Silently returns null on any error so defaults in src/data/plots.ts always render.
 */
export async function fetchLivePlotStatuses(
  signal?: AbortSignal
): Promise<Record<string, PlotStatus> | null> {
  // 1. Primary: Vercel / local /admin status store API
  try {
    const apiRes = await fetch('/api/plot-statuses', {
      method: 'GET',
      cache: 'no-store',
      signal,
    });
    if (apiRes.ok) {
      const data = (await apiRes.json()) as { statuses?: Record<string, unknown> };
      const out: Record<string, PlotStatus> = {};
      if (data.statuses && typeof data.statuses === 'object') {
        for (const [k, v] of Object.entries(data.statuses)) {
          if (typeof v === 'string') {
            const rawLower = v.trim().toLowerCase();
            const lower = (rawLower === 'sold' ? 'reserved' : rawLower) as PlotStatus;
            if (VALID_STATUSES.has(lower)) {
              out[normalizePlotStatusKey(k)] = lower;
            }
          }
        }
      }
      if (Object.keys(out).length > 0) {
        return out;
      }
    }
  } catch {
    if (signal?.aborted) return null;
  }

  // 2. Optional fallback: published Google Sheets CSV
  if (!STATUS_SHEET_URL) return null;

  const url = new URL(STATUS_SHEET_URL);
  url.searchParams.set('_t', String(Math.floor(Date.now() / CACHE_BUCKET_MS)));

  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), FETCH_TIMEOUT_MS);

  const onExternalAbort = () => timeoutController.abort();
  if (signal) {
    if (signal.aborted) {
      window.clearTimeout(timeoutId);
      return null;
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      cache: 'no-store',
      signal: timeoutController.signal,
    });
    if (!res.ok) return null;

    const text = await res.text();
    const parsed = parseStatusCsv(text);
    return Object.keys(parsed).length > 0 ? parsed : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Applies live status-only overrides onto discovered plots while preserving
 * object/array references whenever no plot status actually changed.
 */
export function applyStatusOverrides(
  plots: DiscoveredPlot[],
  overrides?: Record<string, PlotStatus> | null
): DiscoveredPlot[] {
  if (!overrides || Object.keys(overrides).length === 0 || plots.length === 0) {
    return plots;
  }

  let changed = false;
  const next = plots.map((plot) => {
    const slugKey = normalizePlotStatusKey(getPlotShareSlug(plot));
    const meshKey = normalizePlotStatusKey(plot.meshName);
    const codeKey = normalizePlotStatusKey(plot.code);

    const override =
      overrides[slugKey] ??
      overrides[meshKey] ??
      (codeKey !== 'agricultureland' ? overrides[codeKey] : undefined);

    if (!override || override === plot.status) {
      return plot;
    }

    changed = true;
    return { ...plot, status: override };
  });

  return changed ? next : plots;
}
