import { getSetting, getWebhookSetting } from './settings';
import { listAutomations } from './automations';
import { isDryRun, isLocalUrl, publicUrl, isDemoLook, isPublicDemo } from './env';

export interface Status {
  publicUrl: string;
  publicUrlIsLocal: boolean;
  webhookUrl: string;
  privacyUrl: string;
  verifyToken: string;
  dryRun: boolean;
  demo: boolean;
  publicDemo: boolean;
  steps: {
    appSecret: boolean;
    webhookVerified: boolean;
    connected: boolean;
    eventReceived: boolean;
    automation: boolean;
  };
  account: null | { username: string; name?: string; picture?: string; login: 'instagram' | 'unified'; tokenRefreshedAt: string };
  cronEnabled: boolean;
  ai: null | { model: string };
}

export async function getStatus(headers: Headers): Promise<Status> {
  const [meta, ig, webhook, automations, ai] = await Promise.all([
    getSetting('meta'),
    getSetting('instagram'),
    getWebhookSetting(),
    listAutomations(),
    getSetting('ai'),
  ]);
  const base = publicUrl(headers);
  return {
    publicUrl: base,
    publicUrlIsLocal: isLocalUrl(base),
    webhookUrl: `${base}/api/webhook`,
    privacyUrl: `${base}/privacy`,
    verifyToken: webhook.verifyToken,
    dryRun: isDryRun(),
    demo: isDemoLook(),
    publicDemo: isPublicDemo(),
    steps: {
      appSecret: !!meta,
      webhookVerified: !!webhook.verifiedAt,
      connected: !!ig,
      eventReceived: !!webhook.lastEventAt,
      automation: automations.some((a) => a.enabled),
    },
    account: ig ? { username: ig.username, name: ig.name, picture: ig.picture, login: ig.login ?? 'instagram', tokenRefreshedAt: ig.tokenRefreshedAt } : null,
    cronEnabled: !!process.env.CRON_SECRET,
    ai: ai ? { model: ai.model } : null,
  };
}
