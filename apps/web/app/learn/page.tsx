import { redirect } from 'next/navigation';
import { createClient } from '../../lib/supabase-server';
import { asPostAuthClient, getPostAuthDestination } from '../../lib/authRedirect';
import LearnTab from '../dashboard/components/LearnTab';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function LearnPage() {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  // Same completeness rules as /auth/callback and the login/signup handlers:
  const destination = await getPostAuthDestination(asPostAuthClient(supabase), user.id);
  if (destination !== '/dashboard') {
    redirect(destination);
  }

  // Fetch current user profile
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, username, display_name, bio, country_code, birth_date, visibility, membership, is_admin, avatar_url, native_language, target_language, learning_language')
    .eq('id', user.id)
    .single();

  if (!profile) {
    redirect('/onboarding');
  }

  // Fetch vocabulary
  const { data: vocabulary } = await supabase
    .from('saved_vocabulary')
    .select('id, language_code, term, translation, example_sentence, mastery_level, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  return <LearnTab currentUser={profile} vocabulary={vocabulary || []} onRefresh={async () => {}} onNotify={async () => {}} />;
}
