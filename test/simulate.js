// End-to-end simulation with fake Instagram (DRY_RUN=1). Run: npm test
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const PORT = 3999;
const SECRET = 'test-secret';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'autodm-'));
const base = `http://localhost:${PORT}`;

const server = spawn(process.execPath, ['src/server.js'], {
  env: { ...process.env, PORT, DRY_RUN: '1', DATA_DIR: dataDir, APP_SECRET: SECRET, VERIFY_TOKEN: 'vt', PUBLIC_URL: 'https://example.test', ADMIN_PASSWORD: '', IG_ACCESS_TOKEN: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let out = '';
server.stdout.on('data', (d) => (out += d));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = () => out.split('\n').filter((l) => l.startsWith('[DRY_RUN]'));

async function api(p, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(base + '/api' + p, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return r.json();
}
async function webhook(payload, secret = SECRET) {
  const raw = JSON.stringify(payload);
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const r = await fetch(base + '/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig }, body: raw });
  await wait(150);
  return r.status;
}
const comment = (id, text, from = { id: 'u1', username: 'sarah' }, media = 'media_1') => ({
  object: 'instagram',
  entry: [{ id: '17841400000000000', time: Date.now(), changes: [{ field: 'comments', value: { id, text, from, media: { id: media, media_product_type: 'REELS' } } }] }],
});
const postback = (sender, payload) => ({
  object: 'instagram',
  entry: [{ id: '17841400000000000', time: Date.now(), messaging: [{ sender: { id: sender }, recipient: { id: '17841400000000000' }, timestamp: Date.now(), postback: { mid: 'pb' + Math.random(), title: 'x', payload } }] }],
});

try {
  for (let i = 0; i < 40 && !out.includes('running'); i++) await wait(100);

  // webhook verification handshake
  const v = await fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=abc123`);
  assert.equal(await v.text(), 'abc123', 'webhook verify');
  assert.equal((await fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=x`)).status, 403);

  // connect (fake) account
  const c = await api('/connect', { token: 'IGAAfake' });
  assert.equal(c.username, 'your_account');

  // bad signature is rejected
  assert.equal(await webhook(comment('c0', 'link'), 'wrong-secret'), 401, 'bad signature rejected');

  // automation 1: keyword "link", opening button + follow gate
  const a = await api('/automations', {
    name: 'Guide reel', trigger: { type: 'comment', posts: 'all', match: 'keywords', keywords: ['link', 'guide'] },
    publicReply: { enabled: true, texts: ['Sent you a DM {username} 📩'] },
    opening: { enabled: true, text: 'Hey {username}! Tap below 👇', button: 'Send me the link' },
    followGate: { enabled: true, text: 'Follow me first!', button: "I'm following ✅" },
    final: { text: 'Here you go {username}', button: 'Get the guide', url: 'https://mysite.com/guide' },
  });
  assert.ok(a.id);

  // keyword matching
  assert.equal((await api('/preview', { text: 'LINK please!' })).match?.id, a.id);
  assert.equal((await api('/preview', { text: 'on linkedin' })).match, null, 'whole-word match');

  // 1) comment → public reply + private reply with button
  let n = calls().length;
  await webhook(comment('c1', 'Link please 🙏'));
  let c1 = calls().slice(n).join('\n');
  assert.match(c1, /c1\/replies.*Sent you a DM @sarah/, 'public reply');
  assert.match(c1, /\/me\/messages.*"comment_id":"c1".*GO\|/, 'private reply with postback button');

  // duplicate webhook delivery is ignored
  n = calls().length;
  await webhook(comment('c1', 'Link please 🙏'));
  assert.equal(calls().length, n, 'dedupe');

  // own comment is ignored (no reply loops)
  await webhook(comment('c2', 'link', { id: '17841400000000000', username: 'your_account' }));
  assert.equal(calls().length, n, 'ignore self');

  // non-matching comment
  await webhook(comment('c3', 'nice video'));
  assert.equal(calls().length, n, 'no match');

  // 2) tap button, NOT following → follow ask
  server.kill(); // restart with DRY_FOLLOWS=0 to simulate a non-follower
} finally {
  server.kill();
}

// Second run, same data dir: user does not follow, then follows.
const run2 = async (follows) => {
  const s = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, PORT, DRY_RUN: '1', DATA_DIR: dataDir, APP_SECRET: SECRET, VERIFY_TOKEN: 'vt', PUBLIC_URL: 'https://example.test', DRY_FOLLOWS: follows ? '1' : '0', ADMIN_PASSWORD: '', IG_ACCESS_TOKEN: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  out = '';
  s.stdout.on('data', (d) => (out += d));
  for (let i = 0; i < 40 && !out.includes('running'); i++) await wait(100);
  return s;
};

const autos = JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).automations;
const id = autos[0].id;

let s = await run2(false);
try {
  await webhook(postback('u1', `GO|${id}`));
  const c = calls().join('\n');
  assert.match(c, /is_user_follow_business/, 'follow check');
  assert.match(c, /Follow me first!.*CHK\|/, 'follow ask sent');
  assert.doesNotMatch(c, /Get the guide/, 'link withheld');
} finally { s.kill(); }

s = await run2(true);
try {
  await webhook(postback('u1', `CHK|${id}`));
  const c = calls().join('\n');
  assert.match(c, /Here you go.*Get the guide.*https:\/\/example.test\/r\//, 'link sent with tracked url');

  // click tracking redirect
  const r = await fetch(`${base}/r/${id}`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), 'https://mysite.com/guide');
  const [a] = await api('/automations');
  assert.deepEqual(
    { triggered: a.stats.triggered, linksSent: a.stats.linksSent, clicks: a.stats.clicks, followAsks: a.stats.followAsks },
    { triggered: 1, linksSent: 1, clicks: 1, followAsks: 1 }
  );

  // once-per-user: same person comments again → skipped
  const n = calls().length;
  await webhook(comment('c9', 'guide'));
  assert.equal(calls().length, n, 'once per user');

  // automation 2: any comment, direct link (no button) on a specific post
  await api('/automations', {
    name: 'Preset post', trigger: { type: 'comment', posts: 'selected', mediaIds: ['media_2'], match: 'any' },
    publicReply: { enabled: false }, opening: { enabled: false }, followGate: { enabled: false },
    final: { text: 'Presets 👉', button: 'Download', url: 'https://mysite.com/presets' },
  });
  await webhook(comment('c10', 'wow', { id: 'u2', username: 'max' }, 'media_2'));
  const c2 = calls().slice(n).join('\n');
  assert.match(c2, /"comment_id":"c10".*Presets 👉.*Download/, 'direct link as private reply');
  assert.doesNotMatch(c2, /replies/, 'no public reply when disabled');

  console.log('\n✅ All simulation checks passed');
} finally {
  s.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
