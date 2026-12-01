import { guard, json } from '@/lib/auth';
import { getStatus } from '@/lib/status';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  return json(await getStatus(req.headers));
}
