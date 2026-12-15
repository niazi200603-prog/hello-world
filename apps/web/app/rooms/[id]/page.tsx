import VoiceRoomClient from '../../../components/VoiceRoomClient';

export default async function VoiceRoomPage({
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
    <VoiceRoomClient
      roomId={id}
      initialTitle={pick('title')}
      initialLang={pick('lang')}
      initialTopic={pick('topic')}
      initialHostName={pick('host')}
    />
  );
}
