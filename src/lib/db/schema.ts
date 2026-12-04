import { pgTable, text, boolean, integer, jsonb, timestamp, serial, primaryKey, index, uniqueIndex } from 'drizzle-orm/pg-core';
import type { AutomationConfig } from '../automations';

const ts = (name: string) => timestamp(name, { withTimezone: true }).defaultNow().notNull();

/** Key/value settings: admin password hash, encrypted tokens, webhook state. */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: ts('updated_at'),
});

export const automations = pgTable('automations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  config: jsonb('config').$type<AutomationConfig>().notNull(),
  triggered: integer('triggered').notNull().default(0),
  linksSent: integer('links_sent').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  followAsks: integer('follow_asks').notNull().default(0),
  createdAt: ts('created_at'),
  updatedAt: ts('updated_at'),
});

/** Who already received the link from which automation ("once per person"). */
export const deliveries = pgTable(
  'deliveries',
  {
    automationId: text('automation_id').notNull(),
    userId: text('user_id').notNull(),
    sentAt: ts('sent_at'),
  },
  (t) => [primaryKey({ columns: [t.automationId, t.userId] })]
);

/** People who got the opening DM and haven't received the link yet. */
export const pending = pgTable('pending', {
  userId: text('user_id').primaryKey(),
  automationId: text('automation_id').notNull(),
  stage: text('stage').notNull(),
  mediaId: text('media_id'), // the post they commented on, so later DMs and clicks count for it
  username: text('username'), // DM webhooks don't include it, so keep the one from their comment
  createdAt: ts('created_at'),
});

/** Webhook de-duplication (Meta retries deliveries). */
export const processedEvents = pgTable('processed_events', {
  id: text('id').primaryKey(),
  createdAt: ts('created_at'),
});

export const logs = pgTable(
  'logs',
  {
    id: serial('id').primaryKey(),
    at: ts('at'),
    type: text('type').notNull(),
    automation: text('automation'),
    username: text('username'),
    detail: text('detail'),
    mediaId: text('media_id'), // the post this event belongs to (comment flows only)
  },
  (t) => [index('logs_at_idx').on(t.at), index('logs_media_idx').on(t.mediaId)]
);

/** Category of each comment, so it is sorted (and paid for, with AI) only once. */
export const commentLabels = pgTable('comment_labels', {
  commentId: text('comment_id').primaryKey(),
  mediaId: text('media_id').notNull(),
  category: text('category').notNull(),
  source: text('source').notNull(), // 'rule' | 'ai'
  createdAt: ts('created_at'),
});

/** AI summary of what people ask under a post, cached until there are new comments. */
export const postSummaries = pgTable('post_summaries', {
  mediaId: text('media_id').primaryKey(),
  summary: jsonb('summary').notNull(),
  commentCount: integer('comment_count').notNull(),
  createdAt: ts('created_at'),
});

/** Email addresses people sent in DMs to get a link (lead capture). One per person per automation. */
export const leads = pgTable(
  'leads',
  {
    id: serial('id').primaryKey(),
    automationId: text('automation_id').notNull(),
    automation: text('automation').notNull(),
    userId: text('user_id').notNull(),
    username: text('username'),
    email: text('email').notNull(),
    mediaId: text('media_id'),
    createdAt: ts('created_at'),
  },
  (t) => [uniqueIndex('leads_person_idx').on(t.automationId, t.userId)]
);

/** Posts and reels scheduled from the dashboard. */
export const scheduledPosts = pgTable(
  'scheduled_posts',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(), // 'image' | 'reel'
    mediaUrl: text('media_url').notNull(),
    caption: text('caption').notNull(),
    publishAt: timestamp('publish_at', { withTimezone: true }).notNull(),
    status: text('status').notNull(), // 'scheduled' | 'processing' | 'published' | 'failed'
    containerId: text('container_id'),
    igMediaId: text('ig_media_id'),
    permalink: text('permalink'),
    error: text('error'),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: ts('created_at'),
    updatedAt: ts('updated_at'),
  },
  (t) => [index('scheduled_due_idx').on(t.status, t.publishAt)]
);

/** People who already got the welcome message. */
export const welcomed = pgTable('welcomed', {
  userId: text('user_id').primaryKey(),
  at: ts('at'),
});

export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  windowStart: ts('window_start'),
});

/**
 * Creates the tables if they don't exist. Runs once per server start, so there is
 * no separate migration step to forget. Keep in sync with the tables above.
 */
export const BOOTSTRAP_SQL = `
BEGIN;
SELECT pg_advisory_xact_lock(727274);
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS automations (
  id text PRIMARY KEY,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  config jsonb NOT NULL,
  triggered integer NOT NULL DEFAULT 0,
  links_sent integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,
  follow_asks integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS deliveries (
  automation_id text NOT NULL,
  user_id text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (automation_id, user_id)
);
CREATE TABLE IF NOT EXISTS pending (
  user_id text PRIMARY KEY,
  automation_id text NOT NULL,
  stage text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS processed_events (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS logs (
  id serial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  type text NOT NULL,
  automation text,
  username text,
  detail text
);
CREATE INDEX IF NOT EXISTS logs_at_idx ON logs (at);
ALTER TABLE logs ADD COLUMN IF NOT EXISTS media_id text;
CREATE INDEX IF NOT EXISTS logs_media_idx ON logs (media_id);
ALTER TABLE pending ADD COLUMN IF NOT EXISTS media_id text;
ALTER TABLE pending ADD COLUMN IF NOT EXISTS username text;
CREATE TABLE IF NOT EXISTS comment_labels (
  comment_id text PRIMARY KEY,
  media_id text NOT NULL,
  category text NOT NULL,
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS comment_labels_media_idx ON comment_labels (media_id);
CREATE TABLE IF NOT EXISTS post_summaries (
  media_id text PRIMARY KEY,
  summary jsonb NOT NULL,
  comment_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS leads (
  id serial PRIMARY KEY,
  automation_id text NOT NULL,
  automation text NOT NULL,
  user_id text NOT NULL,
  username text,
  email text NOT NULL,
  media_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS leads_person_idx ON leads (automation_id, user_id);
CREATE TABLE IF NOT EXISTS scheduled_posts (
  id text PRIMARY KEY,
  kind text NOT NULL,
  media_url text NOT NULL,
  caption text NOT NULL,
  publish_at timestamptz NOT NULL,
  status text NOT NULL,
  container_id text,
  ig_media_id text,
  permalink text,
  error text,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scheduled_due_idx ON scheduled_posts (status, publish_at);
CREATE TABLE IF NOT EXISTS welcomed (
  user_id text PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL,
  window_start timestamptz NOT NULL DEFAULT now()
);
COMMIT;
`;
