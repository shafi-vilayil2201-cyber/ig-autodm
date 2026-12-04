import { redirect } from 'next/navigation';
import { isLoggedIn } from '@/lib/auth';
import { hasSecretKey, isPublicDemo } from '@/lib/env';
import { getSetting } from '@/lib/settings';
import AuthForm from '@/components/AuthForm';
import MissingSecret from '@/components/MissingSecret';
import MissingDatabase from '@/components/MissingDatabase';
import { databaseProblem } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (isPublicDemo()) redirect('/');
  if (!hasSecretKey()) return <MissingSecret />;
  const dbError = await databaseProblem();
  if (dbError) return <MissingDatabase message={dbError} />;
  if (!(await getSetting('admin'))) redirect('/setup');
  if (await isLoggedIn()) redirect('/');
  return <AuthForm mode="login" />;
}
