'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { ADMIN_PLOT_CATALOG } from '@/data/plots';
import type { PlotStatus, StatusFilter } from '@/types/plot';

type StorageKind = 'redis' | 'local' | 'unconfigured';

const STATUS_BUTTONS: Array<{
  value: PlotStatus;
  label: string;
  activeClass: string;
  dotClass: string;
}> = [
  {
    value: 'available',
    label: 'Available',
    activeClass: 'border-[#245539] bg-[#245539] text-[#fbf8f2] shadow-sm',
    dotClass: 'bg-emerald-600',
  },
  {
    value: 'reserved',
    label: 'Reserved',
    activeClass: 'border-amber-700 bg-amber-700 text-[#fbf8f2] shadow-sm',
    dotClass: 'bg-amber-600',
  },
  {
    value: 'sold',
    label: 'Sold',
    activeClass: 'border-[#5c5144] bg-[#5c5144] text-[#fbf8f2] shadow-sm',
    dotClass: 'bg-[#8d806e]',
  },
];

function buildDefaultStatusMap(): Record<string, PlotStatus> {
  const map: Record<string, PlotStatus> = {};
  for (const plot of ADMIN_PLOT_CATALOG) {
    map[plot.key] = plot.defaultStatus;
  }
  return map;
}

export default function AdminStatusPage() {
  const [authLoading, setAuthLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [storage, setStorage] = useState<StorageKind>('local');
  const [passwordConfigured, setPasswordConfigured] = useState(true);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [savedStatuses, setSavedStatuses] = useState<Record<string, PlotStatus>>(
    buildDefaultStatusMap
  );
  const [draftStatuses, setDraftStatuses] = useState<Record<string, PlotStatus>>(
    buildDefaultStatusMap
  );
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loadingStatuses, setLoadingStatuses] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');

  const fetchStatuses = useCallback(async () => {
    setLoadingStatuses(true);
    try {
      const res = await fetch('/api/plot-statuses?fresh=1', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        statuses?: Record<string, PlotStatus>;
        updatedAt?: string | null;
        storage?: StorageKind;
      };
      const merged = { ...buildDefaultStatusMap(), ...(data.statuses ?? {}) };
      setSavedStatuses(merged);
      setDraftStatuses(merged);
      setUpdatedAt(data.updatedAt ?? null);
      if (data.storage) setStorage(data.storage);
    } finally {
      setLoadingStatuses(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const res = await fetch('/api/admin/auth', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as {
            authenticated: boolean;
            storage: StorageKind;
            passwordConfigured: boolean;
          };
          if (!active) return;
          setAuthenticated(Boolean(data.authenticated));
          if (data.storage) setStorage(data.storage);
          setPasswordConfigured(data.passwordConfigured);
          if (data.authenticated) {
            await fetchStatuses();
          }
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [fetchStatuses]);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setSigningIn(true);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { authenticated?: boolean; storage?: StorageKind; error?: string };
      if (!res.ok) {
        setAuthError(data.error || 'Sign in failed.');
        return;
      }
      setPassword('');
      setAuthenticated(true);
      if (data.storage) setStorage(data.storage);
      await fetchStatuses();
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await fetch('/api/admin/auth', { method: 'DELETE' });
    setAuthenticated(false);
    setFeedback(null);
  };

  const changedKeys = useMemo(() => {
    const dirty: string[] = [];
    for (const plot of ADMIN_PLOT_CATALOG) {
      if (draftStatuses[plot.key] !== savedStatuses[plot.key]) {
        dirty.push(plot.key);
      }
    }
    return dirty;
  }, [draftStatuses, savedStatuses]);

  const counts = useMemo(() => {
    const result = { all: ADMIN_PLOT_CATALOG.length, available: 0, reserved: 0, sold: 0 };
    for (const plot of ADMIN_PLOT_CATALOG) {
      const st = draftStatuses[plot.key] ?? plot.defaultStatus;
      result[st] += 1;
    }
    return result;
  }, [draftStatuses]);

  const filteredPlots = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ADMIN_PLOT_CATALOG.filter((plot) => {
      const st = draftStatuses[plot.key] ?? plot.defaultStatus;
      if (filter !== 'all' && st !== filter) return false;
      if (!q) return true;
      return (
        plot.label.toLowerCase().includes(q) ||
        plot.key.toLowerCase().includes(q) ||
        plot.facing.toLowerCase().includes(q) ||
        st.includes(q)
      );
    });
  }, [query, filter, draftStatuses]);

  const handleSave = async () => {
    if (changedKeys.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const patch: Record<string, PlotStatus> = {};
      for (const k of changedKeys) {
        patch[k] = draftStatuses[k];
      }
      const res = await fetch('/api/plot-statuses', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statuses: patch }),
      });
      const data = (await res.json()) as {
        statuses?: Record<string, PlotStatus>;
        updatedAt?: string | null;
        storage?: StorageKind;
        error?: string;
      };
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Could not save changes.' });
        return;
      }
      const merged = { ...buildDefaultStatusMap(), ...(data.statuses ?? draftStatuses) };
      setSavedStatuses(merged);
      setDraftStatuses(merged);
      setUpdatedAt(data.updatedAt ?? new Date().toISOString());
      if (data.storage) setStorage(data.storage);
      setFeedback({
        type: 'ok',
        text: `Updated ${changedKeys.length} plot${changedKeys.length === 1 ? '' : 's'} live.`,
      });
    } catch {
      setFeedback({ type: 'error', text: 'Network error while saving changes.' });
    } finally {
      setSaving(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-[#ede6d8] text-[#262019]">
        <div className="flex items-center gap-2 rounded-2xl border border-[#c9bda8] bg-[#f6f1e7] px-5 py-4 shadow-glass">
          <Loader2 className="h-4 w-4 animate-spin text-[#245539]" />
          <span className="text-sm font-semibold">Loading Admin Panel…</span>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center overflow-y-auto bg-[#ede6d8] p-4 text-[#262019]">
        <div className="w-full max-w-md rounded-3xl border border-[#c9bda8] bg-[#f6f1e7] p-6 shadow-glass sm:p-8">
          <div className="flex flex-col items-center text-center">
            <img
              src="/images/logos/al-jannat-logo.webp"
              alt="Al Jannat Farmhouse Discovery"
              className="mb-4 h-16 w-auto object-contain"
            />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#c5b69d] bg-[#efe7d8] px-3 py-1 text-[11px] font-semibold text-[#5c5144]">
              <Lock className="h-3 w-3 text-[#245539]" />
              Plot Status Admin
            </span>
            <h1 className="mt-3 text-xl font-bold tracking-tight text-[#262019]">
              Sign in to manage statuses
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[#6d6152]">
              Update plot availability (Available, Reserved, or Sold). Prices, areas, and map
              geometry cannot be altered here.
            </p>
          </div>

          {!passwordConfigured && (
            <div className="mt-5 flex items-start gap-2 rounded-2xl border border-amber-700/30 bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                Set <code className="font-mono font-semibold">ADMIN_PASSWORD</code> in your Vercel
                Environment Variables to enable sign-in.
              </div>
            </div>
          )}

          <form onSubmit={handleSignIn} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-[#4e4438]"
              >
                Admin Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Enter admin password"
                  className="w-full rounded-2xl border border-[#c9bda8] bg-[#fbf8f2] px-4 py-2.5 pr-11 text-sm text-[#262019] placeholder:text-[#8d806e] focus:border-[#245539] focus:outline-none focus:ring-2 focus:ring-[#245539]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#6d6152] transition hover:text-[#262019]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {authError && (
              <p className="rounded-xl border border-rose-500/25 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={signingIn || !passwordConfigured}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#245539] px-5 py-2.5 text-sm font-semibold text-[#fbf8f2] shadow-md transition hover:bg-[#2c6745] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {signingIn && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign In
            </button>
          </form>

          <div className="mt-5 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5c5144] transition hover:text-[#262019]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to 3D Showcase
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const storageBadge =
    storage === 'redis'
      ? { label: 'Live Cloud Sync', cls: 'border-emerald-800/20 bg-emerald-900/10 text-[#1d4b31]' }
      : storage === 'local'
        ? { label: 'Local Dev File', cls: 'border-amber-700/25 bg-amber-900/10 text-amber-900' }
        : {
            label: 'Read-Only: Connect Upstash Redis',
            cls: 'border-rose-500/30 bg-rose-50 text-rose-800',
          };

  return (
    <div className="h-[100dvh] w-full overflow-y-auto bg-[#ede6d8] text-[#262019]">
      <div className="mx-auto max-w-5xl px-4 pb-28 pt-5 sm:px-6 sm:pt-7">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#c9bda8] bg-[#f6f1e7] px-4 py-3.5 shadow-glass sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/images/logos/al-jannat-logo.webp"
              alt="Al Jannat Farmhouse Discovery"
              className="h-11 w-auto object-contain sm:h-12"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight text-[#262019] sm:text-lg">
                Plot Status Manager
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6d6152]">
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 font-semibold ${storageBadge.cls}`}
                >
                  {storageBadge.label}
                </span>
                {updatedAt && (
                  <span className="tabular-nums">
                    Updated {new Date(updatedAt).toLocaleString()}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#c5b69d] bg-[#fbf8f2] px-3.5 py-2 text-xs font-semibold text-[#262019] transition hover:bg-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 text-[#245539]" />
              View 3D Map
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#c5b69d] bg-[#efe7d8] px-3.5 py-2 text-xs font-semibold text-[#4e4438] transition hover:bg-[#e5d9c3] hover:text-[#262019]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        {storage === 'unconfigured' && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-50 p-3.5 text-xs text-rose-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <p>
              To persist status updates on Vercel, connect a free{' '}
              <strong>Upstash Redis</strong> store in Vercel Storage (or add{' '}
              <code className="font-mono font-semibold">UPSTASH_REDIS_REST_URL</code> and{' '}
              <code className="font-mono font-semibold">UPSTASH_REDIS_REST_TOKEN</code> env vars)
              and redeploy.
            </p>
          </div>
        )}

        {feedback && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold ${
              feedback.type === 'ok'
                ? 'border-emerald-800/20 bg-emerald-900/10 text-[#1d4b31]'
                : 'border-rose-500/30 bg-rose-50 text-rose-800'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Controls Bar */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'available', 'reserved', 'sold'] as StatusFilter[]).map((key) => {
              const isActive = filter === key;
              const label =
                key === 'all'
                  ? 'All'
                  : key === 'available'
                    ? 'Available'
                    : key === 'reserved'
                      ? 'Reserved'
                      : 'Sold';
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? 'border-[#262019] bg-[#262019] text-[#fbf8f2]'
                      : 'border-[#c5b69d] bg-[#f6f1e7] text-[#4e4438] hover:bg-white'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      isActive ? 'bg-white/20 text-[#fbf8f2]' : 'bg-[#e5d9c3] text-[#5c5144]'
                    }`}
                  >
                    {counts[key]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6d6152]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search plot # or road..."
              className="w-full rounded-full border border-[#c5b69d] bg-[#f6f1e7] py-2 pl-9 pr-4 text-xs text-[#262019] placeholder:text-[#7c6f5e] focus:border-[#245539] focus:outline-none focus:ring-2 focus:ring-[#245539]/15"
            />
          </div>
        </div>

        {/* Status-Only Plot List */}
        <div className="mt-4 overflow-hidden rounded-3xl border border-[#c9bda8] bg-[#f6f1e7] shadow-glass">
          {loadingStatuses ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs font-medium text-[#6d6152]">
              <Loader2 className="h-4 w-4 animate-spin text-[#245539]" />
              Syncing latest statuses…
            </div>
          ) : filteredPlots.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#6d6152]">
              No plots match your search or filter.
            </div>
          ) : (
            <ul className="divide-y divide-[#dfd5c3]">
              {filteredPlots.map((plot) => {
                const current = draftStatuses[plot.key] ?? plot.defaultStatus;
                const isDirty = current !== savedStatuses[plot.key];
                return (
                  <li
                    key={plot.key}
                    className={`flex flex-col gap-2.5 px-4 py-3 transition sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
                      isDirty ? 'bg-amber-50/70' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#262019]">{plot.label}</span>
                        {isDirty && (
                          <span className="rounded-full bg-amber-700/15 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                            Unsaved
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[#6d6152] tabular-nums">
                        {plot.areaSqYds.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        Sq. Yds · {plot.facing}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {STATUS_BUTTONS.map((btn) => {
                        const active = current === btn.value;
                        return (
                          <button
                            key={btn.value}
                            type="button"
                            onClick={() =>
                              setDraftStatuses((prev) => ({ ...prev, [plot.key]: btn.value }))
                            }
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                              active
                                ? btn.activeClass
                                : 'border-[#d3c7b2] bg-[#fbf8f2] text-[#4e4438] hover:bg-[#efe7d8]'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                active ? 'bg-[#fbf8f2]' : btn.dotClass
                              }`}
                            />
                            {btn.label}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Sticky Save / Discard Bar */}
      <div
        className={`fixed bottom-4 left-4 right-4 z-30 flex justify-center transition-all duration-200 ${
          changedKeys.length > 0
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-6 opacity-0'
        }`}
      >
        <div className="flex w-full max-w-xl items-center justify-between gap-3 rounded-full border border-[#c5b69d] bg-[#262019] px-4 py-2.5 text-[#fbf8f2] shadow-xl sm:px-5">
          <span className="text-xs font-semibold tabular-nums sm:text-sm">
            {changedKeys.length} unsaved change{changedKeys.length === 1 ? '' : 's'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftStatuses(savedStatuses);
                setFeedback(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-[#fbf8f2] transition hover:bg-white/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Discard
            </button>
            <button
              type="button"
              disabled={saving || storage === 'unconfigured'}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
