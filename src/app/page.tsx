import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { isLoggedIn } from '@/lib/auth';
import { hasSecretKey } from '@/lib/env';
import { getSetting } from '@/lib/settings';
import { getStatus } from '@/lib/status';
import { listAutomations } from '@/lib/automations';
import App from '@/components/App';
import MissingSecret from '@/components/MissingSecret';
import MissingDatabase from '@/components/MissingDatabase';
import { databaseProblem, demoReady } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function Home() {
  if (!hasSecretKey()) return <MissingSecret />;
  const dbError = await databaseProblem();
  if (dbError) return <MissingDatabase message={dbError} />;
  await demoReady();
  if (!(await getSetting('admin'))) redirect('/setup');
  if (!(await isLoggedIn())) redirect('/login');
  const [status, automations] = await Promise.all([getStatus(await headers()), listAutomations()]);
  return <App initialStatus={status} initialAutomations={automations} />;
}
