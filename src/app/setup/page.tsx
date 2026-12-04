import { redirect } from 'next/navigation';
import { hasSecretKey, isPublicDemo } from '@/lib/env';
import { getSetting } from '@/lib/settings';
import AuthForm from '@/components/AuthForm';
import MissingSecret from '@/components/MissingSecret';
import MissingDatabase from '@/components/MissingDatabase';
import { databaseProblem } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function SetupPage() {
  if (isPublicDemo()) redirect('/');
  if (!hasSecretKey()) return <MissingSecret />;
  const dbError = await databaseProblem();
  if (dbError) return <MissingDatabase message={dbError} />;
  if (await getSetting('admin')) redirect('/login');
  return <AuthForm mode="setup" />;
}
