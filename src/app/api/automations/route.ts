import { fail, guard, json } from '@/lib/auth';
import { getDb, schema } from '@/lib/db';
import { newId } from '@/lib/crypto';
import { getAutomation, listAutomations, parseAutomation, splitInput, ValidationError } from '@/lib/automations';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  return json(await listAutomations());
}

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  try {
    const input = parseAutomation(await req.json());
    const id = newId();
    const db = await getDb();
    await db.insert(schema.automations).values({ id, ...splitInput(input) });
    return json(await getAutomation(id));
  } catch (e) {
    if (e instanceof ValidationError || e instanceof SyntaxError) return fail(e.message);
    throw e;
  }
}
