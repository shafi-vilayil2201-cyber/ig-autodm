import { after } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { fail, guard, json } from '@/lib/auth';
import { newId } from '@/lib/crypto';
import { getDb, schema } from '@/lib/db';
import { runScheduler } from '@/lib/scheduler';
import { getConnection } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  after(() => runScheduler().catch(() => 0)); // opening the page nudges anything that is due
  const db = await getDb();
  return json(await db.select().from(schema.scheduledPosts).orderBy(desc(schema.scheduledPosts.publishAt)).limit(200));
}

// Schedule a post or reel. "now: true" publishes right away (reels finish on a later run).
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { kind?: string; mediaUrl?: string; caption?: string; publishAt?: string; now?: boolean };
  const kind = b.kind === 'reel' ? 'reel' : b.kind === 'image' ? 'image' : null;
  if (!kind) return fail('Choose an image post or a reel');
  const url = b.mediaUrl?.trim() ?? '';
  if (!/^https:\/\/\S+$/i.test(url) || url.length > 2000) return fail('The media URL must be a public https:// link to the image or video file');
  const caption = (b.caption ?? '').slice(0, 2200);
  const at = b.now ? new Date() : new Date(b.publishAt ?? '');
  if (Number.isNaN(at.getTime())) return fail('Pick a date and time');
  if (!b.now && at.getTime() < Date.now() - 60_000) return fail('That time is in the past');
  if (!(await getConnection())) return fail('Connect your Instagram account first');

  const db = await getDb();
  const id = newId();
  await db.insert(schema.scheduledPosts).values({ id, kind, mediaUrl: url, caption, publishAt: at, status: 'scheduled' });
  if (b.now) await runScheduler();
  const row = (await db.select().from(schema.scheduledPosts).where(eq(schema.scheduledPosts.id, id)))[0];
  return json(row);
}
