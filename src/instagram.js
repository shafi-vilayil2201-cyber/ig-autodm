// Thin client for the Instagram API with Instagram Login (graph.instagram.com).
// Docs: https://developers.facebook.com/docs/instagram-platform

const base = () => `https://graph.instagram.com/${process.env.GRAPH_VERSION || 'v23.0'}`;
const isDry = () => process.env.DRY_RUN === '1';

// In DRY_RUN mode every call is recorded here instead of hitting Instagram.
export const dryCalls = [];

export class GraphError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(method, path, token, { query = {}, body } = {}) {
  if (isDry()) return dryResponse(method, path, query, body);

  const url = new URL(path.startsWith('http') ? path : base() + path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new GraphError(data.error?.message || `HTTP ${res.status}`, res.status, data.error);
  }
  return data;
}

// ---- Account ---------------------------------------------------------------

export const getMe = (token) =>
  request('GET', '/me', token, {
    query: { fields: 'user_id,username,name,profile_picture_url,account_type,followers_count' },
  });

export const listMedia = (token) =>
  request('GET', '/me/media', token, {
    query: {
      fields: 'id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp',
      limit: '60',
    },
  });

// Subscribe this Instagram account to the app's webhooks.
export const subscribeWebhooks = (token) =>
  request('POST', '/me/subscribed_apps', token, {
    query: { subscribed_fields: 'comments,messages,messaging_postbacks' },
  });

// Long-lived tokens last 60 days; refreshing gives another 60 days.
export async function refreshToken(token) {
  if (isDry()) return { access_token: token, expires_in: 5184000 };
  const url = new URL('https://graph.instagram.com/refresh_access_token');
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', token);
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new GraphError(data.error?.message || `HTTP ${res.status}`, res.status, data.error);
  return data;
}

// ---- Messaging -------------------------------------------------------------

// "Private reply": a DM sent in response to a comment. One per comment, within 7 days.
export const privateReply = (token, commentId, message) =>
  request('POST', '/me/messages', token, { body: { recipient: { comment_id: commentId }, message } });

// Normal DM to someone who has messaged / tapped a button in the last 24h.
export const sendMessage = (token, userId, message) =>
  request('POST', '/me/messages', token, { body: { recipient: { id: userId }, message } });

// Public reply under the comment.
export const replyToComment = (token, commentId, text) =>
  request('POST', `/${commentId}/replies`, token, { query: { message: text } });

// Works once the user has messaged the account (e.g. tapped the opening-DM button).
export const getUserProfile = (token, userId) =>
  request('GET', `/${userId}`, token, { query: { fields: 'name,username,is_user_follow_business' } });

// ---- Message builders ------------------------------------------------------

export const buttonTemplate = (text, buttons) => ({
  attachment: {
    type: 'template',
    payload: { template_type: 'button', text: text.slice(0, 640), buttons: buttons.slice(0, 3) },
  },
});

export const postbackButton = (title, payload) => ({ type: 'postback', title: title.slice(0, 20), payload });
export const urlButton = (title, url) => ({ type: 'web_url', title: title.slice(0, 20), url });

// ---- DRY_RUN fakes ---------------------------------------------------------

function dryResponse(method, path, query, body) {
  dryCalls.push({ method, path, query, body });
  console.log(`[DRY_RUN] ${method} ${path}`, JSON.stringify(body ?? query));
  if (path === '/me') {
    return { id: '1000', user_id: '17841400000000000', username: 'your_account', name: 'Your Account', account_type: 'BUSINESS' };
  }
  if (path === '/me/media') {
    return {
      data: [
        { id: 'media_1', caption: 'Comment LINK for the free guide 👇', media_type: 'VIDEO', media_product_type: 'REELS', thumbnail_url: '', permalink: 'https://instagram.com/p/x1', timestamp: new Date().toISOString() },
        { id: 'media_2', caption: 'New preset pack is out', media_type: 'IMAGE', media_product_type: 'FEED', media_url: '', permalink: 'https://instagram.com/p/x2', timestamp: new Date().toISOString() },
      ],
    };
  }
  if (path === '/me/subscribed_apps') return { success: true };
  if (path === '/me/messages') return { recipient_id: body?.recipient?.id || 'igsid_dry', message_id: 'm_' + dryCalls.length };
  if (path.endsWith('/replies')) return { id: 'reply_' + dryCalls.length };
  if (query?.fields?.includes('is_user_follow_business')) {
    return { username: 'commenter', name: 'Commenter', is_user_follow_business: process.env.DRY_FOLLOWS !== '0' };
  }
  return {};
}
