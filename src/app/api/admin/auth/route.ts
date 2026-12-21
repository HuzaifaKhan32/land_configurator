import { NextRequest, NextResponse } from 'next/server';
import {
  buildAdminCookieOptions,
  checkLoginRateLimit,
  clearFailedLogins,
  createAdminSessionToken,
  getClientIp,
  isAdminPasswordConfigured,
  isAuthenticatedRequest,
  isSameOriginRequest,
  recordFailedLogin,
  verifyAdminPassword,
} from '@/lib/adminAuth';
import { getStorageKind } from '@/lib/statusStore';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authenticated = isAuthenticatedRequest(req);
  return NextResponse.json(
    {
      authenticated,
      ...(authenticated ? { storage: getStorageKind() } : {}),
      passwordConfigured:
        authenticated || process.env.NODE_ENV !== 'production'
          ? isAdminPasswordConfigured()
          : true,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  if (!isAdminPasswordConfigured()) {
    return NextResponse.json(
      { error: 'ADMIN_PASSWORD is not configured in server environment variables.' },
      { status: 503 }
    );
  }

  const ip = getClientIp(req);
  const limit = checkLoginRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${limit.retryAfterSec ?? 60}s.` },
      { status: 429 }
    );
  }

  let body: { password?: unknown };
  try {
    body = (await req.json()) as { password?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length === 0 || password.length > 128) {
    return NextResponse.json(
      { error: 'Please enter a valid password.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (!verifyAdminPassword(password)) {
    recordFailedLogin(ip);
    return NextResponse.json(
      { error: 'Incorrect password.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  clearFailedLogins(ip);
  const token = createAdminSessionToken();
  if (!token) {
    return NextResponse.json(
      { error: 'Unable to create session.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const res = NextResponse.json(
    {
      authenticated: true,
      storage: getStorageKind(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  res.cookies.set({
    ...buildAdminCookieOptions(12 * 60 * 60),
    value: token,
  });
  return res;
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const res = NextResponse.json(
    { authenticated: false },
    { headers: { 'Cache-Control': 'no-store' } }
  );
  res.cookies.set({
    ...buildAdminCookieOptions(0),
    value: '',
  });
  return res;
}
