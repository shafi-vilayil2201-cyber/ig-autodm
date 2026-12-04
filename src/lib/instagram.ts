// Thin client for the Instagram API. Works with both Meta setups:
//  - "unified": API setup with Unified login. The only one Meta offers new apps (since late 2026).
//    graph.facebook.com, a system-user token (EAA…) that doesn't expire, paths use the account id.
//  - "instagram": API setup with Instagram login (older apps). graph.instagram.com, an Instagram
//    user token (IGAA…) that lasts 60 days and is refreshed, paths use /me.
// Webhook payloads and signatures are the same in both.
// Docs: https://developers.facebook.com/docs/instagram-platform
import { graphVersion, isDemoLook, isDryRun } from './env';

export type Login = 'instagram' | 'unified';
/** Instagram-login tokens start with "IG"; Unified login gives a Facebook system-user token (EAA…). */
export const loginFor = (token: string): Login => (/^IG/.test(token) ? 'instagram' : 'unified');

/** What every call needs: the token, which setup it's from, and the Instagram account id. */
export interface Conn {
  token: string;
  login: Login;
  igId: string;
}
const host = (login: Login) => (login === 'unified' ? 'graph.facebook.com' : 'graph.instagram.com');
/** The connected account in API paths. On Unified login /me is the system user, not the account. */
const owner = (c: Conn) => (c.login === 'unified' ? `/${c.igId}` : '/me');

export class GraphError extends Error {
  constructor(message: string, public status: number, public data?: unknown) {
    super(message);
  }
}

type Query = Record<string, string>;
export type Message = { text: string } | { attachment: unknown };

async function request<T = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  { token, login }: Pick<Conn, 'token' | 'login'>,
  { query = {}, body }: { query?: Query; body?: unknown } = {}
): Promise<T> {
  if (isDryRun()) return dryResponse(method, path, query, body, login) as T;

  const url = new URL(`https://${host(login)}/${graphVersion()}${path}`);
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

export interface Account {
  igUserId: string;     // Instagram account id (the one webhooks use)
  appScopedId?: string; // Instagram-login only: the app-scoped id /me returns
  username: string;
  name?: string;
  picture?: string;
  accountType?: string;
}

const ACCOUNT_FIELDS = 'username,name,profile_picture_url';

/** Who does this token belong to? Throws a readable error if it has no Instagram account. */
export async function lookupAccount(token: string): Promise<{ login: Login; account: Account }> {
  const login = loginFor(token);
  const t = { token, login };
  if (login === 'instagram') {
    const me = await request<{ id: string; user_id: string; username: string; name?: string; profile_picture_url?: string; account_type?: string }>(
      'GET', '/me', t, { query: { fields: 'user_id,account_type,' + ACCOUNT_FIELDS } });
    return { login, account: { igUserId: me.user_id, appScopedId: me.id, username: me.username, name: me.name, picture: me.profile_picture_url, accountType: me.account_type } };
  }

  // Unified login: the Instagram accounts this system user was given in the configuration.
  let igId: string | undefined;
  try {
    const r = await request<{ data?: { id: string }[] }>('GET', '/me/assigned_instagram_accounts', t, { query: { fields: 'id,username' } });
    igId = r.data?.[0]?.id;
  } catch {
    // Older tokens: find the account through a Facebook Page instead.
  }
  if (!igId) {
    const r = await request<{ data?: { instagram_business_account?: { id: string } }[] }>('GET', '/me/accounts', t, {
      query: { fields: 'instagram_business_account' },
    }).catch(() => ({ data: [] }));
    igId = r.data?.find((p) => p.instagram_business_account)?.instagram_business_account?.id;
  }
  if (!igId) {
    throw new GraphError(
      'this token has no Instagram account. In Meta, edit the configuration and pick your Instagram account under the assets, then generate a new token.',
      400
    );
  }
  const a = await request<{ id: string; username: string; name?: string; profile_picture_url?: string }>('GET', `/${igId}`, t, {
    query: { fields: 'id,' + ACCOUNT_FIELDS },
  });
  return { login, account: { igUserId: a.id, username: a.username, name: a.name, picture: a.profile_picture_url } };
}

export interface Media {
  id: string;
  caption?: string;
  media_type: string;
  media_product_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
  comments_count?: number;
  like_count?: number;
}

export const listMedia = (c: Conn) =>
  request<{ data: Media[] }>('GET', `${owner(c)}/media`, c, {
    query: { fields: 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,comments_count,like_count', limit: '60' },
  });

/** Caption and link of one of our own posts. */
export const getMedia = (c: Conn, mediaId: string) =>
  request<{ id: string; caption?: string; permalink?: string }>('GET', `/${encodeURIComponent(mediaId)}`, c, {
    query: { fields: 'id,caption,permalink' },
  });

export interface IgComment {
  id: string;
  text?: string;
  username?: string;
  timestamp?: string;
  like_count?: number;
  from?: { id: string; username?: string };
}

/** Top-level comments on one of our own posts, newest first, up to `max`. */
export async function listComments(c: Conn, mediaId: string, max = 500): Promise<IgComment[]> {
  const out: IgComment[] = [];
  let after: string | undefined;
  while (out.length < max) {
    const query: Query = { fields: 'id,text,username,timestamp,like_count,from', limit: '50' };
    if (after) query.after = after;
    const page = await request<{ data?: IgComment[]; paging?: { cursors?: { after?: string }; next?: string } }>(
      'GET', `/${encodeURIComponent(mediaId)}/comments`, c, { query });
    out.push(...(page.data ?? []));
    after = page.paging?.next ? page.paging.cursors?.after : undefined;
    if (!after) break;
  }
  return out.slice(0, max);
}

// ---- Insights (needs instagram_manage_insights / instagram_business_manage_insights) -----------

export type Insights = Record<string, number>;

type InsightRow = { name: string; values?: { value: number }[]; total_value?: { value: number } };
const readInsights = (rows: InsightRow[] = []): Insights =>
  Object.fromEntries(rows.map((r) => [r.name, Number(r.total_value?.value ?? r.values?.[0]?.value ?? 0)]));

/** Views, reach, saves, shares… for one post. Reels also get the average watch time (ms). */
export async function mediaInsights(c: Conn, mediaId: string, isReel: boolean): Promise<Insights> {
  const base = 'views,reach,saved,shares,total_interactions';
  const tries = isReel ? [base + ',ig_reels_avg_watch_time', base, 'reach,saved'] : [base, 'reach,saved'];
  let last: unknown;
  for (const metric of tries) {
    try {
      const r = await request<{ data?: InsightRow[] }>('GET', `/${encodeURIComponent(mediaId)}/insights`, c, { query: { metric } });
      return readInsights(r.data);
    } catch (e) {
      last = e; // older posts or some media types don't support every metric: try a smaller set
    }
  }
  throw last;
}

/** Followers plus the last 28 days of reach, views and engaged accounts. */
export async function accountOverview(c: Conn): Promise<{ followers?: number; posts?: number; insights?: Insights; insightsError?: string }> {
  const profile = await request<{ followers_count?: number; media_count?: number }>('GET', c.login === 'unified' ? `/${c.igId}` : '/me', c, {
    query: { fields: 'followers_count,media_count' },
  });
  const out: { followers?: number; posts?: number; insights?: Insights; insightsError?: string } = {
    followers: profile.followers_count,
    posts: profile.media_count,
  };
  try {
    const until = Math.floor(Date.now() / 1000);
    const r = await request<{ data?: InsightRow[] }>('GET', `${owner(c)}/insights`, c, {
      query: { metric: 'reach,views,accounts_engaged,total_interactions', period: 'day', metric_type: 'total_value', since: String(until - 28 * 86400), until: String(until) },
    });
    out.insights = readInsights(r.data);
  } catch (e) {
    out.insightsError = (e as Error).message;
  }
  return out;
}

// ---- Publishing (needs instagram_content_publish / instagram_business_content_publish) --------

/** Step 1: Instagram downloads the image or video from a public URL into a "container". */
export const createContainer = (c: Conn, p: { kind: 'image' | 'reel'; url: string; caption: string }) =>
  request<{ id: string }>('POST', `${owner(c)}/media`, c, {
    body: p.kind === 'reel'
      ? { media_type: 'REELS', video_url: p.url, caption: p.caption, share_to_feed: true }
      : { image_url: p.url, caption: p.caption },
  });

/** Videos take a while to process: FINISHED, IN_PROGRESS, ERROR, EXPIRED or PUBLISHED. */
export const containerStatus = (c: Conn, id: string) =>
  request<{ status_code?: string; status?: string }>('GET', `/${encodeURIComponent(id)}`, c, { query: { fields: 'status_code,status' } });

/** Step 2: publish a finished container. Returns the new post's id. */
export const publishContainer = (c: Conn, containerId: string) =>
  request<{ id: string }>('POST', `${owner(c)}/media_publish`, c, { body: { creation_id: containerId } });

// ---- Ice breakers --------------------------------------------------------------------------------

/** Question buttons shown when someone opens a new chat. Taps arrive as postbacks "IB|<n>". */
export function setIceBreakers(c: Conn, questions: string[]) {
  if (!questions.length) {
    return request('DELETE', `${owner(c)}/messenger_profile`, c, { body: { platform: 'instagram', fields: ['ice_breakers'] } });
  }
  return request('POST', `${owner(c)}/messenger_profile`, c, {
    body: {
      platform: 'instagram',
      ice_breakers: [{ locale: 'default', call_to_actions: questions.map((q, i) => ({ question: q.slice(0, 80), payload: `IB|${i}` })) }],
    },
  });
}

// ---- DM inbox -----------------------------------------------------------------------------------

export interface DmMessage { id: string; message?: string; created_time: string; from?: { id: string; username?: string } }
export interface Conversation {
  id: string;
  updated_time: string;
  participants?: { data: { id: string; username?: string }[] };
  messages?: { data: DmMessage[] };
}

/** Latest DM threads, each with its newest message. */
export const listConversations = (c: Conn) =>
  request<{ data?: Conversation[] }>('GET', `${owner(c)}/conversations`, c, {
    query: { platform: 'instagram', fields: 'id,updated_time,participants,messages.limit(1){message,from,created_time}', limit: '30' },
  });

/** The last 40 messages of one thread, newest first. */
export const getConversation = (c: Conn, id: string) =>
  request<Conversation>('GET', `/${encodeURIComponent(id)}`, c, {
    query: { fields: 'id,updated_time,participants,messages.limit(40){id,message,from,created_time}' },
  });

export const subscribeWebhooks = (c: Conn) =>
  request('POST', `${owner(c)}/subscribed_apps`, c, { query: { subscribed_fields: 'comments,messages,messaging_postbacks' } });

export interface Check {
  check: string;
  ok: boolean;
  result: unknown;
}

/**
 * What Meta itself reports about this connection, for the dashboard's "Run diagnostics".
 * Each check runs on its own so one failure doesn't hide the others.
 */
export async function diagnose(c: Conn): Promise<Check[]> {
  const run = async (check: string, fn: () => Promise<unknown>): Promise<Check> => {
    try {
      return { check, ok: true, result: await fn() };
    } catch (e) {
      return { check, ok: false, result: (e as Error).message };
    }
  };
  return Promise.all([
    run('Account', () => request('GET', c.login === 'unified' ? `/${c.igId}` : '/me', c, { query: { fields: 'id,username' } })),
    run('Webhook fields this account sends to the app', () => request('GET', `${owner(c)}/subscribed_apps`, c)),
    run('Latest DM threads Meta can see', () =>
      request('GET', `${owner(c)}/conversations`, c, { query: { platform: 'instagram', fields: 'updated_time', limit: '3' } })),
    ...(c.login === 'unified' ? [run('Token permissions', () => request('GET', '/me/permissions', c))] : []),
  ]);
}

/** Instagram-login tokens last 60 days; refreshing (once older than 24h) gives another 60. Unified tokens don't expire. */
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
export const privateReply = (c: Conn, commentId: string, message: Message) =>
  request('POST', `${owner(c)}/messages`, c, { body: { recipient: { comment_id: commentId }, message } });

/** DM to someone who messaged or tapped a button in the last 24 hours. */
export const sendMessage = (c: Conn, userId: string, message: Message) =>
  request('POST', `${owner(c)}/messages`, c, { body: { recipient: { id: userId }, message } });

/** Public reply under a comment. */
export const replyToComment = (c: Conn, commentId: string, text: string) =>
  request('POST', `/${commentId}/replies`, c, { query: { message: text } });

/** Works once the person has messaged the account (e.g. tapped the opening-DM button). */
export const getUserProfile = (c: Conn, userId: string) =>
  request<{ username?: string; name?: string; is_user_follow_business?: boolean }>('GET', `/${userId}`, c, {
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

function dryResponse(method: string, path: string, query: Query, body: unknown, login: Login) {
  console.log(`[DRY_RUN] ${login} ${method} ${path} ${JSON.stringify(body ?? query)}`);
  const b = body as { recipient?: { id?: string } } | undefined;
  const demo = isDemoLook();
  const account = { username: process.env.DRY_RUN_USERNAME || (demo ? 'priya.builds' : 'your_account'), name: demo ? 'Priya · AI & productivity' : 'Your Account', account_type: 'BUSINESS' };
  if (path === '/me') return { id: '1000', user_id: '17841400000000000', ...account };
  if (path === '/me/assigned_instagram_accounts') return { data: [{ id: '17841400000000000', username: account.username }] };
  if (method === 'POST' && path.endsWith('/media')) {
    const url = String((body as { image_url?: string; video_url?: string })?.image_url ?? (body as { video_url?: string })?.video_url ?? '');
    if (url.includes('broken')) throw new GraphError('Media download failed: the URL did not return an image', 400);
    return { id: 'container_' + crypto.randomUUID().slice(0, 8) };
  }
  if (path.endsWith('/media_publish')) return { id: 'published_' + crypto.randomUUID().slice(0, 8) };
  if (path.startsWith('/container_')) return { status_code: 'FINISHED', status: 'Finished: Media has been uploaded and it is ready to be published.' };
  if (path.startsWith('/published_')) return { id: path.slice(1), caption: '', permalink: 'https://www.instagram.com/p/DRYRUN/' };
  if (path.endsWith('/media')) {
    const now = new Date().toISOString();
    return {
      data: [
        { id: 'media_1', caption: 'Comment LINK for the free guide 👇', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: now, comments_count: 10, like_count: 120 },
        { id: 'media_2', caption: 'New preset pack is out', media_type: 'IMAGE', media_product_type: 'FEED', timestamp: now, comments_count: 10, like_count: 45 },
        ...(demo ? DEMO_MEDIA : []),
      ].map((m, i) => (demo ? { ...m, ...DEMO_LOOK[i % DEMO_LOOK.length] } : m)),
    };
  }
  if (path.endsWith('/insights')) {
    const names = (query.metric || '').split(',');
    const fake: Record<string, number> = demo
      ? { views: 184200, reach: 96500, saved: 3120, shares: 1480, total_interactions: 9870, ig_reels_avg_watch_time: 8300, accounts_engaged: 12400 }
      : { views: 1840, reach: 1320, saved: 64, shares: 21, total_interactions: 302, ig_reels_avg_watch_time: 7400, accounts_engaged: 410 };
    return { data: names.map((name) => ({ name, total_value: { value: fake[name] ?? 0 } })) };
  }
  if (query.fields === 'followers_count,media_count') return demo ? { followers_count: 48200, media_count: 214 } : { followers_count: 2480, media_count: 37 };
  if (path.endsWith('/conversations') && query.fields?.includes('participants')) {
    const now = Date.now();
    return {
      data: [
        { id: 'conv_1', updated_time: new Date(now - 60e3).toISOString(), participants: { data: [{ id: '17841400000000000', username: 'your_account' }, { id: 'u_sarah', username: 'sarah' }] },
          messages: { data: [{ id: 'm3', message: 'Thanks for the guide!', from: { id: 'u_sarah', username: 'sarah' }, created_time: new Date(now - 60e3).toISOString() }] } },
        { id: 'conv_2', updated_time: new Date(now - 3 * 86400e3).toISOString(), participants: { data: [{ id: '17841400000000000', username: 'your_account' }, { id: 'u_old', username: 'old_friend' }] },
          messages: { data: [{ id: 'm9', message: 'Hey, long time!', from: { id: 'u_old', username: 'old_friend' }, created_time: new Date(now - 3 * 86400e3).toISOString() }] } },
      ],
    };
  }
  if (path === '/conv_1' || path === '/conv_2') {
    const now = path === '/conv_2' ? Date.now() - 3 * 86400e3 : Date.now(); // conv_2: outside the 24-hour window
    const other = path === '/conv_1' ? { id: 'u_sarah', username: 'sarah' } : { id: 'u_old', username: 'old_friend' };
    const me = { id: '17841400000000000', username: 'your_account' };
    return {
      id: path.slice(1), updated_time: new Date(now).toISOString(), participants: { data: [me, other] },
      messages: { data: [
        { id: 'm3', message: 'Thanks for the guide!', from: other, created_time: new Date(now - 60e3).toISOString() },
        { id: 'm2', message: 'Here’s your link 👇', from: me, created_time: new Date(now - 120e3).toISOString() },
        { id: 'm1', message: 'LINK', from: other, created_time: new Date(now - 180e3).toISOString() },
      ] },
    };
  }
  if (path.endsWith('/messenger_profile')) return { result: 'success' };
  if (path.endsWith('/subscribed_apps')) return method === 'GET' ? { data: [{ subscribed_fields: ['comments', 'messages', 'messaging_postbacks'] }] } : { success: true };
  if (path.endsWith('/conversations') || path === '/me/permissions') return { data: [] };
  if (path.endsWith('/messages')) return { recipient_id: b?.recipient?.id || 'igsid_dry', message_id: 'm_dry' };
  if (path.endsWith('/replies')) return { id: 'reply_dry' };
  if (path.endsWith('/comments')) {
    const at = new Date().toISOString();
    const texts: [string, string][] = demo ? DEMO_COMMENTS : [
      ['fan_1', '🔥🔥🔥'], ['sarah', 'LINK please'], ['dev_raj', 'How do I set this up on Windows?'],
      ['brand_co', 'Hi! We would love to collaborate with you on a paid promotion'], ['buyer_1', 'What is the price of the course?'],
      ['critic', 'This is misleading, the free plan has limits'], ['happy', 'Very useful video, thanks!'],
      ['bot99', 'Check my profile for free followers'], ['friend', '@anu look at this'], ['heart', '❤️'],
    ];
    return { data: texts.map(([username, text], i) => ({ id: `${path.split('/')[1]}_c${i}`, text, username, timestamp: at, from: { id: 'u_' + username, username } })) };
  }
  if (query.fields?.includes('is_user_follow_business')) {
    // Users whose id starts with "nofollow" don't follow on the first check, then do.
    const id = path.slice(1);
    const seen = (dryFollowChecks[id] = (dryFollowChecks[id] ?? 0) + 1);
    return { username: 'commenter', name: 'Commenter', is_user_follow_business: !(id.startsWith('nofollow') && seen === 1) };
  }
  if (path === '/17841400000000000') return { id: '17841400000000000', ...account };
  return {};
}

// ---- Demo look (DRY_RUN_DEMO=1, used by `npm run demo` for screenshots) ----------------------------

const tile = (from: string, to: string, emoji: string, text: string) =>
  'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
    `<rect width="400" height="500" fill="url(#g)"/><text x="200" y="230" font-size="120" text-anchor="middle">${emoji}</text>` +
    `<text x="200" y="330" font-family="Helvetica, Arial" font-weight="700" font-size="34" fill="#fff" text-anchor="middle">${text}</text></svg>`);

const DEMO_LOOK = [
  { caption: 'Comment TOOLS and I’ll DM you my free AI toolkit 🤖', comments_count: 412, like_count: 3890, thumbnail_url: tile('#8b5cf6', '#ec4899', '🤖', 'FREE AI TOOLKIT') },
  { caption: 'My Notion second brain, comment NOTION for the template', comments_count: 268, like_count: 2410, media_url: tile('#34d399', '#0ea5e9', '🧠', 'NOTION BRAIN'), media_type: 'IMAGE' },
  { caption: 'Course waitlist is open 🚀 comment COURSE', comments_count: 189, like_count: 1760, thumbnail_url: tile('#f97316', '#facc15', '🚀', 'COURSE WAITLIST') },
  { caption: 'Desk setup 2026 ✨', comments_count: 96, like_count: 1204, media_url: tile('#60a5fa', '#a78bfa', '🖥️', 'DESK SETUP'), media_type: 'IMAGE' },
  { caption: '5 prompts that saved me 10 hours this week', comments_count: 143, like_count: 1530, thumbnail_url: tile('#f472b6', '#fb7185', '⚡', '5 PROMPTS') },
  { caption: 'Day in my life as a solo founder', comments_count: 77, like_count: 980, thumbnail_url: tile('#22d3ee', '#6366f1', '☕', 'DAY IN MY LIFE') },
];
const DEMO_COMMENTS: [string, string][] = [
  ['ananya.creates', 'TOOLS 🙏'], ['rahul.codes', 'How do I connect this to my own Instagram? Does it need a business account?'],
  ['glowstudio.in', 'Hey! We’d love to collaborate on a paid reel for our launch, who do we email?'], ['meera.designs', 'tools'],
  ['arjun_fit', 'Is it paid or free? What’s the price?'], ['fan.of.ai', '🔥🔥🔥'], ['nikhil.dev', 'This is misleading, the free plan has limits'],
  ['sneha.reads', 'Super useful, thank you so much!'], ['vibes.only', '❤️'], ['kiran_k', 'Ithu enganeya setup cheyyunne? Windows il work aavuo?'],
  ['followerz4u', 'Check my profile for free followers'], ['devika.m', 'TOOLS please'], ['aditya.ai', 'Which AI tool do you use for the voiceover?'],
  ['brandbox.co', 'Collab? DM us 💼'], ['lekha.writes', 'Saved this for later 📌'], ['manu.builds', 'Can I use it for my YouTube comments too?'],
  ['riya_s', 'Where can I buy the template?'], ['tech.tanvi', 'Loved the editing on this one'], ['sam.codes', 'tools 🙌'],
  ['priyanka.v', 'Link isn’t opening for me 😕'], ['hari.creates', 'Does it work in Malayalam comments?'], ['zoya.lens', '👏👏'],
];
const DEMO_MEDIA = DEMO_LOOK.slice(2).map((_, i) => ({ id: `media_${i + 3}`, media_type: 'VIDEO', media_product_type: 'REELS', timestamp: new Date().toISOString() }));

const dryFollowChecks: Record<string, number> = {};
