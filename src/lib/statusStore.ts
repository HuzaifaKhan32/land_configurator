import fs from 'node:fs/promises';
import path from 'node:path';
import { VALID_ADMIN_PLOT_KEYS } from '@/data/plots';
import type { PlotStatus } from '@/types/plot';

const VALID_STATUSES = new Set<PlotStatus>(['available', 'reserved']);
const REDIS_KEY = 'al_jannat_plot_statuses';
const LOCAL_STORE_PATH = path.resolve(process.cwd(), 'data', 'plot-statuses.json');

export type StorageKind = 'redis' | 'local' | 'unconfigured';

export interface StoredStatusSnapshot {
  statuses: Record<string, PlotStatus>;
  updatedAt: string | null;
  storage: StorageKind;
}

function getRedisConfig(): { url: string; token: string } | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ''
  ).trim();

  if (!url || !token || !url.startsWith('https://')) {
    return null;
  }
  return { url, token };
}

export function getStorageKind(): StorageKind {
  if (getRedisConfig()) return 'redis';
  if (process.env.VERCEL !== '1') return 'local';
  return 'unconfigured';
}

export function sanitizeStatusMap(raw: unknown): Record<string, PlotStatus> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const out: Record<string, PlotStatus> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_ADMIN_PLOT_KEYS.has(key)) continue;
    if (typeof val !== 'string') continue;
    const rawLower = val.trim().toLowerCase();
    const normalized = (rawLower === 'sold' ? 'reserved' : rawLower) as PlotStatus;
    if (!VALID_STATUSES.has(normalized)) continue;
    out[key] = normalized;
  }
  return out;
}

export async function readStoredStatuses(): Promise<StoredStatusSnapshot> {
  const redis = getRedisConfig();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/get/${encodeURIComponent(REDIS_KEY)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${redis.token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { result?: string | null };
        if (typeof data.result === 'string' && data.result.length > 0) {
          const parsed = JSON.parse(data.result) as {
            statuses?: unknown;
            updatedAt?: unknown;
          };
          return {
            statuses: sanitizeStatusMap(parsed.statuses ?? parsed),
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
            storage: 'redis',
          };
        }
      }
    } catch {
      // Fall through safely with empty snapshot
    }
    return { statuses: {}, updatedAt: null, storage: 'redis' };
  }

  if (process.env.VERCEL !== '1') {
    try {
      const raw = await fs.readFile(LOCAL_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as { statuses?: unknown; updatedAt?: unknown };
      return {
        statuses: sanitizeStatusMap(parsed.statuses ?? parsed),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
        storage: 'local',
      };
    } catch {
      return { statuses: {}, updatedAt: null, storage: 'local' };
    }
  }

  return { statuses: {}, updatedAt: null, storage: 'unconfigured' };
}

export async function writeStoredStatuses(
  incoming: Record<string, PlotStatus>
): Promise<{ ok: boolean; snapshot?: StoredStatusSnapshot; error?: string }> {
  const statuses = sanitizeStatusMap(incoming);
  if (Object.keys(statuses).length === 0) {
    return { ok: false, error: 'No valid plot statuses provided.' };
  }

  const updatedAt = new Date().toISOString();
  const payload = JSON.stringify({ statuses, updatedAt });

  const redis = getRedisConfig();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/set/${encodeURIComponent(REDIS_KEY)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'text/plain',
        },
        body: payload,
        cache: 'no-store',
      });
      if (!res.ok) {
        return { ok: false, error: 'Failed to save statuses to Redis.' };
      }
      return { ok: true, snapshot: { statuses, updatedAt, storage: 'redis' } };
    } catch {
      return { ok: false, error: 'Unable to reach Redis storage.' };
    }
  }

  if (process.env.VERCEL !== '1') {
    try {
      await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
      await fs.writeFile(LOCAL_STORE_PATH, payload, 'utf8');
      return { ok: true, snapshot: { statuses, updatedAt, storage: 'local' } };
    } catch {
      return { ok: false, error: 'Failed to write local status file.' };
    }
  }

  return {
    ok: false,
    error:
      'Persistent storage is not configured on Vercel yet. Connect Upstash Redis (UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN).',
  };
}
