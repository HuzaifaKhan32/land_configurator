import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';

export const ADMIN_COOKIE_NAME = 'aj_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 8;
const MAX_TRACKED_IPS = 2000;

const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getConfiguredPassword(): string | null {
  const configured = (process.env.ADMIN_PASSWORD || '').trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== 'production') return 'admin123';
  return null;
}

export function isAdminPasswordConfigured(): boolean {
  return getConfiguredPassword() !== null;
}

function getSigningSecret(): string | null {
  const secret = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (secret) return secret;
  return getConfiguredPassword();
}

function safeCompareStrings(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function verifyAdminPassword(candidate: string): boolean {
  const expected = getConfiguredPassword();
  if (!expected || !candidate) return false;
  return safeCompareStrings(candidate, expected);
}

export function createAdminSessionToken(): string | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${expiresAt}.${nonce}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token?: string | null): boolean {
  const secret = getSigningSecret();
  if (!secret || !token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, providedSig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || !nonce || !providedSig) {
    return false;
  }
  const payload = `${expStr}.${nonce}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return safeCompareStrings(providedSig, expectedSig);
}

export function isAuthenticatedRequest(req: NextRequest): boolean {
  const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}

export function isSameOriginRequest(req: NextRequest): boolean {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return false;
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (!host) return false;

  const origin = req.headers.get('origin');
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  const referer = req.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  return false;
}

export function getClientIp(req: NextRequest): string {
  const vercelForwarded = req.headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) return vercelForwarded.split(',')[0].trim();
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  if (failedAttempts.size >= MAX_TRACKED_IPS) {
    for (const [k, v] of failedAttempts.entries()) {
      if (now > v.resetAt) {
        failedAttempts.delete(k);
      }
    }
    if (failedAttempts.size >= MAX_TRACKED_IPS) {
      const oldestKey = failedAttempts.keys().next().value;
      if (oldestKey !== undefined) {
        failedAttempts.delete(oldestKey);
      }
    }
  }
  const entry = failedAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLogins(ip: string): void {
  failedAttempts.delete(ip);
}

export function buildAdminCookieOptions(maxAgeSec: number) {
  return {
    name: ADMIN_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'strict' as const,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: maxAgeSec,
  };
}
