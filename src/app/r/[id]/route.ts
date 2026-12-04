import { bump, log } from '@/lib/engine';
import { getAutomation } from '@/lib/automations';
import { demoReady } from '@/lib/db';

export const dynamic = 'force-dynamic';

// The DM's link button points here: count the click, then go to the real link.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await demoReady();
  const a = await getAutomation(id);
  if (!a || !/^https?:\/\//i.test(a.final.url)) return new Response('Link not found', { status: 404 });
  const m = new URL(req.url).searchParams.get('m');
  await bump(id, 'clicks');
  await log('click', { automation: a.name, mediaId: m && /^[\w-]{1,64}$/.test(m) ? m : undefined });
  return Response.redirect(a.final.url, 302);
}
