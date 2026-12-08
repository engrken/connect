import { PlayerView } from '@/components/game-views';

export default async function PlayPage({ params }: { params: Promise<{ roomCode: string }> }) {
  const { roomCode } = await params;
  return <PlayerView roomCode={roomCode} />;
}
