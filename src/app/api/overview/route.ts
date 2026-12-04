import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getConnection } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// Followers and the last 28 days of reach and views, for the top of the Posts tab.
export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const conn = await getConnection();
  if (!conn) return json({ overview: null });
  try {
    return json({ overview: await ig.accountOverview(conn) });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
