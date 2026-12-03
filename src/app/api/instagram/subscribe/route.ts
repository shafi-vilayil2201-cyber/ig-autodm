import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getConnection } from '@/lib/settings';

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const conn = await getConnection();
  if (!conn) return fail('Connect your Instagram account first');
  try {
    return json(await ig.subscribeWebhooks(conn));
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
