import { desc } from 'drizzle-orm';
import { guard, json } from '@/lib/auth';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const db = await getDb();
  return json(await db.select().from(schema.leads).orderBy(desc(schema.leads.createdAt)).limit(1000));
}
