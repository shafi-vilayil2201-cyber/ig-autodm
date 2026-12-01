import crypto from 'node:crypto';
import { secretKey } from './env';

// Separate keys for separate jobs, all derived from SECRET_KEY.
const derive = (purpose: string) =>
  Buffer.from(crypto.hkdfSync('sha256', secretKey(), 'autodm', purpose, 32));

const b64u = (b: Buffer) => b.toString('base64url');
const fromB64u = (s: string) => Buffer.from(s, 'base64url');

// ---- Encryption at rest (AES-256-GCM) ------------------------------------------

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derive('encrypt-v1'), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', b64u(iv), b64u(cipher.getAuthTag()), b64u(ct)].join('.');
}

export function decrypt(box: string): string {
  const [v, iv, tag, ct] = box.split('.');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unrecognised encrypted value');
  const decipher = crypto.createDecipheriv('aes-256-gcm', derive('encrypt-v1'), fromB64u(iv));
  decipher.setAuthTag(fromB64u(tag));
  return Buffer.concat([decipher.update(fromB64u(ct)), decipher.final()]).toString('utf8');
}

// ---- Passwords (scrypt) -----------------------------------------------------------

const SCRYPT = { N: 16384, r: 8, p: 1 } as const;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password.normalize('NFKC'), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${b64u(salt)}$${b64u(hash)}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, N, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = fromB64u(hash);
  const got = crypto.scryptSync(password.normalize('NFKC'), fromB64u(salt), expected.length, {
    N: Number(N), r: Number(r), p: Number(p),
  });
  return crypto.timingSafeEqual(got, expected);
}

// ---- Signed tokens (sessions) --------------------------------------------------------

export function sign(payload: object): string {
  const body = b64u(Buffer.from(JSON.stringify(payload)));
  const mac = b64u(crypto.createHmac('sha256', derive('session-v1')).update(body).digest());
  return `${body}.${mac}`;
}

export function verifySigned<T>(token: string | undefined): T | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', derive('session-v1')).update(body).digest();
  const given = fromB64u(mac);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(fromB64u(body).toString('utf8')) as T;
  } catch {
    return null;
  }
}

// ---- Misc -------------------------------------------------------------------------------

export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');
export const newId = () => crypto.randomBytes(6).toString('hex');

export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Meta signs every webhook with the app secret: X-Hub-Signature-256: sha256=<hex>. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest();
  const given = Buffer.from(header.slice(7), 'hex');
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}
