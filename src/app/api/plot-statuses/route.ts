import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticatedRequest, isSameOriginRequest } from '@/lib/adminAuth';
import { readStoredStatuses, sanitizeStatusMap, writeStoredStatuses } from '@/lib/statusStore';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const snapshot = await readStoredStatuses();
  const isFresh = req.nextUrl.searchParams.get('fresh') === '1';
  const isAdmin = isAuthenticatedRequest(req);

  const payload = isAdmin
    ? snapshot
    : { statuses: snapshot.statuses, updatedAt: snapshot.updatedAt };

  return NextResponse.json(payload, {
    headers: {
      'Cache-Control': isFresh || isAdmin
        ? 'no-store'
        : 'public, s-maxage=5, stale-while-revalidate=15',
    },
  });
}

export async function PUT(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  if (!isAuthenticatedRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  const contentLength = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > 16384) {
    return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
  }

  let body: { statuses?: unknown };
  try {
    body = (await req.json()) as { statuses?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const sanitized = sanitizeStatusMap(body.statuses);
  if (Object.keys(sanitized).length === 0) {
    return NextResponse.json({ error: 'No valid plot statuses provided.' }, { status: 400 });
  }

  const current = await readStoredStatuses();
  const merged = { ...current.statuses, ...sanitized };
  const result = await writeStoredStatuses(merged);

  if (!result.ok || !result.snapshot) {
    return NextResponse.json(
      { error: result.error || 'Failed to save plot statuses.' },
      { status: result.error?.includes('not configured') ? 503 : 500 }
    );
  }

  return NextResponse.json(result.snapshot, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
