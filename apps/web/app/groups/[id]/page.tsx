import { redirect } from 'next/navigation';
import { createClient } from '../../../lib/supabase-server';
import { asPostAuthClient, getPostAuthDestination } from '../../../lib/authRedirect';
import GroupDetailClient from './GroupDetailClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function GroupDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const destination = await getPostAuthDestination(asPostAuthClient(supabase), user.id);
  if (destination !== '/dashboard') redirect(destination);

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url, is_admin, membership')
    .eq('id', user.id)
    .single();

  if (!profile) redirect('/onboarding');

  return <GroupDetailClient currentUser={profile} groupId={id} />;
}

