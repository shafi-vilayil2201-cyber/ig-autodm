import { and, eq, inArray } from 'drizzle-orm';
import { fail, guard, json } from '@/lib/auth';
import { getDb, schema } from '@/lib/db';

// Cancel a post that hasn't been published yet (or remove a failed one from the list).
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  const db = await getDb();
  const rows = await db
    .delete(schema.scheduledPosts)
    .where(and(eq(schema.scheduledPosts.id, id), inArray(schema.scheduledPosts.status, ['scheduled', 'failed'])))
    .returning({ id: schema.scheduledPosts.id });
  if (!rows.length) return fail('Only scheduled or failed posts can be removed', 409);
  return json({ ok: true });
}
