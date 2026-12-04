// Publishes scheduled posts and reels.
//
// Instagram publishing is two steps: create a "container" from a public image/video URL, then
// publish it once Instagram has processed it (instant for images, up to a few minutes for reels).
// runScheduler() moves every due post one step forward. It is called by the cron routes, after
// webhooks and dashboard loads, and every minute on self-hosted servers (see instrumentation.ts).
import { and, asc, eq, inArray, isNull, lte, or, lt } from 'drizzle-orm';
import { getDb, schema } from './db';
import * as ig from './instagram';
import { log } from './engine';
import { getConnection } from './settings';

type Row = typeof schema.scheduledPosts.$inferSelect;

const LEASE_MS = 2 * 60 * 1000; // a run "owns" a post for 2 minutes, so parallel runs never publish twice
const GIVE_UP_MS = 23 * 3600 * 1000; // containers expire after 24 hours

async function claimDue(limit = 5): Promise<Row[]> {
  const db = await getDb();
  const now = new Date();
  const free = or(isNull(schema.scheduledPosts.lockedUntil), lt(schema.scheduledPosts.lockedUntil, now));
  const due = await db
    .select({ id: schema.scheduledPosts.id })
    .from(schema.scheduledPosts)
    .where(and(inArray(schema.scheduledPosts.status, ['scheduled', 'processing']), lte(schema.scheduledPosts.publishAt, now), free))
    .orderBy(asc(schema.scheduledPosts.publishAt))
    .limit(limit);
  const claimed: Row[] = [];
  for (const { id } of due) {
    // Atomic claim: only one run can set the lease.
    const rows = await db
      .update(schema.scheduledPosts)
      .set({ lockedUntil: new Date(Date.now() + LEASE_MS) })
      .where(and(eq(schema.scheduledPosts.id, id), free))
      .returning();
    if (rows[0]) claimed.push(rows[0]);
  }
  return claimed;
}

async function save(id: string, patch: Partial<typeof schema.scheduledPosts.$inferInsert>) {
  const db = await getDb();
  await db.update(schema.scheduledPosts).set({ ...patch, lockedUntil: null, updatedAt: new Date() }).where(eq(schema.scheduledPosts.id, id));
}

async function step(conn: ig.Conn, p: Row) {
  try {
    let containerId = p.containerId;
    if (!containerId) {
      containerId = (await ig.createContainer(conn, { kind: p.kind as 'image' | 'reel', url: p.mediaUrl, caption: p.caption })).id;
      await save(p.id, { containerId, status: 'processing', error: null });
    }
    const st = await ig.containerStatus(conn, containerId);
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') {
      await save(p.id, { status: 'failed', error: st.status || `Instagram couldn’t process the ${p.kind} (${st.status_code}).` });
      await log('error', { detail: `Scheduled ${p.kind} failed: ${st.status || st.status_code}` });
      return;
    }
    if (st.status_code !== 'FINISHED' && st.status_code !== 'PUBLISHED') {
      if (Date.now() - p.createdAt.getTime() > GIVE_UP_MS) await save(p.id, { status: 'failed', error: 'Instagram was still processing it after 23 hours.' });
      else await save(p.id, { status: 'processing' }); // check again on the next run
      return;
    }
    const published = await ig.publishContainer(conn, containerId);
    const info = await ig.getMedia(conn, published.id).catch(() => ({ permalink: undefined }));
    await save(p.id, { status: 'published', igMediaId: published.id, permalink: info.permalink ?? null, error: null });
    await log('published', { detail: p.caption.slice(0, 120), mediaId: published.id });
  } catch (e) {
    const msg = (e as Error).message;
    await save(p.id, { status: 'failed', error: msg });
    await log('error', { detail: `Scheduled ${p.kind} failed: ${msg}` });
  }
}

/** Moves every due post one step forward. Safe to call often and in parallel. */
export async function runScheduler(): Promise<number> {
  const conn = await getConnection();
  if (!conn) return 0;
  const due = await claimDue();
  for (const p of due) await step(conn, p);
  return due.length;
}
