// Central place for configuration read from environment variables.

export class ConfigError extends Error {}

export function secretKey(): string {
  const k = process.env.SECRET_KEY;
  if (!k || k.length < 32) {
    throw new ConfigError('SECRET_KEY is missing or shorter than 32 characters. Run `npm run setup` or set it in your host.');
  }
  return k;
}

export const hasSecretKey = () => (process.env.SECRET_KEY?.length ?? 0) >= 32;
export const isDryRun = () => process.env.DRY_RUN === '1';
export const graphVersion = () => process.env.GRAPH_VERSION || 'v23.0';
export const isProd = () => process.env.NODE_ENV === 'production';

const trimSlash = (s: string) => s.replace(/\/+$/, '');

/**
 * The public https address of this app, used for the webhook URL and tracked links.
 * PUBLIC_URL wins, then Vercel's production domain, then the incoming request.
 */
export function publicUrl(headers?: Headers): string {
  if (process.env.PUBLIC_URL) return trimSlash(process.env.PUBLIC_URL);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (headers) {
    const host = headers.get('x-forwarded-host') || headers.get('host');
    const proto = headers.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https');
    if (host) return `${proto.split(',')[0]}://${host.split(',')[0]}`;
  }
  return 'http://localhost:3000';
}

export const isLocalUrl = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(url);
