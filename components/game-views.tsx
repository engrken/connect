'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { getPlayerPollIntervalMs } from '@/lib/player-polling';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { RealtimeRoom } from '@/components/realtime-room';
import { TeaserCards } from '@/components/teaser-cards';
import { loadPlayerSession, savePlayerSession, type PlayerSession } from '@/lib/session-storage';

type RoomStatus = 'LOBBY' | 'ACTIVE' | 'PAUSED' | 'ENDED';
type Prompt = { id?: string; text: string; free?: boolean; room_id?: string | null };
type CompletedSquare = { target_code?: string; matched_player_id?: string; free?: boolean };
type HostState = {
  room: { id: string; code: string; eventName: string; status: RoomStatus; maxWinners: number };
  players: Array<{ id: string; name: string; code_digit: string; created_at: string }>;
  winners: Array<{ id: string; player_id: string; playerName: string; win_type: string; validated_at: string; status: string }>;
  prompts: Array<{ id: string; text: string; room_id: string | null }>;
};
type PlayerState = {
  room: { code: string; eventName: string; status: RoomStatus; maxWinners: number };
  player: { id: string; name: string; codeDigit: string };
  card: Prompt[];
  completedSquares: Record<string, CompletedSquare>;
  winner: { id: string; status: string; win_type: string } | null;
};
type DisplayState = {
  room: { code: string; eventName: string; status: RoomStatus; maxWinners: number; elapsedSeconds: number };
  playerCount: number;
  winners: Array<{ id: string; playerName: string; win_type: string; validated_at: string }>;
  recentTicker: Array<{ playerName: string; winType: string; at: string }>;
};

async function readJson(response: Response): Promise<any> {
  return response.json().catch(() => ({}));
}

function statusLabel(status?: RoomStatus) {
  return status === 'ACTIVE' ? 'GAME LIVE' : status === 'PAUSED' ? 'PAUSED' : status === 'ENDED' ? 'GAME ENDED' : 'LOBBY';
}

function bestLineProgress(completed: Record<string, CompletedSquare>) {
  const marked = new Set<number>([12, ...Object.keys(completed).map(Number)]);
  const lines = [
    ...Array.from({ length: 5 }, (_, row) => Array.from({ length: 5 }, (_, col) => row * 5 + col)),
    ...Array.from({ length: 5 }, (_, col) => Array.from({ length: 5 }, (_, row) => row * 5 + col)),
    [0, 6, 12, 18, 24], [4, 8, 12, 16, 20]
  ];
  return Math.max(0, ...lines.map((line) => line.filter((index) => marked.has(index)).length));
}

export function LandingView() {
  const router = useRouter();
  const [tab, setTab] = useState<'join' | 'host'>('join');
  const [roomCode, setRoomCode] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [hostPin, setHostPin] = useState('');
  const [hostRoomCode, setHostRoomCode] = useState('');
  const [eventName, setEventName] = useState('Human Bingo');
  const [maxWinners, setMaxWinners] = useState('3');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('room');
    if (code) { setRoomCode(code.toUpperCase()); setTab('join'); }
  }, []);

  async function joinRoom(event: FormEvent) {
    event.preventDefault();
    setError('');
    const code = roomCode.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return setError('Enter the six-character room code from the host.');
    if (!playerName.trim()) return setError('Enter your player name.');
    setBusy(true);
    try {
      const response = await fetch('/api/rooms/' + code + '/join', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: playerName })
      });
      const data = await readJson(response);
      if (!response.ok) return setError(data.error ?? 'Could not join this room.');
      savePlayerSession(window.localStorage, code, {
        playerId: data.player.id, token: data.sessionToken, name: data.player.name, codeDigit: data.player.codeDigit
      });
      router.push('/play/' + code);
    } catch {
      setError('The room service could not be reached. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function hostAccess(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (hostPin.length < 4) return setError('Enter the host PIN.');
    setBusy(true);
    try {
      if (hostRoomCode.trim()) {
        const code = hostRoomCode.trim().toUpperCase();
        const response = await fetch('/api/rooms/' + code + '/host/verify', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: hostPin })
        });
        const data = await readJson(response);
        if (!response.ok) return setError(data.error ?? 'Host access was denied.');
        router.push('/host/' + code);
      } else {
        const response = await fetch('/api/rooms', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostPin, eventName, maxWinners: Number(maxWinners) })
        });
        const data = await readJson(response);
        if (!response.ok) return setError(data.error ?? 'Could not create the room.');
        router.push('/host/' + data.room.code);
      }
    } catch {
      setError('The room service could not be reached. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="gp-shell">
      <header className="gp-header">
        <a className="gp-brand" href="/"><span className="gp-brand-mark">✳</span> gather<span>play</span></a>
        <span className="gp-header-note">GOOD GAMES. GREAT COMPANY.</span>
        <a className="gp-host-shortcut" href="#access" onClick={() => setTab('host')}>Host access ↗</a>
      </header>

      <section className="gp-hero">
        <div className="gp-hero-copy">
          <div className="gp-eyebrow">THE ICEBREAKER THAT GETS EVERYONE TALKING</div>
          <h1>Find your people.<br /><em>One square at a time.</em></h1>
          <p>Meet, mingle, and match the moments on your card. A little friendly chaos makes a gathering memorable.</p>
          <div className="gp-hero-tags"><span>✳ HUMAN BINGO</span><span>NO PLAYER ACCOUNT NEEDED</span><span>MOBILE FRIENDLY</span></div>
        </div>
        <div className="gp-hero-art" aria-hidden="true">
          <div className="gp-art-orbit" />
          <div className="gp-art-card">
            <div className="gp-art-card-head">HUMAN BINGO <span>•••</span></div>
            <div className="gp-art-grid">
              {['Has a pet','Loves music','Can cook','T','Loves travel','Has a talent','Early bird','Reads books','Loves games'].map((text,index) =>
                <span className={index===4||index===7?'marked':index===3?'free':''} key={index}>{index===3?'✳':text}</span>
              )}
            </div>
            <div className="gp-art-foot">MEET. MATCH. BINGO.</div>
          </div>
          <span className="gp-art-sticker">LET'S PLAY!</span>
          <span className="gp-art-float">✦ BINGO!</span>
        </div>
      </section>

      <section className="gp-entry" id="access">
        <div className="gp-entry-top">
          <div><div className="gp-eyebrow">YOUR GAME STARTS HERE</div><h2>Ready when <em>you are.</em></h2></div>
          <div className="gp-entry-tabs" role="tablist">
            <button type="button" className={tab==='join'?'active':''} onClick={() => {setTab('join');setError('');}}>Join game</button>
            <button type="button" className={tab==='host'?'active':''} onClick={() => {setTab('host');setError('');}}>Host access</button>
          </div>
        </div>

        {tab==='join' ? (
          <form className="gp-entry-form" onSubmit={joinRoom}>
            <label>ROOM CODE<input value={roomCode} onChange={(e)=>setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6))} maxLength={6} autoCapitalize="characters" placeholder="ABC234" /></label>
            <label>YOUR NAME<input value={playerName} onChange={(e)=>setPlayerName(e.target.value)} maxLength={40} placeholder="e.g. Alex" /></label>
            <button className="gp-button" disabled={busy}>{busy?'Joining…':'Join the game ↗'}</button>
          </form>
        ) : (
          <form className="gp-entry-form gp-host-form" onSubmit={hostAccess}>
            <label>HOST PIN<input type="password" value={hostPin} onChange={(e)=>setHostPin(e.target.value)} maxLength={64} placeholder="Enter your host PIN" /></label>
            <label>EXISTING ROOM CODE <small>Leave blank to create a new room</small><input value={hostRoomCode} onChange={(e)=>setHostRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6))} maxLength={6} placeholder="ABC234" /></label>
            {!hostRoomCode && <>
              <label>EVENT NAME<input value={eventName} onChange={(e)=>setEventName(e.target.value)} maxLength={80} placeholder="e.g. Team Social Night" /></label>
              <label>MAXIMUM WINNERS<select value={maxWinners} onChange={(e)=>setMaxWinners(e.target.value)}><option value="1">1 winner</option><option value="2">2 winners</option><option value="3">3 winners</option><option value="5">5 winners</option><option value="10">10 winners</option></select></label>
            </>}
            <button className="gp-button" disabled={busy}>{busy?'Opening…':hostRoomCode?'Open host panel ↗':'Create a game room ↗'}</button>
          </form>
        )}
        {error && <p className="gp-error" role="alert">{error}</p>}
        <div className="gp-entry-note">✳ Players join with a room code and a name. No sign-up required.</div>
      </section>

      <section className="gp-how">
        <div><div className="gp-eyebrow">THREE STEPS TO A FULL CARD</div><h2>Meet. Match.<br /><em>Make it count.</em></h2></div>
        <div className="gp-how-steps">
          <article><i>01</i><b>↗</b><h3>Join the room</h3><p>Enter the six-character code and get your own four-digit player code.</p></article>
          <article><i>02</i><b>⌁</b><h3>Find a match</h3><p>Talk to people, find someone who fits a prompt, then enter their code.</p></article>
          <article><i>03</i><b>✳</b><h3>Call BINGO</h3><p>Complete a line. The host reviews each valid win before announcing it.</p></article>
        </div>
      </section>

      <TeaserCards />

      <footer className="gp-footer"><a className="gp-brand" href="/"><span className="gp-brand-mark">✳</span> gather<span>play</span></a><small>GOOD GAMES. GREAT COMPANY.</small><small>© {new Date().getFullYear()} GATHERPLAY</small></footer>
    </main>
  );
}

export function PlayerView({ roomCode }: { roomCode: string }) {
  const [session,setSession] = useState<PlayerSession|null>(null);
  const [state,setState] = useState<PlayerState|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [selectedSquare,setSelectedSquare] = useState<number|null>(null);
  const [targetCode,setTargetCode] = useState('');
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [fallbackPrompt,setFallbackPrompt] = useState(false);
  const refreshInFlight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (!session) return;
    if (refreshInFlight.current) return refreshInFlight.current;

    const pending = (async () => {
      try {
        const response = await fetch('/api/rooms/' + roomCode + '/player', {
          headers: { Authorization: 'Bearer ' + session.token }, cache: 'no-store'
        });
        const data = await readJson(response);
        if (!response.ok) {
          setError(data.error ?? 'Your player session is no longer valid.');
          if (response.status === 401) window.localStorage.removeItem('gatherplay-player-' + roomCode.toLowerCase());
          return;
        }
        setState(data as PlayerState);
        setError('');
      } catch {
        setError('Connection interrupted. Your card is saved; trying to reconnect.');
      } finally {
        setLoading(false);
        refreshInFlight.current = null;
      }
    })();

    refreshInFlight.current = pending;
    await pending;
  }, [roomCode, session]);

  useEffect(() => {
    const saved = loadPlayerSession(window.localStorage, roomCode);
    if (!saved) { window.location.href = '/?room=' + roomCode; return; }
    setSession(saved);
  }, [roomCode]);

  useEffect(() => {
    if (!session) return;
    const pollInterval = getPlayerPollIntervalMs(state?.room.status ?? null);
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };

    // Do not spend database requests while a player's browser tab is backgrounded.
    // Refresh immediately when the player returns or network connectivity resumes.
    refreshWhenVisible();
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('online', refreshWhenVisible);
    const timer = pollInterval > 0
      ? window.setInterval(refreshWhenVisible, pollInterval)
      : null;

    return () => {
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('online', refreshWhenVisible);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [session, refresh, state?.room.status]);

  async function submitMark(event: FormEvent) {
    event.preventDefault();
    if (!session || selectedSquare === null || !/^\d{4}$/.test(targetCode)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/rooms/' + roomCode + '/player/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.token },
        body: JSON.stringify({ squareIndex: selectedSquare, targetCode })
      });
      const data = await readJson(response);
      if (!response.ok) return setError(data.error ?? 'That square could not be marked.');
      if (data.result?.claim_created) {
        setNotice('BINGO! Your claim has been sent to the host.');
      } else if (data.result?.winner_limit_reached) {
        setError('Your match was saved, but this room has reached its maximum number of winners.');
      } else if (data.result?.already_claimed) {
        setNotice('Match recorded. You already have a BINGO claim awaiting review or approved.');
      } else {
        setNotice('Match recorded. Keep going!');
      }
      setSelectedSquare(null); setTargetCode('');
      await refresh();
    } catch {
      setError('Could not save this match. Try again when your connection is back.');
    } finally {
      setBusy(false);
    }
  }

  const completed = state?.completedSquares ?? {};
  const completedCount = Object.keys(completed).filter((key) => key !== '12').length;
  const lineProgress = bestLineProgress(completed);
  const isLive = state?.room.status === 'ACTIVE';
  const isFinished = state?.room.status === 'ENDED';

  return (
    <main className="gp-shell gp-player-shell">
      <header className="gp-header">
        <a className="gp-brand" href="/"><span className="gp-brand-mark">✳</span> gather<span>play</span></a>
        <span className="gp-room-pill">{state ? statusLabel(state.room.status) : 'CONNECTING'}</span>
        <button className="gp-text-button" onClick={()=>setFallbackPrompt(true)}>How to play</button>
      </header>
      {loading ? <div className="gp-loading">Loading your bingo card…</div> : !state ? (
        <section className="gp-panel gp-empty"><h1>We couldn't load your card.</h1><p>{error || 'Check your player session and room code.'}</p><a className="gp-button" href={'/?room='+roomCode}>Return to join</a></section>
      ) : (
        <>
          <section className="gp-player-heading">
            <div><div className="gp-eyebrow">{state.room.eventName} · ROOM {state.room.code}</div><h1>Hey, {state.player.name}.<br /><em>Find your people.</em></h1><p>Find someone who matches a square, ask them for their code, and enter it to mark your card.</p></div>
            <div className="gp-player-code"><small>YOUR FOUR-DIGIT CODE</small><strong>{state.player.codeDigit}</strong><span>Show this to other players</span></div>
          </section>
          <section className="gp-progress-panel">
            <div><strong>{completedCount}<small> / 24</small></strong><span>SQUARES COMPLETED</span></div>
            <div className="gp-progress-track"><i style={{width:(completedCount/24*100)+'%'}} /></div>
            <span className="gp-line-progress">BEST LINE {lineProgress} / 5</span>
          </section>
          {state.room.status==='LOBBY' && <div className="gp-status-note">● You're checked in. The host will start the game soon.</div>}
          {state.room.status==='PAUSED' && <div className="gp-status-note warning">The host has paused the game. Your card is safe.</div>}
          {isFinished && <div className="gp-status-note">✦ The game has ended. Thanks for playing!</div>}
          {state.winner?.status==='PENDING' && <div className="gp-status-note">✦ Your BINGO is waiting for host approval.</div>}
          {state.winner?.status==='APPROVED' && <div className="gp-status-note success">✦ Your BINGO has been approved. Congratulations!</div>}
          {state.winner?.status==='REJECTED' && <div className="gp-status-note warning">Your previous claim was rejected. You can keep playing.</div>}
          {error && <p className="gp-error" role="alert">{error}</p>}
          {notice && <p className="gp-success" role="status">{notice}</p>}
          <section className="gp-card-panel">
            <div className="gp-card-panel-head"><strong>YOUR HUMAN BINGO CARD</strong><span>Enter a different player's code for each square</span></div>
            <div className="gp-bingo-grid">
              {state.card.map((prompt,index) => {
                const completedSquare = completed[String(index)];
                return (
                  <button
                    type="button"
                    key={prompt.id ?? 'free-'+index}
                    className={'gp-bingo-square '+(index===12?'free ':'')+(completedSquare?'completed':'')}
                    disabled={index===12 || !isLive || isFinished || Boolean(completedSquare)}
                    onClick={()=>{setSelectedSquare(index);setTargetCode('');setError('');}}
                  >
                    {index===12 ? <><b>✳</b><strong>FREE</strong><small>SPACE</small></> : completedSquare ? <><i>✓</i><strong>{prompt.text}</strong><small>MATCHED CODE {completedSquare.target_code}</small></> : <><i>＋</i><strong>{prompt.text}</strong></>}
                  </button>
                );
              })}
            </div>
            <div className="gp-card-legend"><span>✓ MATCH FOUND</span><span>＋ OPEN SQUARE</span><b>5 IN A ROW = BINGO</b></div>
          </section>
          <div className="gp-player-bottom"><span>✳ One player code can only be used once on your card.</span><button onClick={()=>setFallbackPrompt(true)}>Game rules</button></div>
          <TeaserCards />
        </>
      )}

      {selectedSquare!==null && (
        <div className="gp-modal-backdrop" role="presentation" onClick={()=>setSelectedSquare(null)}>
          <form className="gp-modal" onSubmit={submitMark} onClick={(e)=>e.stopPropagation()}>
            <button type="button" className="gp-modal-close" onClick={()=>setSelectedSquare(null)}>×</button>
            <div className="gp-eyebrow">SQUARE {selectedSquare+1} · MATCH FOUND</div>
            <h2>Who did you <em>find?</em></h2>
            <p>Ask that person for their four-digit player code. You can only use each person's code once on your card.</p>
            <label>PLAYER CODE<input autoFocus inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={targetCode} onChange={(e)=>setTargetCode(e.target.value.replace(/\D/g,'').slice(0,4))} placeholder="0000" /></label>
            {error && <p className="gp-error">{error}</p>}
            <button className="gp-button" disabled={busy || targetCode.length!==4}>{busy?'Checking…':'Confirm this match ↗'}</button>
          </form>
        </div>
      )}
      {fallbackPrompt && <div className="gp-modal-backdrop" onClick={()=>setFallbackPrompt(false)}><section className="gp-modal gp-rules" onClick={(e)=>e.stopPropagation()}><button className="gp-modal-close" onClick={()=>setFallbackPrompt(false)}>×</button><div className="gp-eyebrow">HOW TO PLAY</div><h2>Talk first.<br /><em>Tap after.</em></h2><ol><li>Find a person who genuinely matches the prompt.</li><li>Ask for their four-digit code and enter it.</li><li>Each person's code can only be used once on your card.</li><li>The FREE center square is already completed.</li><li>Complete a row, column, or diagonal. The host validates the win.</li></ol><button className="gp-button" onClick={()=>setFallbackPrompt(false)}>Got it</button></section></div>}
    </main>
  );
}

export function HostView({ roomCode }: { roomCode: string }) {
  const [state,setState] = useState<HostState|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [pin,setPin] = useState('');
  const [eventName,setEventName] = useState('');
  const [promptText,setPromptText] = useState('');
  const [search,setSearch] = useState('');
  const [busy,setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/rooms/' + roomCode + '/host', { cache: 'no-store' });
      const data = await readJson(response);
      if (!response.ok) { setError(data.error ?? 'Host access required.'); return; }
      setState(data as HostState); setError('');
    } catch { setError('Connection interrupted. Trying to reconnect.'); }
    finally { setLoading(false); }
  }, [roomCode]);

  useEffect(()=>{ void refresh(); },[refresh]);

  async function verifyHost(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/rooms/' + roomCode + '/host/verify', {
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin})
      });
      const data = await readJson(response);
      if (!response.ok) return setError(data.error ?? 'Host PIN was rejected.');
      await refresh();
    } catch { setError('Could not verify host access.'); }
    finally { setBusy(false); }
  }

  async function action(actionName: string, extra: Record<string,unknown> = {}) {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/rooms/' + roomCode + '/control', {
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:actionName,...extra})
      });
      const data=await readJson(response);
      if (!response.ok) return setError(data.error ?? 'That action could not be completed.');
      await refresh();
    } catch { setError('The host action could not reach the server.'); }
    finally { setBusy(false); }
  }

  async function addPrompt(event: FormEvent) {
    event.preventDefault();
    if (!promptText.trim()) return;
    await action('add_prompt',{text:promptText});
    setPromptText('');
  }

  const filteredPlayers = useMemo(() => {
    const needle=search.trim().toLowerCase();
    return (state?.players ?? []).filter((player)=>!needle||player.name.toLowerCase().includes(needle)||player.code_digit.includes(needle));
  },[search,state?.players]);

  return (
    <main className="gp-shell gp-host-shell">
      {state && <RealtimeRoom roomCode={roomCode} onRefresh={()=>void refresh()} />}
      <header className="gp-header"><a className="gp-brand" href="/"><span className="gp-brand-mark">✳</span> gather<span>play</span></a><span className="gp-room-pill">{statusLabel(state?.room.status)}</span><a className="gp-host-shortcut" href={'/display/'+roomCode} target="_blank">Open big screen ↗</a></header>
      {loading && !state ? <div className="gp-loading">Opening host controls…</div> : !state ? (
        <section className="gp-panel gp-host-auth"><div className="gp-eyebrow">HOST ACCESS · ROOM {roomCode}</div><h1>Welcome <em>back.</em></h1><p>{error || 'Enter your host PIN to manage this game.'}</p><form onSubmit={verifyHost}><label>HOST PIN<input type="password" value={pin} onChange={(e)=>setPin(e.target.value)} placeholder="Host PIN" /></label><button className="gp-button" disabled={busy}>{busy?'Verifying…':'Unlock host panel ↗'}</button></form></section>
      ) : (
        <>
          <section className="gp-host-title">
            <div><div className="gp-eyebrow">HOST CONTROL PANEL</div><h1>{state.room.eventName}</h1><p>Run your room, watch the claims, and celebrate your winners.</p></div>
            <div className="gp-room-code"><small>ROOM CODE</small><strong>{state.room.code}</strong><button onClick={()=>void navigator.clipboard.writeText(state.room.code)}>COPY CODE</button></div>
          </section>
          {error && <p className="gp-error" role="alert">{error}</p>}
          <section className="gp-host-controls">
            <div className="gp-host-primary-actions">
              {state.room.status==='LOBBY' && <button className="gp-button" disabled={busy} onClick={()=>void action('start')}>Start game ↗</button>}
              {state.room.status==='ACTIVE' && <button className="gp-button" disabled={busy} onClick={()=>void action('pause')}>Pause game</button>}
              {state.room.status==='PAUSED' && <button className="gp-button" disabled={busy} onClick={()=>void action('resume')}>Resume game ↗</button>}
              {state.room.status!=='ENDED' && <button className="gp-button gp-button-light" disabled={busy} onClick={()=>void action('end')}>End game</button>}
              {state.room.status==='ENDED' && <button className="gp-button" disabled={busy} onClick={()=>void action('reset')}>Reset for next round ↗</button>}
              <a className="gp-button gp-button-light" href={'/display/'+roomCode} target="_blank">Big screen ↗</a>
            </div>
            <div className="gp-host-summary"><span><b>{state.players.length}</b> PLAYERS</span><span><b>{state.winners.filter(w=>w.status==='PENDING').length}</b> CLAIMS TO REVIEW</span><span><b>{state.winners.filter(w=>w.status==='APPROVED').length}/{state.room.maxWinners}</b> WINNERS</span></div>
          </section>
          <div className="gp-host-grid">
            <section className="gp-panel">
              <div className="gp-panel-title"><div><div className="gp-eyebrow">PLAYER CHECK-IN</div><h2>Your people</h2></div><span>{state.players.length} joined</span></div>
              <input className="gp-search" placeholder="Search by player or code" value={search} onChange={(e)=>setSearch(e.target.value)} />
              <div className="gp-player-list">
                {filteredPlayers.map((player)=>(
                  <div className="gp-player-row" key={player.id}><span className="gp-avatar">{player.name.slice(0,1).toUpperCase()}</span><strong>{player.name}<small>CODE {player.code_digit}</small></strong><button onClick={()=>void action('remove_player',{playerId:player.id})} disabled={busy}>Remove</button></div>
                ))}
                {!filteredPlayers.length && <p className="gp-muted">No players match that search.</p>}
              </div>
            </section>
            <section className="gp-panel gp-winner-panel">
              <div className="gp-panel-title"><div><div className="gp-eyebrow">VALIDATION QUEUE</div><h2>Win claims</h2></div><span>{state.winners.filter(w=>w.status==='PENDING').length} pending</span></div>
              {state.winners.filter(w=>w.status==='PENDING').map((winner)=>(
                <article className="gp-winner-row" key={winner.id}><div><strong>{winner.playerName}</strong><small>Completed a {winner.win_type} · {new Date(winner.validated_at).toLocaleTimeString()}</small></div><div><button onClick={()=>void action('approve',{winnerId:winner.id})} disabled={busy}>Approve</button><button onClick={()=>void action('reject',{winnerId:winner.id})} disabled={busy}>Reject</button></div></article>
              ))}
              {!state.winners.some(w=>w.status==='PENDING') && <p className="gp-muted">No pending claims. Incoming BINGOs will appear here.</p>}
              <div className="gp-approved-list"><small>APPROVED WINNERS</small>{state.winners.filter(w=>w.status==='APPROVED').map((winner)=> <span key={winner.id}>✦ {winner.playerName} · {winner.win_type}</span>)}</div>
            </section>
            <section className="gp-panel gp-prompts-panel">
              <div className="gp-panel-title"><div><div className="gp-eyebrow">CARD CONTENT</div><h2>Prompt library</h2></div><span>{state.prompts.length} prompts</span></div>
              <form className="gp-prompt-add" onSubmit={addPrompt}><input value={promptText} onChange={(e)=>setPromptText(e.target.value)} placeholder="Add a custom social prompt" maxLength={120} /><button disabled={busy}>Add</button></form>
              <div className="gp-prompt-list">{state.prompts.map((prompt)=>(
                <div key={prompt.id} className="gp-prompt-row"><span>{prompt.text}</span>{prompt.room_id===state.room.id && <button onClick={()=>{const next=window.prompt('Edit prompt',prompt.text);if(next)void action('update_prompt',{promptId:prompt.id,text:next});}}>Edit</button>}</div>
              ))}</div>
              <p className="gp-muted">Global starter prompts stay locked. Room prompts can be edited before the game starts.</p>
            </section>
          </div>
          <TeaserCards />
        </>
      )}
    </main>
  );
}

export function DisplayView({ roomCode }: { roomCode: string }) {
  const [state,setState] = useState<DisplayState|null>(null);
  const [loading,setLoading] = useState(true);
  const [clock,setClock] = useState(0);
  const refresh = useCallback(async()=>{
    try {
      const response=await fetch('/api/rooms/'+roomCode+'/display',{cache:'no-store'});
      const data=await readJson(response);
      if(response.ok){setState(data as DisplayState);setClock(data.room.elapsedSeconds ?? 0);}
    } catch {}
    finally {setLoading(false);}
  },[roomCode]);
  useEffect(()=>{void refresh();},[refresh]);
  useEffect(()=>{
    if(state?.room.status!=='ACTIVE')return;
    const timer=setInterval(()=>setClock((value)=>value+1),1000);
    return ()=>clearInterval(timer);
  },[state?.room.status]);
  const joinUrl=typeof window!=='undefined'?window.location.origin+'/?room='+roomCode:'';
  const formatTime=(seconds:number)=>[Math.floor(seconds/3600),Math.floor((seconds%3600)/60),seconds%60].map((n)=>String(n).padStart(2,'0')).join(':');

  return (
    <main className="gp-display">
      {state && <RealtimeRoom roomCode={roomCode} onRefresh={()=>void refresh()} />}
      <header className="gp-display-header"><span className="gp-display-brand">✳ GATHERPLAY</span><span className="gp-display-event">{state?.room.eventName ?? 'HUMAN BINGO'}</span><span className="gp-display-status">{statusLabel(state?.room.status)}</span></header>
      {state?.winners.length ? (
        <section className="gp-display-winner-banner" aria-live="polite">
          <span>✦ LATEST VERIFIED BINGO</span>
          <strong>{state.winners[state.winners.length - 1].playerName}</strong>
          <small>{state.winners[state.winners.length - 1].win_type.toUpperCase()} · WINNER</small>
        </section>
      ) : null}
      {loading && !state ? <div className="gp-loading">Loading event display…</div> : !state ? <div className="gp-display-error">Room not found. Check the six-character code.</div> : (
        <div className="gp-display-layout">
          <section className="gp-display-main">
            <div className="gp-display-kicker">LET THE GOOD TIMES BEGIN</div>
            <h1>{state.room.status==='ENDED'?'That’s a wrap.':state.room.status==='PAUSED'?'Take a breather.':state.room.status==='LOBBY'?'Ready to meet?':'Find your people.'}</h1>
            <p>{state.room.status==='LOBBY'?'Scan the QR code or enter the room code to join the game.':state.room.status==='ACTIVE'?'Meet, mingle, and complete five in a row.':'Thanks for making this gathering a great one.'}</p>
            <div className="gp-display-metrics"><div><strong>{state.playerCount}</strong><span>PLAYERS JOINED</span></div><div><strong>{formatTime(clock)}</strong><span>GAME TIME</span></div><div><strong>{state.winners.length}/{state.room.maxWinners}</strong><span>WINNERS</span></div></div>
            <div className="gp-display-code"><small>YOUR ROOM CODE</small><strong>{state.room.code}</strong></div>
          </section>
          <aside className="gp-display-side">
            <div className="gp-display-qr"><QRCodeSVG value={joinUrl} size={190} bgColor="#ffffff" fgColor="#20221f" includeMargin /></div>
            <b>SCAN TO JOIN</b><small>Or visit the join page and enter the room code</small>
          </aside>
          <section className="gp-display-winners">
            <div className="gp-eyebrow">THE BINGO WALL</div><h2>Celebrate every <em>win.</em></h2>
            {state.winners.length ? <div className="gp-display-winner-list">{state.winners.map((winner,index)=><article key={winner.id}><i>{String(index+1).padStart(2,'0')}</i><strong>{winner.playerName}</strong><span>{winner.win_type.toUpperCase()} BINGO</span></article>)}</div> : <p>First approved BINGO will appear here.</p>}
          </section>
          <section className="gp-display-ticker"><span>✳ LIVE UPDATES</span>{state.recentTicker.length ? state.recentTicker.map((entry,index)=><b key={index}>{entry.playerName} completed a {entry.winType}</b>) : <small>Waiting for the first verified win…</small>}</section>
        </div>
      )}
      <footer className="gp-display-footer"><span>GATHERPLAY · HUMAN BINGO</span><span>GOOD GAMES. GREAT COMPANY.</span><span>ROOM {roomCode}</span></footer>
    </main>
  );
}
