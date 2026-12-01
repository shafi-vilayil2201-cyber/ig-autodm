// Thin client for the Instagram API with Instagram Login (graph.instagram.com).
// Docs: https://developers.facebook.com/docs/instagram-platform
import { graphVersion, isDryRun } from './env';

export class GraphError extends Error {
  constructor(message: string, public status: number, public data?: unknown) {
    super(message);
  }
}

type Query = Record<string, string>;
export type Message = { text: string } | { attachment: unknown };

async function request<T = Record<string, unknown>>(
  method: 'GET' | 'POST',
  path: string,
  token: string,
  { query = {}, body }: { query?: Query; body?: unknown } = {}
): Promise<T> {
  if (isDryRun()) return dryResponse(method, path, query, body) as T;

  const url = new URL(`https://graph.instagram.com/${graphVersion()}${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok || data.error) throw new GraphError(data.error?.message || `Instagram API error ${res.status}`, res.status, data.error);
  return data;
}

// ---- Account ---------------------------------------------------------------------

export interface Me {
  id: string;
  user_id: string;
  username: string;
  name?: string;
  profile_picture_url?: string;
  account_type?: string;
}

export const getMe = (token: string) =>
  request<Me>('GET', '/me', token, { query: { fields: 'user_id,username,name,profile_picture_url,account_type' } });

export interface Media {
  id: string;
  caption?: string;
  media_type: string;
  media_product_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
}

export const listMedia = (token: string) =>
  request<{ data: Media[] }>('GET', '/me/media', token, {
    query: { fields: 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp', limit: '60' },
  });

export const subscribeWebhooks = (token: string) =>
  request('POST', '/me/subscribed_apps', token, { query: { subscribed_fields: 'comments,messages,messaging_postbacks' } });

/** Long-lived tokens last 60 days; refreshing (once older than 24h) gives another 60. */
export async function refreshToken(token: string): Promise<{ access_token: string; expires_in: number }> {
  if (isDryRun()) return { access_token: token, expires_in: 5184000 };
  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', token);
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new GraphError(data.error?.message || `HTTP ${res.status}`, res.status, data.error);
  return data;
}

// ---- Messaging ---------------------------------------------------------------------

/** DM in response to a comment. One per comment, within 7 days of it. */
export const privateReply = (token: string, commentId: string, message: Message) =>
  request('POST', '/me/messages', token, { body: { recipient: { comment_id: commentId }, message } });

/** DM to someone who messaged or tapped a button in the last 24 hours. */
export const sendMessage = (token: string, userId: string, message: Message) =>
  request('POST', '/me/messages', token, { body: { recipient: { id: userId }, message } });

/** Public reply under a comment. */
export const replyToComment = (token: string, commentId: string, text: string) =>
  request('POST', `/${commentId}/replies`, token, { query: { message: text } });

/** Works once the person has messaged the account (e.g. tapped the opening-DM button). */
export const getUserProfile = (token: string, userId: string) =>
  request<{ username?: string; name?: string; is_user_follow_business?: boolean }>('GET', `/${userId}`, token, {
    query: { fields: 'name,username,is_user_follow_business' },
  });

// ---- Message builders ------------------------------------------------------------------

type Button = { type: 'postback'; title: string; payload: string } | { type: 'web_url'; title: string; url: string };

export const buttonTemplate = (text: string, buttons: Button[]): Message => ({
  attachment: { type: 'template', payload: { template_type: 'button', text: text.slice(0, 640), buttons: buttons.slice(0, 3) } },
});
export const postbackButton = (title: string, payload: string): Button => ({ type: 'postback', title: title.slice(0, 20), payload });
export const urlButton = (title: string, url: string): Button => ({ type: 'web_url', title: title.slice(0, 20), url });

// ---- DRY_RUN fakes (tests and demos) --------------------------------------------------

function dryResponse(method: string, path: string, query: Query, body: unknown) {
  console.log(`[DRY_RUN] ${method} ${path} ${JSON.stringify(body ?? query)}`);
  const b = body as { recipient?: { id?: string } } | undefined;
  if (path === '/me') return { id: '1000', user_id: '17841400000000000', username: 'your_account', name: 'Your Account', account_type: 'BUSINESS' };
  if (path === '/me/media') {
    const now = new Date().toISOString();
    return {
      data: [
        { id: 'media_1', caption: 'Comment LINK for the free guide 👇', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: now },
        { id: 'media_2', caption: 'New preset pack is out', media_type: 'IMAGE', media_product_type: 'FEED', timestamp: now },
      ],
    };
  }
  if (path === '/me/subscribed_apps') return { success: true };
  if (path === '/me/messages') return { recipient_id: b?.recipient?.id || 'igsid_dry', message_id: 'm_dry' };
  if (path.endsWith('/replies')) return { id: 'reply_dry' };
  if (query.fields?.includes('is_user_follow_business')) {
    // Users whose id starts with "nofollow" don't follow on the first check, then do.
    const id = path.slice(1);
    const seen = (dryFollowChecks[id] = (dryFollowChecks[id] ?? 0) + 1);
    return { username: 'commenter', name: 'Commenter', is_user_follow_business: !(id.startsWith('nofollow') && seen === 1) };
  }
  return {};
}

const dryFollowChecks: Record<string, number> = {};
