// Sample data for the public demo (PUBLIC_DEMO=1). Runs once per server start against the
// in-memory database. It goes through the real engine: comments, button taps and email replies are
// fed to processWebhook exactly as Instagram would send them, with every Instagram call faked.
import { getDb, schema } from './db';
import { encrypt, hashPassword, newId, randomToken } from './crypto';
import { bump, log, processWebhook } from './engine';
import { publicUrl } from './env';
import { setSetting } from './settings';
import { automationInput, splitInput, type AutomationInput } from './automations';

const FIRST = ['ananya', 'rahul', 'meera', 'arjun', 'sneha', 'kiran', 'devika', 'aditya', 'lekha', 'manu', 'riya', 'tanvi', 'sam', 'priyanka', 'hari', 'zoya', 'nikhil', 'farah', 'vivek', 'isha', 'kabir', 'naina', 'rohan', 'diya', 'yash', 'aisha', 'neel', 'tara', 'omar', 'jiya', 'dev', 'mira', 'karan', 'anu'];
const SUFFIX = ['.creates', '.codes', '.designs', '_fit', '.reads', '.builds', '.ai', '.writes', '_k', '.studio', '.lens', '.vlogs'];
const DOMAINS = ['gmail.com', 'outlook.com', 'icloud.com', 'yahoo.com', 'proton.me'];
const people = FIRST.map((f, i) => ({ id: `demo_u${i}`, username: f + SUFFIX[i % SUFFIX.length] }));

// Links point at example.com: the demo must never send visitors to someone's real site.
const LINK = (p: string) => `https://example.com/${p}`;

let n = 0;
const uid = () => `demo${++n}`;
const comment = (text: string, from: { id: string; username: string }, media: string) => ({
  object: 'instagram', entry: [{ id: '1', changes: [{ field: 'comments', value: { id: uid(), text, from, media: { id: media } } }] }],
});
const tap = (sender: string, payload: string) => ({ object: 'instagram', entry: [{ id: '1', messaging: [{ sender: { id: sender }, postback: { mid: uid(), payload } }] }] });
const dm = (sender: string, text: string) => ({ object: 'instagram', entry: [{ id: '1', messaging: [{ sender: { id: sender }, message: { mid: uid(), text } }] }] });

async function addAutomation(input: Partial<AutomationInput> & { name: string }) {
  const id = newId();
  const db = await getDb();
  await db.insert(schema.automations).values({ id, ...splitInput(automationInput.parse(input)) });
  return id;
}

export async function seedDemo() {
  const base = publicUrl();
  const send = (body: unknown) => processWebhook(body as Parameters<typeof processWebhook>[0], base);

  // A random password nobody knows: the demo needs no login, and this keeps /login and /setup closed.
  await setSetting('admin', { passwordHash: hashPassword(randomToken(32)), version: 1 });
  await setSetting('meta', { appSecretEnc: encrypt(randomToken(16)) });
  await setSetting('webhook', { verifyToken: randomToken(18), verifiedAt: new Date().toISOString() });
  await setSetting('instagram', {
    tokenEnc: encrypt('EAAdemo'), login: 'unified', igUserId: '17841400000000000', appScopedId: '1000',
    username: 'priya.builds', name: 'Priya · AI & productivity', tokenRefreshedAt: new Date().toISOString(),
  } as Parameters<typeof setSetting<'instagram'>>[1]);
  await setSetting('ai', { keyEnc: encrypt('sk-ant-demo'), model: 'claude-haiku-5-5' });

  const course = await addAutomation({
    name: 'Course waitlist', trigger: { type: 'comment', posts: 'all', mediaIds: [], match: 'keywords', keywords: ['course', 'waitlist'] },
    publicReply: { enabled: true, texts: ['Check your DMs {username} 🚀'] },
    opening: { enabled: true, text: 'Hey {username}! Tap below to join the waitlist 👇', button: 'Join waitlist' },
    followGate: { enabled: true, text: 'Follow me first so you don’t miss the launch 👀', button: 'I’m following ✅' },
    final: { text: 'You’re on the list {username} 🎉', button: 'See the course', url: LINK('course') },
  });
  const notion = await addAutomation({
    name: 'Notion second brain', trigger: { type: 'comment', posts: 'all', mediaIds: [], match: 'keywords', keywords: ['notion', 'template'] },
    publicReply: { enabled: true, texts: ['Sent! Check your DMs 📩', 'Just sent it over ✨'] },
    leadCapture: { enabled: true, text: 'Almost there {username}! Reply with your email and I’ll send the template 📩' },
    final: { text: 'Here’s your Notion second brain 🧠', button: 'Get template', url: LINK('notion') },
  });
  const tools = await addAutomation({
    name: 'Free AI toolkit', trigger: { type: 'comment', posts: 'all', mediaIds: [], match: 'keywords', keywords: ['tools', 'link'] },
    publicReply: { enabled: true, texts: ['Sent you a DM {username} 📩', 'Check your DMs! 🙌', 'Just sent it over 🔥'] },
    opening: { enabled: true, text: 'Hey {username}! Tap below and I’ll send you the toolkit 👇', button: 'Send it 🙌' },
    final: { text: 'Here’s my free AI toolkit {username} 🤖', button: 'Open toolkit', url: LINK('ai-toolkit') },
  });
  await addAutomation({
    name: 'Collab inquiries', enabled: false, trigger: { type: 'dm', posts: 'all', mediaIds: [], match: 'keywords', keywords: ['collab', 'partnership'] },
    final: { text: 'Thanks for reaching out! Here’s my media kit 💼', button: 'Media kit', url: LINK('media-kit') },
  });

  const clicks = async (id: string, name: string, media: string, count: number) => {
    for (let i = 0; i < count; i++) {
      await bump(id, 'clicks');
      await log('click', { automation: name, mediaId: media });
    }
  };

  // Free AI toolkit: most commenters tap the button, many click.
  const toolFans = people.slice(0, 31);
  for (const [i, p] of toolFans.entries()) await send(comment(i % 3 ? 'TOOLS 🙏' : 'tools', p, 'media_1'));
  for (const p of toolFans.slice(0, 24)) await send(tap(p.id, `GO|${tools}`));
  await clicks(tools, 'Free AI toolkit', 'media_1', 17);

  // Notion template: lead capture, people reply with their email.
  const notionFans = people.slice(5, 19);
  for (const p of notionFans) await send(comment('NOTION please', p, 'media_2'));
  for (const [i, p] of notionFans.slice(0, 11).entries()) {
    await send(dm(p.id, `${p.username.split(/[._]/)[0]}${i % 2 ? '.' + (2000 + i) : ''}@${DOMAINS[i % DOMAINS.length]}`));
  }
  await clicks(notion, 'Notion second brain', 'media_2', 8);

  // Course waitlist: follow gate.
  const courseFans = people.slice(20, 29);
  for (const p of courseFans) await send(comment('course 🚀', p, 'media_3'));
  for (const p of courseFans.slice(0, 7)) await send(tap(p.id, `GO|${course}`));
  await clicks(course, 'Course waitlist', 'media_3', 4);

  const db = await getDb();
  const at = (min: number) => new Date(Date.now() + min * 60000);
  await db.insert(schema.scheduledPosts).values([
    { id: newId(), kind: 'reel', mediaUrl: LINK('ai-tools.mp4'), caption: '3 AI tools that feel illegal to know 🤯\nComment TOOLS', publishAt: at(25), status: 'scheduled' },
    { id: newId(), kind: 'image', mediaUrl: LINK('desk.jpg'), caption: 'My 2026 desk setup ✨', publishAt: at(26 * 60), status: 'scheduled' },
    { id: newId(), kind: 'reel', mediaUrl: LINK('notion.mp4'), caption: 'Notion second brain v2 🧠\nComment NOTION', publishAt: at(3 * 24 * 60 + 90), status: 'scheduled' },
  ]);
  await setSetting('welcome', {
    welcome: { enabled: true, text: 'Hey {username}! 👋 Comment TOOLS on any reel and I’ll send you my free AI toolkit.' },
    iceBreakers: [
      { question: 'Where’s the free AI toolkit?', text: 'Right here 👇', button: 'Open toolkit', url: LINK('ai-toolkit') },
      { question: 'When does the course launch?', text: 'January! Join the waitlist to get early access 🚀', button: 'Join waitlist', url: LINK('course') },
    ],
    syncedAt: new Date().toISOString(),
  });
}
