import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { getDb, schema } from './db';

// Instagram limits: button titles 20 chars, button-template text 640 chars.
const text640 = z.string().max(640).default('');
const button = z.string().max(20).default('');

export const automationInput = z.object({
  name: z.string().trim().max(80).default('').transform((s) => s || 'Untitled automation'),
  enabled: z.boolean().default(true),
  trigger: z.object({
    type: z.enum(['comment', 'story_reply', 'dm']).default('comment'),
    posts: z.enum(['all', 'selected']).default('all'),
    mediaIds: z.array(z.string().max(64)).max(100).default([]),
    match: z.enum(['any', 'keywords']).default('any'),
    keywords: z.array(z.string().trim().max(60)).max(30).default([]).transform((k) => k.filter(Boolean)),
  }),
  publicReply: z
    .object({
      enabled: z.boolean().default(false),
      texts: z.array(z.string().max(300)).max(10).default([]).transform((t) => t.filter((x) => x.trim())),
    })
    .default({ enabled: false, texts: [] }),
  opening: z.object({ enabled: z.boolean().default(false), text: text640, button }).default({ enabled: false, text: '', button: '' }),
  followGate: z.object({ enabled: z.boolean().default(false), text: text640, button }).default({ enabled: false, text: '', button: '' }),
  // Ask for an email address in the DM before sending the link. Saved under Leads.
  leadCapture: z.object({ enabled: z.boolean().default(false), text: text640 }).default({ enabled: false, text: '' }),
  final: z.object({
    text: text640,
    button,
    url: z
      .string()
      .trim()
      .max(2000)
      .refine((u) => /^https?:\/\/[^\s]+$/i.test(u), 'The link must start with http:// or https://'),
  }),
  oncePerUser: z.boolean().default(true),
})
.superRefine((a, ctx) => {
  if (a.trigger.match === 'keywords' && a.trigger.keywords.length === 0) {
    ctx.addIssue({ code: 'custom', message: 'Add at least one keyword, or choose "Any text"' });
  }
  if (a.trigger.type === 'comment' && a.trigger.posts === 'selected' && a.trigger.mediaIds.length === 0) {
    ctx.addIssue({ code: 'custom', message: 'Pick at least one post, or choose "Any post or reel"' });
  }
})
.transform((a) => ({
  ...a,
  // The follow check only works after the person taps a button, so the follow gate needs the opening DM.
  opening: { ...a.opening, enabled: a.opening.enabled || a.followGate.enabled },
}));

export type AutomationInput = z.infer<typeof automationInput>;
export type AutomationConfig = Omit<AutomationInput, 'name' | 'enabled'>;

export interface Automation extends AutomationInput {
  id: string;
  stats: { triggered: number; linksSent: number; clicks: number; followAsks: number };
  createdAt: string;
}

type Row = typeof schema.automations.$inferSelect;

export const toAutomation = (r: Row): Automation => ({
  id: r.id,
  name: r.name,
  enabled: r.enabled,
  ...r.config,
  stats: { triggered: r.triggered, linksSent: r.linksSent, clicks: r.clicks, followAsks: r.followAsks },
  createdAt: r.createdAt.toISOString(),
});

export const splitInput = ({ name, enabled, ...config }: AutomationInput) => ({ name, enabled, config });

export function parseAutomation(body: unknown): AutomationInput {
  const r = automationInput.safeParse(body);
  if (!r.success) throw new ValidationError(r.error.issues[0]?.message || 'Invalid automation');
  return r.data;
}

export class ValidationError extends Error {}

export async function listAutomations(): Promise<Automation[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.automations).orderBy(desc(schema.automations.createdAt));
  return rows.map(toAutomation);
}

export async function getAutomation(id: string): Promise<Automation | null> {
  const db = await getDb();
  const rows = await db.select().from(schema.automations).where(eq(schema.automations.id, id)).limit(1);
  return rows[0] ? toAutomation(rows[0]) : null;
}
