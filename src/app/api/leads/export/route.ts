import { desc } from 'drizzle-orm';
import { guard } from '@/lib/auth';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

// CSV cells: quote everything, double inner quotes, and neutralise spreadsheet formulas.
const cell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
};

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const db = await getDb();
  const rows = await db.select().from(schema.leads).orderBy(desc(schema.leads.createdAt));
  const lines = [
    ['email', 'instagram_username', 'automation', 'post_id', 'date'].map(cell).join(','),
    ...rows.map((r) => [r.email, r.username, r.automation, r.mediaId, r.createdAt.toISOString()].map(cell).join(',')),
  ];
  return new Response(lines.join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="rizzbox-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
