// A demo copy of Rizzbox with a fake Instagram account full of realistic sample data.
// Great for screenshots and for trying the dashboard without a Meta app.
//   npm run build && npm run demo
// Every number is produced by the real app: the script sends signed webhooks (comments,
// button taps, emails) and link clicks, exactly like Instagram would.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.DEMO_PORT || 3005);
const BASE = `http://localhost:${PORT}`;
const SECRET_KEY = crypto.randomBytes(32).toString('hex');
const APP_SECRET = crypto.randomBytes(16).toString('hex');
const PASSWORD = 'demo-' + crypto.randomBytes(4).toString('hex');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rizzbox-demo-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync('.next/BUILD_ID')) {
  console.error('Run `npm run build` first.');
  process.exit(1);
}

const env = {
  ...process.env, PORT: String(PORT), DRY_RUN: '1', DRY_RUN_DEMO: '1', DRY_RUN_USERNAME: process.env.DEMO_USERNAME || 'priya.builds',
  SECRET_KEY, PGLITE_DIR: dataDir, PUBLIC_URL: BASE, NODE_ENV: 'production', SCHEDULER_INTERVAL_SECONDS: '0',
};
delete env.DATABASE_URL;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env, stdio: ['ignore', 'pipe', 'inherit'] });
let ready = false;
server.stdout.on('data', (d) => { if (/Ready/.test(String(d))) ready = true; });
process.on('SIGINT', () => { server.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); process.exit(0); });

let cookie = '';
async function api(p, body, method = body !== undefined ? 'POST' : 'GET') {
  const r = await fetch(BASE + '/api' + p, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: BASE, cookie },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const set = r.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p}: ${JSON.stringify(data)}`);
  return data;
}
async function webhook(payload) {
  const raw = JSON.stringify(payload);
  const sig = 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(raw).digest('hex');
  await fetch(BASE + '/api/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig }, body: raw });
}
const comment = (id, text, from, media) => ({ object: 'instagram', entry: [{ id: '1', changes: [{ field: 'comments', value: { id, text, from, media: { id: media } } }] }] });
const tap = (sender, payload) => ({ object: 'instagram', entry: [{ id: '1', messaging: [{ sender: { id: sender }, postback: { mid: 'pb' + crypto.randomUUID(), payload } }] }] });
const dm = (sender, text) => ({ object: 'instagram', entry: [{ id: '1', messaging: [{ sender: { id: sender }, message: { mid: 'm' + crypto.randomUUID(), text } }] }] });

const FIRST = ['ananya', 'rahul', 'meera', 'arjun', 'sneha', 'kiran', 'devika', 'aditya', 'lekha', 'manu', 'riya', 'tanvi', 'sam', 'priyanka', 'hari', 'zoya', 'nikhil', 'farah', 'vivek', 'isha', 'kabir', 'naina', 'rohan', 'diya', 'yash', 'aisha', 'neel', 'tara', 'omar', 'jiya', 'dev', 'mira', 'karan', 'anu'];
const SUFFIX = ['.creates', '.codes', '.designs', '_fit', '.reads', '.builds', '.ai', '.writes', '_k', '.studio', '.lens', '.vlogs'];
const people = FIRST.map((f, i) => ({ id: `demo_u${i}`, username: f + SUFFIX[i % SUFFIX.length] }));
const DOMAINS = ['gmail.com', 'outlook.com', 'icloud.com', 'yahoo.com', 'proton.me'];

try {
  for (let i = 0; i < 150 && !ready; i++) await wait(100);
  await api('/auth/setup', { secret: SECRET_KEY, password: PASSWORD });
  await api('/meta', { appSecret: APP_SECRET });
  await api('/instagram/connect', { token: 'EAAdemoSystemUserToken' });
  await api('/ai', { apiKey: 'sk-ant-demo-key' });
  const { verifyToken } = await api('/status');
  await fetch(`${BASE}/api/webhook?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=ok`);

  const course = await api('/automations', {
    name: 'Course waitlist', trigger: { type: 'comment', posts: 'all', match: 'keywords', keywords: ['course', 'waitlist'] },
    publicReply: { enabled: true, texts: ['Check your DMs {username} 🚀'] },
    opening: { enabled: true, text: 'Hey {username}! Tap below to join the waitlist 👇', button: 'Join waitlist' },
    followGate: { enabled: true, text: 'Follow me first so you don’t miss the launch 👀', button: 'I’m following ✅' },
    final: { text: 'You’re on the list {username} 🎉', button: 'See the course', url: 'https://priya.site/course' },
  });
  const notion = await api('/automations', {
    name: 'Notion second brain', trigger: { type: 'comment', posts: 'all', match: 'keywords', keywords: ['notion', 'template'] },
    publicReply: { enabled: true, texts: ['Sent! Check your DMs 📩', 'Just sent it over ✨'] },
    leadCapture: { enabled: true, text: 'Almost there {username}! Reply with your email and I’ll send the template 📩' },
    final: { text: 'Here’s your Notion second brain 🧠', button: 'Get template', url: 'https://priya.site/notion' },
  });
  const tools = await api('/automations', {
    name: 'Free AI toolkit', trigger: { type: 'comment', posts: 'all', match: 'keywords', keywords: ['tools', 'link'] },
    publicReply: { enabled: true, texts: ['Sent you a DM {username} 📩', 'Check your DMs! 🙌', 'Just sent it over 🔥'] },
    opening: { enabled: true, text: 'Hey {username}! Tap below and I’ll send you the toolkit 👇', button: 'Send it 🙌' },
    final: { text: 'Here’s my free AI toolkit {username} 🤖', button: 'Open toolkit', url: 'https://priya.site/ai-toolkit' },
  });
  await api('/automations', {
    name: 'Collab inquiries', enabled: false, trigger: { type: 'dm', posts: 'all', match: 'keywords', keywords: ['collab', 'partnership'] },
    final: { text: 'Thanks for reaching out! Here’s my media kit 💼', button: 'Media kit', url: 'https://priya.site/media-kit' },
  });

  // Free AI toolkit: comments on the reel, most people tap the button, many click.
  const toolFans = people.slice(0, 31);
  for (const [i, p] of toolFans.entries()) await webhook(comment(`ct${i}`, i % 3 ? 'TOOLS 🙏' : 'tools', p, 'media_1'));
  await wait(1500);
  for (const p of toolFans.slice(0, 24)) await webhook(tap(p.id, `GO|${tools.id}`));
  await wait(1500);
  for (let i = 0; i < 17; i++) await fetch(`${BASE}/r/${tools.id}?m=media_1`, { redirect: 'manual' });

  // Notion template: lead capture, people reply with their email.
  const notionFans = people.slice(5, 19);
  for (const [i, p] of notionFans.entries()) await webhook(comment(`cn${i}`, 'NOTION please', p, 'media_2'));
  await wait(1500);
  for (const [i, p] of notionFans.slice(0, 11).entries()) {
    await webhook(dm(p.id, `${p.username.split(/[._]/)[0]}${i % 2 ? '.' + (2000 + i) : ''}@${DOMAINS[i % DOMAINS.length]}`));
  }
  await wait(1500);
  for (let i = 0; i < 8; i++) await fetch(`${BASE}/r/${notion.id}?m=media_2`, { redirect: 'manual' });

  // Course waitlist: follow gate.
  const courseFans = people.slice(20, 29);
  for (const [i, p] of courseFans.entries()) await webhook(comment(`cc${i}`, 'course 🚀', p, 'media_3'));
  await wait(1500);
  for (const p of courseFans.slice(0, 7)) await webhook(tap(p.id, `GO|${course.id}`));
  await wait(1500);
  for (let i = 0; i < 4; i++) await fetch(`${BASE}/r/${course.id}?m=media_3`, { redirect: 'manual' });

  // Scheduled posts, welcome message and ice breakers.
  const at = (min) => new Date(Date.now() + min * 60000).toISOString();
  await api('/schedule', { kind: 'reel', mediaUrl: 'https://cdn.example.com/ai-tools.mp4', caption: '3 AI tools that feel illegal to know 🤯\nComment TOOLS', publishAt: at(25) });
  await api('/schedule', { kind: 'image', mediaUrl: 'https://cdn.example.com/desk.jpg', caption: 'My 2026 desk setup ✨', publishAt: at(26 * 60) });
  await api('/schedule', { kind: 'reel', mediaUrl: 'https://cdn.example.com/notion.mp4', caption: 'Notion second brain v2 🧠\nComment NOTION', publishAt: at(3 * 24 * 60 + 90) });
  await api('/welcome', {
    welcome: { enabled: true, text: 'Hey {username}! 👋 Comment TOOLS on any reel and I’ll send you my free AI toolkit.' },
    iceBreakers: [
      { question: 'Where’s the free AI toolkit?', text: 'Right here 👇', button: 'Open toolkit', url: 'https://priya.site/ai-toolkit' },
      { question: 'When does the course launch?', text: 'January! Join the waitlist to get early access 🚀', button: 'Join waitlist', url: 'https://priya.site/course' },
    ],
  });
  await wait(1000);

  if (process.env.DEMO_COOKIE_FILE) fs.writeFileSync(process.env.DEMO_COOKIE_FILE, cookie);
  console.log(`\n✨ Rizzbox demo is ready: ${BASE}\n   Password: ${PASSWORD}\n   (fake Instagram, nothing is sent anywhere; Ctrl+C to stop)\n`);
} catch (e) {
  console.error('Demo setup failed:', e.message);
  server.kill();
  process.exit(1);
}
