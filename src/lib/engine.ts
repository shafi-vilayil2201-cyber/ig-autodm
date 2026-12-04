// The automation engine: decides what to send when a comment / DM / button tap arrives.
//
// Comment flow (same idea as ManyChat / SuperProfile):
//   1. Someone comments on your post or reel.
//   2. (optional) Public reply under the comment: "Sent you a DM 📩"
//   3. Private-reply DM: either the link straight away, or an opening message with a
//      button. Tapping it opens the 24h messaging window, which lets us check follow
//      status and send more messages.
//   4. (optional) Follow gate: not following → ask them to follow and tap "I'm following".
//   5. Final DM with your message and link button.
import { and, eq, lt, sql } from 'drizzle-orm';
import { getDb, schema } from './db';
import * as ig from './instagram';
import { listAutomations, type Automation } from './automations';
import { connectionFrom, getAccessToken, getSetting, setSetting, updateSetting, type InstagramSetting } from './settings';

const DAY = 24 * 3600 * 1000;

interface Ctx {
  conn: ig.Conn;
  me: InstagramSetting;
  baseUrl: string;
  automations: Automation[];
}

interface Person {
  id: string;
  username?: string;
  name?: string;
  mediaId?: string; // the post that started this flow, if it began with a comment
}

// ---- Small DB helpers -------------------------------------------------------------------

export async function log(type: string, d: { automation?: string; username?: string; detail?: string; mediaId?: string } = {}) {
  const db = await getDb();
  await db.insert(schema.logs).values({
    type,
    automation: d.automation ?? null,
    username: d.username ?? null,
    detail: d.detail?.slice(0, 500) ?? null,
    mediaId: d.mediaId ?? null,
  });
}

/** True the first time an event id is seen. Atomic, so parallel retries can't double-send. */
async function firstTime(id: string): Promise<boolean> {
  const db = await getDb();
  const rows = await db.insert(schema.processedEvents).values({ id }).onConflictDoNothing().returning({ id: schema.processedEvents.id });
  return rows.length > 0;
}

type Counter = 'triggered' | 'linksSent' | 'clicks' | 'followAsks';
export async function bump(id: string, counter: Counter) {
  const db = await getDb();
  const col = schema.automations[counter];
  await db.update(schema.automations).set({ [counter]: sql`${col} + 1` }).where(eq(schema.automations.id, id));
}

async function alreadyDelivered(autoId: string, userId: string) {
  const db = await getDb();
  const rows = await db
    .select({ a: schema.deliveries.automationId })
    .from(schema.deliveries)
    .where(and(eq(schema.deliveries.automationId, autoId), eq(schema.deliveries.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

async function setPending(userId: string, automationId: string, stage: 'opening' | 'follow' | 'email', mediaId?: string, username?: string) {
  const db = await getDb();
  const m = mediaId ?? null;
  const u = username ?? null;
  await db
    .insert(schema.pending)
    .values({ userId, automationId, stage, mediaId: m, username: u })
    .onConflictDoUpdate({ target: schema.pending.userId, set: { automationId, stage, mediaId: m, username: u, createdAt: new Date() } });
}

// ---- Welcome message & ice breakers ------------------------------------------------------------

async function sendReply(ctx: Ctx, userId: string, r: { text: string; button?: string; url?: string }, p: Person) {
  const text = fill(r.text, p);
  if (r.url && /^https?:\/\//i.test(r.url)) {
    await sendRich((msg) => ig.sendMessage(ctx.conn, userId, msg), ig.buttonTemplate(text, [ig.urlButton(r.button || 'Open link', r.url)]), `${text}\n\n${r.url}`);
  } else {
    await ig.sendMessage(ctx.conn, userId, { text: text.slice(0, 1000) });
  }
}

/** First DM from someone that no automation answered: send the welcome message, once per person. */
async function welcomeOnce(ctx: Ctx, userId: string, p: Person) {
  const w = await getSetting('welcome');
  if (!w?.welcome.enabled || !w.welcome.text.trim()) return;
  const db = await getDb();
  const first = await db.insert(schema.welcomed).values({ userId }).onConflictDoNothing().returning({ id: schema.welcomed.userId });
  if (!first.length) return;
  await sendReply(ctx, userId, w.welcome, p);
  await log('welcome', { username: userId });
}

// ---- Lead capture ----------------------------------------------------------------------------

// Checked word by word with an anchored pattern, so a long or hostile message can't make it slow.
const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})*\.[a-z]{2,24}$/i;
export const findEmail = (text: string | undefined) => {
  for (const word of (text ?? '').slice(0, 2000).split(/[\s,;:<>()"'\[\]]+/)) {
    const w = word.replace(/^[.]+|[.!?]+$/g, '');
    if (w.length <= 254 && EMAIL.test(w)) return w.toLowerCase();
  }
  return null;
};

async function hasLead(autoId: string, userId: string) {
  const db = await getDb();
  const rows = await db.select({ id: schema.leads.id }).from(schema.leads)
    .where(and(eq(schema.leads.automationId, autoId), eq(schema.leads.userId, userId))).limit(1);
  return rows.length > 0;
}

async function saveLead(a: Automation, p: Person, email: string) {
  const db = await getDb();
  await db
    .insert(schema.leads)
    .values({ automationId: a.id, automation: a.name, userId: p.id, username: p.username ?? null, email, mediaId: p.mediaId ?? null })
    .onConflictDoUpdate({ target: [schema.leads.automationId, schema.leads.userId], set: { email, createdAt: new Date() } });
  await log('lead', { automation: a.name, username: p.username || p.id, mediaId: p.mediaId, detail: email });
}

const emailAskText = (a: Automation, p: Person) =>
  fill(a.leadCapture?.text || 'Almost there {username}! Reply with your email address and I’ll send the link right away 📩', p);

/** True when the link has to wait for an email address first. */
const needsEmail = async (a: Automation, p: Person) => !!a.leadCapture?.enabled && !(await hasLead(a.id, p.id));

async function askForEmail(a: Automation, p: Person, send: (m: ig.Message) => Promise<unknown>) {
  await send({ text: emailAskText(a, p) });
  await setPending(p.id, a.id, 'email', p.mediaId, p.username);
  await log('email_ask', { automation: a.name, username: p.username || p.id, mediaId: p.mediaId });
}

async function getPending(userId: string) {
  const db = await getDb();
  const rows = await db.select().from(schema.pending).where(eq(schema.pending.userId, userId)).limit(1);
  const p = rows[0];
  return p && Date.now() - p.createdAt.getTime() < 7 * DAY ? p : null;
}

// ---- Text helpers ------------------------------------------------------------------------

const norm = (s: string | undefined) => (s || '').toLowerCase().normalize('NFKC').trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function matchesText(a: Pick<Automation, 'trigger'>, text: string | undefined): boolean {
  if (a.trigger.match !== 'keywords') return true;
  const n = norm(text);
  return a.trigger.keywords.some((k) => {
    const kk = norm(k);
    // Whole-word match so "link" doesn't fire on "linkedin". Works with emoji too.
    return !!kk && new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(kk)}($|[^\\p{L}\\p{N}])`, 'u').test(n);
  });
}

const fill = (tpl: string, p: Person) =>
  tpl.replaceAll('{username}', p.username ? '@' + p.username : 'there').replaceAll('{name}', p.name || p.username || 'there');

const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

/** Try a button message; if Instagram rejects it, send plain text instead. */
async function sendRich(send: (m: ig.Message) => Promise<unknown>, rich: ig.Message, plain: string) {
  try {
    return await send(rich);
  } catch (e) {
    console.warn('Button message rejected, sending text instead:', (e as Error).message);
    return await send({ text: plain.slice(0, 1000) });
  }
}

// ---- Messages ------------------------------------------------------------------------------

function openingMessage(a: Automation, p: Person) {
  const text = fill(a.opening.text || 'Hey {username}! Tap below and I’ll send you the link 👇', p);
  return {
    rich: ig.buttonTemplate(text, [ig.postbackButton(a.opening.button || 'Send me the link', `GO|${a.id}`)]),
    plain: `${text}\n\nReply with any message and I’ll send it over.`,
  };
}

function followMessage(ctx: Ctx, a: Automation, p: Person) {
  const text = fill(a.followGate.text || 'Looks like you’re not following me yet 👀 Follow, then tap the button and I’ll send the link right away.', p);
  return {
    rich: ig.buttonTemplate(text, [
      ig.urlButton('Visit profile', `https://www.instagram.com/${ctx.me.username}/`),
      ig.postbackButton(a.followGate.button || 'I’m following ✅', `CHK|${a.id}`),
    ]),
    plain: `${text}\n\nReply "done" once you follow.`,
  };
}

function finalMessage(ctx: Ctx, a: Automation, p: Person) {
  // ?m= ties the click to the post they commented on (for per-post stats).
  const url = `${ctx.baseUrl}/r/${a.id}${p.mediaId ? `?m=${encodeURIComponent(p.mediaId)}` : ''}`;
  const text = fill(a.final.text || 'Here’s your link 👇', p);
  return { rich: ig.buttonTemplate(text, [ig.urlButton(a.final.button || 'Open link', url)]), plain: `${text}\n\n${url}` };
}

// ---- Delivery --------------------------------------------------------------------------------

async function markDelivered(a: Automation, p: Person) {
  const db = await getDb();
  await db
    .insert(schema.deliveries)
    .values({ automationId: a.id, userId: p.id })
    .onConflictDoUpdate({ target: [schema.deliveries.automationId, schema.deliveries.userId], set: { sentAt: new Date() } });
  await db.delete(schema.pending).where(eq(schema.pending.userId, p.id));
  await bump(a.id, 'linksSent');
  await log('link_sent', { automation: a.name, username: p.username || p.id, mediaId: p.mediaId });
}

/** Follow check (if enabled), then the link, as normal DMs. */
async function deliver(ctx: Ctx, a: Automation, p: Person) {
  if (a.followGate.enabled) {
    let follows = true;
    try {
      const prof = await ig.getUserProfile(ctx.conn, p.id);
      follows = !!prof.is_user_follow_business;
      p.username ||= prof.username;
      p.name ||= prof.name;
    } catch (e) {
      // Fail open: better to send the link than to strand the person.
      await log('error', { automation: a.name, username: p.username || p.id, mediaId: p.mediaId, detail: 'Follow check failed: ' + (e as Error).message });
    }
    if (!follows) {
      const m = followMessage(ctx, a, p);
      await sendRich((msg) => ig.sendMessage(ctx.conn, p.id, msg), m.rich, m.plain);
      await setPending(p.id, a.id, 'follow', p.mediaId, p.username);
      await bump(a.id, 'followAsks');
      await log('follow_ask', { automation: a.name, username: p.username || p.id, mediaId: p.mediaId });
      return;
    }
  }
  if (await needsEmail(a, p)) return askForEmail(a, p, (msg) => ig.sendMessage(ctx.conn, p.id, msg));
  const m = finalMessage(ctx, a, p);
  await sendRich((msg) => ig.sendMessage(ctx.conn, p.id, msg), m.rich, m.plain);
  await markDelivered(a, p);
}

// ---- Webhook handlers -------------------------------------------------------------------------

interface CommentValue {
  id?: string;
  text?: string;
  from?: { id: string; username?: string };
  media?: { id?: string };
}

const isSelf = (ctx: Ctx, id?: string, username?: string) =>
  (!!id && (id === ctx.me.igUserId || id === ctx.me.appScopedId)) || (!!username && username === ctx.me.username);

async function handleComment(ctx: Ctx, v: CommentValue) {
  if (!v.id || !v.from) return;
  const p: Person = { id: v.from.id, username: v.from.username, mediaId: v.media?.id };
  if (isSelf(ctx, p.id, p.username)) return; // never answer our own replies
  if (!(await firstTime('c:' + v.id))) return; // Meta retries webhooks

  const a = ctx.automations.find(
    (x) =>
      x.enabled &&
      x.trigger.type === 'comment' &&
      (x.trigger.posts !== 'selected' || x.trigger.mediaIds.includes(v.media?.id ?? '')) &&
      matchesText(x, v.text)
  );
  if (!a) return log('no_match', { username: p.username, mediaId: p.mediaId, detail: v.text });

  await bump(a.id, 'triggered');
  await log('comment', { automation: a.name, username: p.username, mediaId: p.mediaId, detail: v.text });

  if (a.oncePerUser && (await alreadyDelivered(a.id, p.id))) {
    return log('skipped', { automation: a.name, username: p.username, mediaId: p.mediaId, detail: 'Already sent the link to this person' });
  }

  if (a.publicReply.enabled && a.publicReply.texts.length) {
    try {
      await ig.replyToComment(ctx.conn, v.id, fill(pick(a.publicReply.texts), p));
      await log('public_reply', { automation: a.name, username: p.username, mediaId: p.mediaId });
    } catch (e) {
      await log('error', { automation: a.name, username: p.username, mediaId: p.mediaId, detail: 'Public reply failed: ' + (e as Error).message });
    }
  }

  try {
    const send = (msg: ig.Message) => ig.privateReply(ctx.conn, v.id!, msg);
    if (a.opening.enabled) {
      const m = openingMessage(a, p);
      await sendRich(send, m.rich, m.plain);
      await setPending(p.id, a.id, 'opening', p.mediaId, p.username);
      await log('opening_sent', { automation: a.name, username: p.username, mediaId: p.mediaId });
    } else if (await needsEmail(a, p)) {
      await askForEmail(a, p, send);
    } else {
      const m = finalMessage(ctx, a, p);
      await sendRich(send, m.rich, m.plain);
      await markDelivered(a, p);
    }
  } catch (e) {
    await log('error', { automation: a.name, username: p.username, mediaId: p.mediaId, detail: 'DM failed: ' + (e as Error).message });
  }
}

interface MessagingEvent {
  sender?: { id: string };
  message?: { mid?: string; text?: string; is_echo?: boolean; is_deleted?: boolean; quick_reply?: { payload?: string }; reply_to?: { story?: unknown } };
  postback?: { mid?: string; payload?: string };
}

async function handleMessaging(ctx: Ctx, ev: MessagingEvent) {
  if (ev.message?.is_echo || ev.message?.is_deleted) return;
  const senderId = ev.sender?.id;
  if (!senderId || isSelf(ctx, senderId)) return;
  const mid = ev.message?.mid || ev.postback?.mid;
  if (mid && !(await firstTime('m:' + mid))) return;

  const p: Person = { id: senderId };
  try {
    // 1) Button taps: "Send me the link" / "I'm following ✅"
    const pend = await getPending(senderId);
    p.mediaId = pend?.mediaId ?? undefined;
    p.username = pend?.username ?? undefined;
    const payload = ev.postback?.payload || ev.message?.quick_reply?.payload;
    if (payload && /^IB\|\d$/.test(payload)) {
      const w = await getSetting('welcome');
      const ib = w?.iceBreakers[Number(payload.slice(3))];
      if (ib) {
        await sendReply(ctx, senderId, ib, p);
        await log('ice_breaker', { username: senderId, detail: ib.question });
      }
      return;
    }
    if (payload && /^(GO|CHK)\|/.test(payload)) {
      const a = ctx.automations.find((x) => x.id === payload.split('|')[1]);
      if (a?.enabled) await deliver(ctx, a, p);
      return;
    }
    if (!ev.message) return;

    // 2) They typed a reply instead of tapping the button → continue their flow.
    const pendingAuto = pend && ctx.automations.find((x) => x.id === pend.automationId && x.enabled);
    if (pendingAuto && pend.stage === 'email') {
      const email = findEmail(ev.message.text);
      if (!email) {
        await ig.sendMessage(ctx.conn, senderId, { text: 'Hmm, that doesn’t look like an email address. Reply with just your email (like name@example.com) and I’ll send the link 🙂' });
        return;
      }
      await saveLead(pendingAuto, p, email);
      return await deliver(ctx, pendingAuto, p);
    }
    if (pendingAuto) return await deliver(ctx, pendingAuto, p);

    // 3) DM-keyword and story-reply automations.
    const isStoryReply = !!ev.message.reply_to?.story;
    const a = ctx.automations.find(
      (x) => x.enabled && ((x.trigger.type === 'story_reply' && isStoryReply) || x.trigger.type === 'dm') && matchesText(x, ev.message!.text)
    );
    if (!a) return welcomeOnce(ctx, senderId, p);

    await bump(a.id, 'triggered');
    await log(isStoryReply ? 'story_reply' : 'dm', { automation: a.name, username: senderId, detail: ev.message.text });
    if (a.oncePerUser && (await alreadyDelivered(a.id, senderId))) {
      return await log('skipped', { automation: a.name, username: senderId, detail: 'Already sent the link to this person' });
    }
    if (a.opening.enabled) {
      const m = openingMessage(a, p);
      await sendRich((msg) => ig.sendMessage(ctx.conn, senderId, msg), m.rich, m.plain);
      await setPending(senderId, a.id, 'opening');
      await log('opening_sent', { automation: a.name, username: senderId });
    } else {
      await deliver(ctx, a, p); // their DM already opened the messaging window
    }
  } catch (e) {
    await log('error', { username: senderId, detail: 'DM failed: ' + (e as Error).message });
  }
}

interface WebhookBody {
  object?: string;
  entry?: { changes?: { field?: string; value?: CommentValue }[]; messaging?: MessagingEvent[] }[];
}

/** Process one verified webhook delivery. Runs after the 200 response has been sent. */
export async function processWebhook(body: WebhookBody, baseUrl: string) {
  if (body.object !== 'instagram') return;
  await updateSetting('webhook', { lastEventAt: new Date().toISOString() });

  const me = await getSetting('instagram');
  if (!me) return;
  const ctx: Ctx = { me, conn: connectionFrom(me), baseUrl, automations: await listAutomations() };

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if ((change.field === 'comments' || change.field === 'live_comments') && change.value) {
        await handleComment(ctx, change.value);
      }
    }
    for (const ev of entry.messaging ?? []) await handleMessaging(ctx, ev);
  }
}

// ---- Housekeeping ----------------------------------------------------------------------------------

/** Refresh an Instagram-login token when it's more than 5 days old (it expires after 60). Unified login tokens don't expire. */
export async function maybeRefreshToken(force = false) {
  const me = await getSetting('instagram');
  const token = await getAccessToken();
  if (!me || !token || ig.loginFor(token) === 'unified') return;
  if (!force && Date.now() - new Date(me.tokenRefreshedAt).getTime() < 5 * DAY) return;
  try {
    const r = await ig.refreshToken(token);
    const { encrypt } = await import('./crypto');
    await setSetting('instagram', { ...me, tokenEnc: encrypt(r.access_token), tokenRefreshedAt: new Date().toISOString() });
    await log('token_refreshed');
  } catch (e) {
    await log('error', { detail: 'Token refresh failed: ' + (e as Error).message + ' (reconnect in Settings)' });
  }
}

export async function prune() {
  const db = await getDb();
  const week = new Date(Date.now() - 8 * DAY);
  await db.delete(schema.processedEvents).where(lt(schema.processedEvents.createdAt, week));
  await db.delete(schema.pending).where(lt(schema.pending.createdAt, week));
  await db.delete(schema.logs).where(lt(schema.logs.at, new Date(Date.now() - 90 * DAY)));
  await db.delete(schema.rateLimits).where(lt(schema.rateLimits.windowStart, new Date(Date.now() - DAY)));
}

/** Which live automation would answer this text? Used by the dashboard's test box. */
export async function preview(text: string) {
  const a = (await listAutomations()).find((x) => x.enabled && x.trigger.type === 'comment' && matchesText(x, text));
  return a ? { id: a.id, name: a.name } : null;
}
