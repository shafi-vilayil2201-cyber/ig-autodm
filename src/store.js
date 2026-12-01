// Tiny JSON-file database. Fine for one Instagram account and thousands of DMs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const empty = () => ({
  settings: {},      // accessToken, igUserId, username, tokenRefreshedAt
  automations: [],
  logs: [],          // newest first, capped
  sent: {},          // "automationId:userId" -> timestamp (link delivered)
  pending: {},       // userId -> { autoId, at } (opening DM sent, waiting for tap/reply)
  processed: {},     // commentId / message id -> timestamp (webhook de-duplication)
});

let db = empty();
let file;
let timer;

export function load() {
  const dir = path.resolve(process.env.DATA_DIR || 'data');
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, 'db.json');
  try {
    db = { ...empty(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    db = empty();
  }
  return db;
}

export const getDb = () => db;

export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 50);
}

export function flush() {
  if (!file) return;
  clearTimeout(timer);
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, file);
}

export function log(type, detail = {}) {
  db.logs.unshift({ at: new Date().toISOString(), type, ...detail });
  if (db.logs.length > 500) db.logs.length = 500;
  save();
}

export const newId = () => crypto.randomBytes(6).toString('hex');

// Drop de-dup / pending records older than 8 days so the file doesn't grow forever.
export function prune() {
  const cutoff = Date.now() - 8 * 24 * 3600 * 1000;
  for (const [k, t] of Object.entries(db.processed)) if (t < cutoff) delete db.processed[k];
  for (const [k, p] of Object.entries(db.pending)) if (p.at < cutoff) delete db.pending[k];
  save();
}
