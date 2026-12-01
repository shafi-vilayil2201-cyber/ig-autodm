import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getAccessToken } from '@/lib/settings';

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const token = await getAccessToken();
  if (!token) return fail('Connect your Instagram account first');
  try {
    return json(await ig.subscribeWebhooks(token));
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
