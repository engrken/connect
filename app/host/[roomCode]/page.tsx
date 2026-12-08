import { HostView } from '@/components/game-views';

export default async function HostPage({ params }: { params: Promise<{ roomCode: string }> }) {
  const { roomCode } = await params;
  return <HostView roomCode={roomCode} />;
}
