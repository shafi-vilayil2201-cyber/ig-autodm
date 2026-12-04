import { eq } from 'drizzle-orm';
import { getDb, schema } from './db';
import { decrypt, encrypt, randomToken } from './crypto';
import type { Conn, Login } from './instagram';

export interface AdminSetting {
  passwordHash: string;
  version: number; // bumped on password change → old sessions stop working
}

export interface InstagramSetting {
  tokenEnc: string;
  igUserId: string;
  appScopedId?: string;
  username: string;
  name?: string;
  picture?: string;
  accountType?: string;
  login?: Login; // missing on installs connected before Unified login support = 'instagram'
  tokenRefreshedAt: string;
}

export interface MetaSetting {
  appSecretEnc: string;
}

export interface WebhookSetting {
  verifyToken: string;
  verifiedAt?: string;   // Meta completed the verification handshake
  lastEventAt?: string;  // last webhook received
}

export interface Reply {
  text: string;
  button?: string; // optional link button
  url?: string;
}

export interface WelcomeSetting {
  welcome: Reply & { enabled: boolean }; // first DM from someone, when no automation answers it
  iceBreakers: (Reply & { question: string })[]; // up to 4 question buttons in new chats
  syncedAt?: string;
  syncError?: string;
}

export interface AiSetting {
  keyEnc: string; // Anthropic API key, encrypted
  model: string;
}

/** The creator's own notes (FAQ, products, prices, policies). The only facts AI reply drafts may use. */
export interface KnowledgeSetting {
  text: string;
  updatedAt: string;
}

interface SettingMap {
  knowledge: KnowledgeSetting;
  welcome: WelcomeSetting;
  ai: AiSetting;
  admin: AdminSetting;
  instagram: InstagramSetting;
  meta: MetaSetting;
  webhook: WebhookSetting;
}

export async function getSetting<K extends keyof SettingMap>(key: K): Promise<SettingMap[K] | null> {
  const db = await getDb();
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1);
  return (rows[0]?.value as SettingMap[K]) ?? null;
}

export async function setSetting<K extends keyof SettingMap>(key: K, value: SettingMap[K]): Promise<void> {
  const db = await getDb();
  await db
    .insert(schema.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value, updatedAt: new Date() } });
}

export async function deleteSetting(key: keyof SettingMap): Promise<void> {
  const db = await getDb();
  await db.delete(schema.settings).where(eq(schema.settings.key, key));
}

export async function updateSetting<K extends keyof SettingMap>(key: K, patch: Partial<SettingMap[K]>): Promise<void> {
  const cur = await getSetting(key);
  if (!cur) return;
  await setSetting(key, { ...cur, ...patch });
}

// ---- Convenience -------------------------------------------------------------------

export async function getWebhookSetting(): Promise<WebhookSetting> {
  let w = await getSetting('webhook');
  if (!w) {
    w = { verifyToken: randomToken(18) };
    await setSetting('webhook', w);
  }
  return w;
}

export async function getAccessToken(): Promise<string | null> {
  const ig = await getSetting('instagram');
  return ig ? decrypt(ig.tokenEnc) : null;
}

/** Everything an Instagram API call needs, or null when no account is connected. */
export async function getConnection(): Promise<Conn | null> {
  const ig = await getSetting('instagram');
  return ig ? connectionFrom(ig) : null;
}

export const connectionFrom = (ig: InstagramSetting): Conn => ({
  token: decrypt(ig.tokenEnc),
  login: ig.login ?? 'instagram',
  igId: ig.igUserId,
});

export async function getAiKey(): Promise<{ apiKey: string; model: string } | null> {
  const a = await getSetting('ai');
  return a ? { apiKey: decrypt(a.keyEnc), model: a.model } : null;
}

export async function getAppSecret(): Promise<string | null> {
  const m = await getSetting('meta');
  return m ? decrypt(m.appSecretEnc) : null;
}

export async function saveAppSecret(secret: string): Promise<void> {
  await setSetting('meta', { appSecretEnc: encrypt(secret) });
}
