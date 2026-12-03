import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getConnection } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const conn = await getConnection();
  if (!conn) return json({ data: [] });
  try {
    return json(await ig.listMedia(conn));
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
