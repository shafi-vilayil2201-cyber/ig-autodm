import { fail, guard, json } from '@/lib/auth';
import * as ig from '@/lib/instagram';
import { getConnection } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// Views, reach, saves… for one post. Needs the insights permission; explains what to add if it's missing.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guard(req);
  if (denied) return denied;
  const { id } = await params;
  if (!/^[\w-]{1,64}$/.test(id)) return fail('Unknown post', 404);
  const conn = await getConnection();
  if (!conn) return fail('Connect your Instagram account first');
  const isReel = new URL(req.url).searchParams.get('reel') === '1';
  try {
    return json({ insights: await ig.mediaInsights(conn, id, isReel) });
  } catch (e) {
    return json({ insights: null, error: insightsHelp(e as Error) });
  }
}

function insightsHelp(e: Error) {
  return /permission|\(#10\)|\(#200\)/i.test(e.message)
    ? 'Insights need the instagram_manage_insights permission (instagram_business_manage_insights on Instagram-login apps). Add it to your Meta app, generate a new token and reconnect.'
    : e.message;
}
