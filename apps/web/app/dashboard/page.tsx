import { redirect } from 'next/navigation';
import { createClient } from '../../lib/supabase-server';
import { asPostAuthClient, getPostAuthDestination } from '../../lib/authRedirect';
import DashboardClient from './DashboardClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function DashboardPage() {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  // Same completeness rules as /auth/callback and the login/signup handlers:
  // profiles row with native_language + target_language (or the signup
  // wizard's user_languages rows) -> dashboard, otherwise onboarding.
  const destination = await getPostAuthDestination(asPostAuthClient(supabase), user.id);
  if (destination !== '/dashboard') {
    redirect(destination);
  }

  return <DashboardClient />;
}
