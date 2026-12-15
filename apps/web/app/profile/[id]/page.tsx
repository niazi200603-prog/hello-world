import ProfilePageClient from '../../dashboard/components/profile/ProfilePageClient';

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProfilePageClient userId={id} />;
}
