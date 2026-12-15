import LiveRoomClient from '../../../components/LiveRoomClient';

export default async function LiveStreamPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const pick = (key: string) => {
    const v = sp[key];
    return typeof v === 'string' ? v : undefined;
  };
  return (
    <LiveRoomClient
      streamId={id}
      initialTitle={pick('title')}
      initialLang={pick('lang')}
      initialHostName={pick('host')}
    />
  );
}
