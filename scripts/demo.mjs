// Runs the public demo locally: no password, sample data, read-only, every Instagram call faked.
//   npm run build && npm run demo      → http://localhost:3005
// Deploy the same thing publicly with PUBLIC_DEMO=1 (see README → Public demo).
import { spawn } from 'node:child_process';
import fs from 'node:fs';

if (!fs.existsSync('.next/BUILD_ID')) {
  console.error('Run `npm run build` first.');
  process.exit(1);
}
const port = process.env.DEMO_PORT || '3005';
const env = { ...process.env, PUBLIC_DEMO: '1', NODE_ENV: 'production', SCHEDULER_INTERVAL_SECONDS: '0', PUBLIC_URL: `http://localhost:${port}` };
delete env.DATABASE_URL;
delete env.SECRET_KEY;
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', port], { env, stdio: 'inherit' });
console.log(`\n✨ Polichu demo: http://localhost:${port}  (sample data, read-only; Ctrl+C to stop)\n`);
process.on('SIGINT', () => { server.kill(); process.exit(0); });
