// The automation engine: decides what to send when a comment / DM / button tap arrives.
//
// Flow for a comment (same as ManyChat / SuperProfile):
//   1. Someone comments on your post or reel.
//   2. (optional) Public reply under the comment: "Sent you a DM 📩"
//   3. Private reply DM. Either:
//        a) the link straight away, or
//        b) an opening message with a button ("Send me the link"). Tapping it opens
//           the 24h messaging window, which lets us check follow status and send more.
//   4. (optional) Follow gate: if they don't follow you, ask them to follow + tap "I followed".
//   5. Final DM with your message + link button.

import * as ig from './instagram.js';
import { getDb, save, log } from './store.js';

const DAY = 24 * 3600 * 1000;

// ---- Helpers ---------------------------------------------------------------

const norm = (s) => (s || '').toLowerCase().normalize('NFKC').trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function matchesText(auto, text) {
  const t = auto.trigger;
  if (t.match !== 'keywords') return true;
  const n = norm(text);
  return (t.keywords || []).some((k) => {
    const kk = norm(k);
    if (!kk) return false;
    // Whole-word match, so "link" doesn't fire on "linkedin". Works with emoji too.
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(kk)}($|[^\\p{L}\\p{N}])`, 'u').test(n);
  });
}

const fill = (tpl, user) =>
  (tpl || '')
    .replaceAll('{username}', user.username ? '@' + user.username : 'there')
    .replaceAll('{name}', user.name || user.username || 'there');

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function trackedUrl(auto) {
  const pub = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
  return pub ? `${pub}/r/${auto.id}` : auto.final.url;
}

// Try a rich (button) message; if Instagram rejects it, fall back to plain text.
async function sendRich(send, rich, plainText) {
  try {
    return await send(rich);
  } catch (e) {
    if (!plainText) throw e;
    console.warn('Button message rejected, sending text instead:', e.message);
    return await send({ text: plainText.slice(0, 1000) });
  }
}

const findAuto = (id) => getDb().automations.find((a) => a.id === id);
const isSelf = (id, username) => {
  const s = getDb().settings;
  return (id && (id === s.igUserId || id === s.appScopedId)) || (username && s.username && username === s.username);
};

// ---- Message builders ------------------------------------------------------

function openingMessage(auto, user) {
  const text = fill(auto.opening.text || 'Hey {username}! Tap below and I’ll send you the link 👇', user);
  const button = auto.opening.button || 'Send me the link';
  return {
    rich: ig.buttonTemplate(text, [ig.postbackButton(button, `GO|${auto.id}`)]),
    plain: `${text}\n\nReply with any message and I’ll send it over.`,
  };
}

function followMessage(auto, user) {
  const s = getDb().settings;
  const text = fill(auto.followGate.text || 'Looks like you’re not following me yet 👀 Follow, then tap the button and I’ll send the link right away.', user);
  const buttons = [];
  if (s.username) buttons.push(ig.urlButton('Visit profile', `https://www.instagram.com/${s.username}/`));
  buttons.push(ig.postbackButton(auto.followGate.button || 'I’m following ✅', `CHK|${auto.id}`));
  return { rich: ig.buttonTemplate(text, buttons), plain: `${text}\n\nReply "done" once you follow.` };
}

function finalMessage(auto, user) {
  const url = trackedUrl(auto);
  const text = fill(auto.final.text || 'Here’s your link 👇', user);
  return {
    rich: ig.buttonTemplate(text, [ig.urlButton(auto.final.button || 'Open link', url)]),
    plain: `${text}\n\n${url}`,
  };
}

// ---- Delivery ---------------------------------------------------------------

// Send the follow check (if enabled) and then the link, via normal DMs.
async function deliver(auto, user) {
  const db = getDb();
  const token = db.settings.accessToken;

  if (auto.followGate?.enabled) {
    let follows = true;
    try {
      const p = await ig.getUserProfile(token, user.id);
      follows = !!p.is_user_follow_business;
      user.username ||= p.username;
      user.name ||= p.name;
    } catch (e) {
      // Fail open: better to send the link than to strand the person.
      log('error', { automation: auto.name, user: user.username || user.id, message: 'Follow check failed: ' + e.message });
    }
    if (!follows) {
      const m = followMessage(auto, user);
      await sendRich((msg) => ig.sendMessage(token, user.id, msg), m.rich, m.plain);
      db.pending[user.id] = { autoId: auto.id, at: Date.now(), stage: 'follow' };
      auto.stats.followAsks++;
      log('follow_ask', { automation: auto.name, user: user.username || user.id });
      return;
    }
  }

  const m = finalMessage(auto, user);
  await sendRich((msg) => ig.sendMessage(token, user.id, msg), m.rich, m.plain);
  markDelivered(auto, user);
}

function markDelivered(auto, user) {
  const db = getDb();
  db.sent[`${auto.id}:${user.id}`] = Date.now();
  delete db.pending[user.id];
  auto.stats.linksSent++;
  log('link_sent', { automation: auto.name, user: user.username || user.id });
}

// ---- Webhook handlers --------------------------------------------------------

export async function handleComment(value) {
  const db = getDb();
  const token = db.settings.accessToken;
  if (!token || !value?.id || !value.from) return;

  const user = { id: value.from.id, username: value.from.username };
  if (isSelf(user.id, user.username)) return; // never reply to our own replies
  if (db.processed[value.id]) return; // Meta retries webhooks
  db.processed[value.id] = Date.now();

  const mediaId = value.media?.id;
  const auto = db.automations.find(
    (a) =>
      a.enabled &&
      a.trigger.type === 'comment' &&
      (a.trigger.posts !== 'selected' || (a.trigger.mediaIds || []).includes(mediaId)) &&
      matchesText(a, value.text)
  );
  if (!auto) {
    log('no_match', { user: user.username, text: value.text, mediaId });
    return;
  }

  auto.stats.triggered++;
  log('comment', { automation: auto.name, user: user.username, text: value.text });

  if (auto.oncePerUser && db.sent[`${auto.id}:${user.id}`]) {
    log('skipped', { automation: auto.name, user: user.username, message: 'Already sent the link to this person' });
    return;
  }

  const replies = (auto.publicReply?.texts || []).filter((t) => t.trim());
  if (auto.publicReply?.enabled && replies.length) {
    try {
      await ig.replyToComment(token, value.id, fill(pick(replies), user));
      log('public_reply', { automation: auto.name, user: user.username });
    } catch (e) {
      log('error', { automation: auto.name, user: user.username, message: 'Public reply failed: ' + e.message });
    }
  }

  try {
    const send = (msg) => ig.privateReply(token, value.id, msg);
    if (auto.opening?.enabled || auto.followGate?.enabled) {
      const m = openingMessage(auto, user);
      await sendRich(send, m.rich, m.plain);
      db.pending[user.id] = { autoId: auto.id, at: Date.now(), stage: 'opening' };
      log('opening_sent', { automation: auto.name, user: user.username });
    } else {
      const m = finalMessage(auto, user);
      await sendRich(send, m.rich, m.plain);
      markDelivered(auto, user);
    }
  } catch (e) {
    log('error', { automation: auto.name, user: user.username, message: 'DM failed: ' + e.message });
  }
  save();
}

// Handles one entry.messaging[] event: button taps, quick replies and plain DMs.
export async function handleMessaging(ev) {
  const db = getDb();
  const token = db.settings.accessToken;
  if (!token) return;
  if (ev.message?.is_echo || ev.message?.is_deleted) return;

  const senderId = ev.sender?.id;
  if (!senderId || isSelf(senderId)) return;

  const mid = ev.message?.mid || ev.postback?.mid;
  if (mid) {
    if (db.processed[mid]) return;
    db.processed[mid] = Date.now();
  }

  const user = { id: senderId };

  try {
    // 1) Button taps ("Send me the link" / "I'm following ✅")
    const payload = ev.postback?.payload || ev.message?.quick_reply?.payload;
    if (payload && /^(GO|CHK)\|/.test(payload)) {
      const auto = findAuto(payload.split('|')[1]);
      if (auto?.enabled) await deliver(auto, user);
      return;
    }
    if (!ev.message) return;

    // 2) They typed a reply instead of tapping the button → continue their flow.
    const p = db.pending[senderId];
    if (p && Date.now() - p.at < 7 * DAY) {
      const auto = findAuto(p.autoId);
      if (auto?.enabled) {
        await deliver(auto, user);
        return;
      }
    }

    // 3) DM-keyword and story-reply automations.
    const isStoryReply = !!ev.message.reply_to?.story;
    const text = ev.message.text || '';
    const auto = db.automations.find(
      (a) =>
        a.enabled &&
        ((a.trigger.type === 'story_reply' && isStoryReply) || a.trigger.type === 'dm') &&
        matchesText(a, text)
    );
    if (!auto) return;

    auto.stats.triggered++;
    log(isStoryReply ? 'story_reply' : 'dm', { automation: auto.name, user: senderId, text });
    if (auto.oncePerUser && db.sent[`${auto.id}:${senderId}`]) {
      log('skipped', { automation: auto.name, user: senderId, message: 'Already sent the link to this person' });
      return;
    }

    if (auto.opening?.enabled) {
      const m = openingMessage(auto, user);
      await sendRich((msg) => ig.sendMessage(token, senderId, msg), m.rich, m.plain);
      db.pending[senderId] = { autoId: auto.id, at: Date.now(), stage: 'opening' };
      log('opening_sent', { automation: auto.name, user: senderId });
    } else {
      await deliver(auto, user); // the DM itself opened the messaging window
    }
  } catch (e) {
    log('error', { user: senderId, message: 'DM failed: ' + e.message });
  } finally {
    save();
  }
}

// Which automation would fire for this text? Used by the dashboard's "Test" box.
export function preview({ type = 'comment', text = '', mediaId } = {}) {
  const auto = getDb().automations.find(
    (a) =>
      a.enabled &&
      (type === 'comment'
        ? a.trigger.type === 'comment' && (a.trigger.posts !== 'selected' || !mediaId || (a.trigger.mediaIds || []).includes(mediaId))
        : a.trigger.type === 'dm' || (type === 'story_reply' && a.trigger.type === 'story_reply')) &&
      matchesText(a, text)
  );
  return auto ? { id: auto.id, name: auto.name } : null;
}

// ---- Validation -------------------------------------------------------------

const str = (v, max) => String(v ?? '').slice(0, max);
const bool = (v) => v === true || v === 'true';

export function sanitize(input = {}, existing) {
  const t = input.trigger || {};
  const url = str(input.final?.url, 2000).trim();
  if (!/^https?:\/\//i.test(url)) throw new Error('The link must start with http:// or https://');
  const type = ['comment', 'story_reply', 'dm'].includes(t.type) ? t.type : 'comment';
  const keywords = (Array.isArray(t.keywords) ? t.keywords : String(t.keywords || '').split(','))
    .map((k) => str(k, 60).trim())
    .filter(Boolean)
    .slice(0, 30);
  const match = t.match === 'keywords' ? 'keywords' : 'any';
  if (match === 'keywords' && !keywords.length) throw new Error('Add at least one keyword, or choose "Any comment"');
  const followGate = bool(input.followGate?.enabled);

  return {
    id: existing?.id,
    name: str(input.name, 80).trim() || 'Untitled automation',
    enabled: input.enabled === undefined ? true : bool(input.enabled),
    trigger: {
      type,
      posts: t.posts === 'selected' ? 'selected' : 'all',
      mediaIds: (t.mediaIds || []).map((m) => str(m, 64)).slice(0, 100),
      match,
      keywords,
    },
    publicReply: {
      enabled: bool(input.publicReply?.enabled),
      texts: (input.publicReply?.texts || []).map((x) => str(x, 300)).filter((x) => x.trim()).slice(0, 10),
    },
    opening: {
      // the follow gate needs a button tap first (Instagram only lets us check follows after that)
      enabled: bool(input.opening?.enabled) || followGate,
      text: str(input.opening?.text, 640),
      button: str(input.opening?.button, 20),
    },
    followGate: {
      enabled: followGate,
      text: str(input.followGate?.text, 640),
      button: str(input.followGate?.button, 20),
    },
    final: {
      text: str(input.final?.text, 640),
      button: str(input.final?.button, 20),
      url,
    },
    oncePerUser: input.oncePerUser === undefined ? true : bool(input.oncePerUser),
    stats: existing?.stats || { triggered: 0, linksSent: 0, clicks: 0, followAsks: 0 },
    createdAt: existing?.createdAt || new Date().toISOString(),
  };
}
