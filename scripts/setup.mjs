// Creates .env.local with a fresh SECRET_KEY. Safe to run again: it never overwrites an existing key.
import fs from 'node:fs';
import crypto from 'node:crypto';

const file = '.env.local';
let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';

if (/^SECRET_KEY=.{32,}$/m.test(text)) {
  console.log('✓ .env.local already has a SECRET_KEY. Nothing to do.');
} else {
  const key = crypto.randomBytes(32).toString('hex');
  text = text.replace(/^SECRET_KEY=.*$/m, '').trimEnd();
  text = `${text ? text + '\n' : ''}# Encrypts your tokens and signs logins. Keep it secret, keep it safe.\nSECRET_KEY=${key}\n`;
  fs.writeFileSync(file, text, { mode: 0o600 });
  console.log('✓ Created .env.local with a new SECRET_KEY.');
}

console.log(`
Next:
  npm run dev            then open http://localhost:3000
  The first page asks for your SECRET_KEY (it's in .env.local) and a password.

Instagram must reach your computer over https. In another terminal:
  ngrok http 3000        then add PUBLIC_URL=https://<your-ngrok-address> to .env.local and restart.
`);
