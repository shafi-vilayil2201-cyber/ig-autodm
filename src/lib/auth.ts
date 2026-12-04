import { cookies, headers } from 'next/headers';
import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from './db';
import { sign, verifySigned } from './crypto';
import { getSetting } from './settings';
import { isProd, isPublicDemo } from './env';
import { demoReady } from './db';

const COOKIE = 'autodm_session';
const SESSION_DAYS = 30;

interface Session {
  sub: 'admin';
  v: number;
  exp: number;
}

async function isLocalHost() {
  const host = (await headers()).get('host') || '';
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}

export async function startSession(version: number) {
  const exp = Date.now() + SESSION_DAYS * 24 * 3600 * 1000;
  (await cookies()).set(COOKIE, sign({ sub: 'admin', v: version, exp } satisfies Session), {
    httpOnly: true,
    secure: isProd() && !(await isLocalHost()),
    sameSite: 'lax',
    path: '/',
    expires: new Date(exp),
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function isLoggedIn(): Promise<boolean> {
  if (isPublicDemo()) return true;
  const s = verifySigned<Session>((await cookies()).get(COOKIE)?.value);
  if (!s || s.sub !== 'admin' || s.exp < Date.now()) return false;
  const admin = await getSetting('admin');
  return !!admin && admin.version === s.v;
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * Guard for dashboard API routes. Returns a response to send back if the request
 * is not allowed, or null if it may continue.
 * Mutating requests must also come from this site (Origin check against CSRF).
 */
// The only changes a public-demo visitor may make: testing a comment and summarizing a post.
const DEMO_ALLOWED = [/^\/api\/preview$/, /^\/api\/posts\/[\w-]+\/summary$/];

export async function guard(req: Request): Promise<NextResponse | null> {
  if (isPublicDemo()) {
    await demoReady();
    const p = new URL(req.url).pathname;
    if (req.method !== 'GET' && req.method !== 'HEAD' && !DEMO_ALLOWED.some((r) => r.test(p))) {
      return fail('This is a read-only demo with sample data. Deploy your own free copy from GitHub to use it for real.', 403);
    }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const bad = checkOrigin(req);
    if (bad) return bad;
  }
  if (!(await isLoggedIn())) return fail('Not logged in', 401);
  return null;
}

export function checkOrigin(req: Request): NextResponse | null {
  const origin = req.headers.get('origin');
  if (!origin) return null; // non-browser clients don't send Origin; cookies are SameSite=Lax
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  try {
    if (new URL(origin).host === host) return null;
  } catch {}
  return fail('Cross-site request blocked', 403);
}

/** Fixed-window rate limit stored in the database (works across serverless instances). */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const db = await getDb();
  const rows = await db.execute<{ count: number }>(sql`
    INSERT INTO rate_limits (key, count, window_start) VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.window_start < now() - make_interval(secs => ${windowSec}) THEN 1 ELSE rate_limits.count + 1 END,
      window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => ${windowSec}) THEN now() ELSE rate_limits.window_start END
    RETURNING count`);
  const list = Array.isArray(rows) ? rows : (rows as unknown as { rows: { count: number }[] }).rows;
  return Number(list[0]?.count ?? 0) <= limit;
}

export function clientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'local').split(',')[0].trim();
}
