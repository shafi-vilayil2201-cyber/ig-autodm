import { eq } from 'drizzle-orm';
import { fail, guard, json } from '@/lib/auth';
import { getDb, schema } from '@/lib/db';

// Delete one lead (for example when someone asks you to delete their data).
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return fail('Unknown lead', 404);
  const db = await getDb();
  await db.delete(schema.leads).where(eq(schema.leads.id, id));
  return json({ ok: true });
}
