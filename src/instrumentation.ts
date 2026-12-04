// Runs once when the server starts. On self-hosted servers (Docker, `npm start`) it publishes
// scheduled posts every minute. On Vercel, cron routes do this instead (see README → Scheduling).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.VERCEL || process.env.SCHEDULER_INTERVAL_SECONDS === '0') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  const every = Math.max(15, Number(process.env.SCHEDULER_INTERVAL_SECONDS) || 60) * 1000;
  const { runScheduler } = await import('./lib/scheduler');
  const timer = setInterval(() => {
    runScheduler().catch((e) => console.warn('Scheduler:', (e as Error).message));
  }, every);
  timer.unref?.();
}
