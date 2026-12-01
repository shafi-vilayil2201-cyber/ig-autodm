import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getAccessToken } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const token = await getAccessToken();
  if (!token) return json({ data: [] });
  try {
    return json(await ig.listMedia(token));
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
