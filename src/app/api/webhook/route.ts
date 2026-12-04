import { after } from 'next/server';
import { runScheduler } from '@/lib/scheduler';
import { verifyMetaSignature, safeEqual } from '@/lib/crypto';
import { getAppSecret, getWebhookSetting, updateSetting } from '@/lib/settings';
import { maybeRefreshToken, processWebhook } from '@/lib/engine';
import { publicUrl } from '@/lib/env';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Meta calls this once when you save the webhook URL in the Meta dashboard.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const { verifyToken } = await getWebhookSetting();
  if (q.get('hub.mode') === 'subscribe' && safeEqual(q.get('hub.verify_token') || '', verifyToken)) {
    await updateSetting('webhook', { verifiedAt: new Date().toISOString() });
    return new Response(q.get('hub.challenge') || '', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return new Response('Forbidden', { status: 403 });
}

export async function POST(req: Request) {
  const raw = await req.text();
  const appSecret = await getAppSecret();
  if (!appSecret) return new Response('App secret not configured', { status: 503 });
  if (!verifyMetaSignature(raw, req.headers.get('x-hub-signature-256'), appSecret)) {
    return new Response('Invalid signature', { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response('Bad JSON', { status: 400 });
  }

  // Answer Meta right away; send the DMs after the response (Meta retries slow webhooks).
  const baseUrl = publicUrl(req.headers);
  after(async () => {
    try {
      await processWebhook(body as Parameters<typeof processWebhook>[0], baseUrl);
      await maybeRefreshToken();
      await runScheduler(); // webhooks are a free, frequent clock for publishing due posts
    } catch (e) {
      console.error('Webhook processing failed:', e);
    }
  });
  return new Response('OK', { status: 200 });
}
