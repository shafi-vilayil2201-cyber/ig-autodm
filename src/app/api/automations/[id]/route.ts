import { eq } from 'drizzle-orm';
import { fail, guard, json } from '@/lib/auth';
import { getDb, schema } from '@/lib/db';
import { getAutomation, parseAutomation, splitInput, ValidationError } from '@/lib/automations';

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  const existing = await getAutomation(id);
  if (!existing) return fail('Not found', 404);
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const { id: _i, stats: _s, createdAt: _c, ...current } = existing;
    const input = parseAutomation({ ...current, ...body });
    const db = await getDb();
    await db.update(schema.automations).set({ ...splitInput(input), updatedAt: new Date() }).where(eq(schema.automations.id, id));
    return json(await getAutomation(id));
  } catch (e) {
    if (e instanceof ValidationError || e instanceof SyntaxError) return fail(e.message);
    throw e;
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  const db = await getDb();
  await db.delete(schema.automations).where(eq(schema.automations.id, id));
  await db.delete(schema.deliveries).where(eq(schema.deliveries.automationId, id));
  return json({ ok: true });
}
