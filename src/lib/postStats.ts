import { isNotNull, sql } from 'drizzle-orm';
import { getDb, schema } from './db';

export interface PostStats {
  triggered: number; // comments that started an automation
  linksSent: number;
  clicks: number;
}

/** Rizzbox results per post, from the activity log (kept for 90 days). */
export async function statsByPost(): Promise<Record<string, PostStats>> {
  const db = await getDb();
  const rows = await db
    .select({ mediaId: schema.logs.mediaId, type: schema.logs.type, n: sql<number>`count(*)::int` })
    .from(schema.logs)
    .where(isNotNull(schema.logs.mediaId))
    .groupBy(schema.logs.mediaId, schema.logs.type);
  const out: Record<string, PostStats> = {};
  for (const r of rows) {
    const s = (out[r.mediaId!] ??= { triggered: 0, linksSent: 0, clicks: 0 });
    if (r.type === 'comment') s.triggered += Number(r.n);
    if (r.type === 'link_sent') s.linksSent += Number(r.n);
    if (r.type === 'click') s.clicks += Number(r.n);
  }
  return out;
}
