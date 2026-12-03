import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getConnection } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// Asks Meta what it knows about the connection: webhook fields, DM threads, token permissions.
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const conn = await getConnection();
  if (!conn) return fail('Connect your Instagram account first');
  return json({ login: conn.login, checks: await ig.diagnose(conn) });
}
