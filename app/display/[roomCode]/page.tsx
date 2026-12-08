import { DisplayView } from '@/components/game-views';

export default async function DisplayPage({ params }: { params: Promise<{ roomCode: string }> }) {
  const { roomCode } = await params;
  return <DisplayView roomCode={roomCode} />;
}
