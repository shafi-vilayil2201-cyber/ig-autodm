import { bump } from '@/lib/engine';
import { getAutomation } from '@/lib/automations';

export const dynamic = 'force-dynamic';

// The DM's link button points here: count the click, then go to the real link.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await getAutomation(id);
  if (!a || !/^https?:\/\//i.test(a.final.url)) return new Response('Link not found', { status: 404 });
  await bump(id, 'clicks');
  return Response.redirect(a.final.url, 302);
}
