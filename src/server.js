import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

try { process.loadEnvFile(); } catch { /* no .env file: use real env vars */ }

const { load, getDb, save, flush, log, newId, prune } = await import('./store.js');
const ig = await import('./instagram.js');
const { handleComment, handleMessaging, sanitize, preview } = await import('./automation.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const publicUrl = () => (process.env.PUBLIC_URL || '').replace(/\/$/, '');

load();
const app = express();
app.disable('x-powered-by');

// Process webhook events one at a time so bursts on a viral post don't race each other.
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn).catch((e) => console.error('Handler error:', e)));

// ---------------------------------------------------------------------------
// Public routes (Meta + the people clicking your link)
// ---------------------------------------------------------------------------

// Meta calls this once when you save the webhook URL.
app.get('/webhook', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === process.env.VERIFY_TOKEN) {
    return res.status(200).send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});

app.post('/webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  const secret = process.env.APP_SECRET;
  if (secret) {
    const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(req.body).digest('hex');
    const got = req.get('x-hub-signature-256') || '';
    if (got.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
      console.warn('Webhook signature mismatch: check APP_SECRET is the *Instagram* app secret');
      return res.sendStatus(401);
    }
  }
  res.sendStatus(200); // answer fast; Meta retries slow webhooks

  let body;
  try { body = JSON.parse(req.body.toString('utf8')); } catch { return; }
  if (body.object !== 'instagram') return;

  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field === 'comments' || change.field === 'live_comments') {
        enqueue(() => handleComment(change.value));
      }
    }
    for (const ev of entry.messaging || []) enqueue(() => handleMessaging(ev));
  }
});

// Link-click tracking: the DM button points here, we count it and redirect.
app.get('/r/:id', (req, res) => {
  const auto = getDb().automations.find((a) => a.id === req.params.id);
  if (!auto) return res.status(404).send('Link not found');
  auto.stats.clicks++;
  save();
  res.redirect(302, auto.final.url);
});

// Meta requires a privacy policy URL before your app can go Live.
app.get('/privacy', (_req, res) => {
  const name = getDb().settings.username ? '@' + getDb().settings.username : 'this account';
  res.type('html').send(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<title>Privacy policy</title><body style="font:16px/1.6 system-ui;max-width:640px;margin:40px auto;padding:0 20px">
<h1>Privacy policy</h1>
<p>This tool is used by ${name} to automatically reply to Instagram comments and messages.</p>
<p>When you comment on or message ${name}, we process your Instagram-scoped user ID, username and the text you sent,
only to send you the reply you asked for. We store your ID and the time we messaged you so we don't message you twice.
We don't sell or share this data. Records are kept for at most 12 months.</p>
<p>To have your data deleted, send a direct message to ${name} saying "delete my data".</p>
</body>`);
});

app.get('/health', (_req, res) => res.json({ ok: true }));

// ---------------------------------------------------------------------------
// Dashboard (password protected)
// ---------------------------------------------------------------------------

function auth(req, res, next) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return next();
  const [, b64 = ''] = (req.get('authorization') || '').split(' ');
  const decoded = Buffer.from(b64, 'base64').toString();
  const given = decoded.slice(decoded.indexOf(':') + 1);
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(pw).digest();
  if (decoded.includes(':') && crypto.timingSafeEqual(a, b)) return next();
  res.set('WWW-Authenticate', 'Basic realm="AutoDM"').status(401).send('Password required');
}

app.use(['/api', '/'], auth);
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((e) => res.status(e instanceof ig.GraphError ? 502 : 400).json({ error: e.message }));

app.get('/api/status', (_req, res) => {
  const s = getDb().settings;
  res.json({
    connected: !!s.accessToken,
    username: s.username,
    name: s.name,
    picture: s.picture,
    igUserId: s.igUserId,
    tokenRefreshedAt: s.tokenRefreshedAt,
    publicUrl: publicUrl(),
    webhookUrl: publicUrl() ? publicUrl() + '/webhook' : null,
    privacyUrl: publicUrl() ? publicUrl() + '/privacy' : null,
    verifyToken: process.env.VERIFY_TOKEN ? 'set' : null,
    appSecretSet: !!process.env.APP_SECRET,
    passwordSet: !!process.env.ADMIN_PASSWORD,
    dryRun: process.env.DRY_RUN === '1',
  });
});

async function connect(token) {
  const me = await ig.getMe(token);
  Object.assign(getDb().settings, {
    accessToken: token,
    igUserId: me.user_id,
    appScopedId: me.id,
    username: me.username,
    name: me.name,
    picture: me.profile_picture_url,
    tokenRefreshedAt: new Date().toISOString(),
  });
  save();
  return me;
}

app.post('/api/connect', wrap(async (req, res) => {
  const token = String(req.body.token || '').trim();
  if (!token) throw new Error('Paste your access token');
  const me = await connect(token);
  let subscribed = true;
  try { await ig.subscribeWebhooks(token); } catch (e) { subscribed = e.message; }
  log('connected', { user: me.username });
  res.json({ ok: true, username: me.username, subscribed });
}));

app.post('/api/disconnect', (_req, res) => {
  getDb().settings = {};
  save();
  res.json({ ok: true });
});

app.post('/api/subscribe', wrap(async (_req, res) => {
  const token = getDb().settings.accessToken;
  if (!token) throw new Error('Connect your account first');
  res.json(await ig.subscribeWebhooks(token));
}));

app.get('/api/media', wrap(async (_req, res) => {
  const token = getDb().settings.accessToken;
  if (!token) return res.json({ data: [] });
  res.json(await ig.listMedia(token));
}));

app.get('/api/automations', (_req, res) => res.json(getDb().automations));

app.post('/api/automations', wrap(async (req, res) => {
  const a = sanitize(req.body);
  a.id = newId();
  getDb().automations.unshift(a);
  save();
  res.json(a);
}));

app.put('/api/automations/:id', wrap(async (req, res) => {
  const db = getDb();
  const i = db.automations.findIndex((a) => a.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  db.automations[i] = sanitize({ ...db.automations[i], ...req.body }, db.automations[i]);
  save();
  res.json(db.automations[i]);
}));

app.delete('/api/automations/:id', (req, res) => {
  const db = getDb();
  db.automations = db.automations.filter((a) => a.id !== req.params.id);
  save();
  res.json({ ok: true });
});

app.get('/api/logs', (_req, res) => res.json(getDb().logs.slice(0, 200)));
app.post('/api/preview', (req, res) => res.json({ match: preview(req.body || {}) }));

// ---------------------------------------------------------------------------
// Startup + housekeeping
// ---------------------------------------------------------------------------

async function refreshIfDue() {
  const s = getDb().settings;
  if (!s.accessToken) return;
  const age = Date.now() - new Date(s.tokenRefreshedAt || 0).getTime();
  if (age < 5 * 24 * 3600 * 1000) return;
  try {
    const r = await ig.refreshToken(s.accessToken);
    s.accessToken = r.access_token;
    s.tokenRefreshedAt = new Date().toISOString();
    save();
    log('token_refreshed');
  } catch (e) {
    log('error', { message: 'Token refresh failed: ' + e.message + ' (paste a new token in Settings)' });
  }
}

if (process.env.IG_ACCESS_TOKEN && !getDb().settings.accessToken) {
  connect(process.env.IG_ACCESS_TOKEN.trim())
    .then((me) => console.log(`Connected as @${me.username}`))
    .catch((e) => console.error('IG_ACCESS_TOKEN did not work:', e.message));
}
refreshIfDue();
setInterval(() => { refreshIfDue(); prune(); }, 6 * 3600 * 1000).unref();

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });

app.listen(PORT, () => {
  console.log(`AutoDM running → http://localhost:${PORT}`);
  if (publicUrl()) console.log(`Webhook URL     → ${publicUrl()}/webhook`);
  else console.log('Set PUBLIC_URL in .env once you have a public https address (tunnel or host).');
  if (!process.env.APP_SECRET) console.warn('APP_SECRET is not set: webhook signatures are NOT being checked.');
  if (process.env.DRY_RUN === '1') console.log('DRY_RUN=1: Instagram calls are faked.');
});
