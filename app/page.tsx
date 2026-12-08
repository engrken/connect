"use client";

import { useEffect, useState, type FormEvent } from "react";

type Player = { id: string; name: string; card: string[]; marks: number[]; claimAt?: number };
type Room = { code: string; title: string; hostId: string; status: "waiting" | "playing" | "finished"; players: Player[]; winnerId?: string };
type Screen = "home" | "create" | "join" | "host" | "player";

const ROOM_KEY = "gatherplay-room-v1";
const PLAYER_KEY = "gatherplay-player-v1";
const PROMPTS = [
  "Has visited 5 or more provinces","Can speak more than one language","Plays a musical instrument","Loves spicy food",
  "Has a pet at home","Can whistle a tune","Has the same birth month as you","Prefers tea over coffee",
  "Has joined a fun run","Can name 5 superhero movies","Has learned a new hobby this year","Enjoys singing karaoke",
  "Has a memorable travel story","Can cook a dish from scratch","Has met someone famous","Loves board games",
  "Can do a card trick","Has watched a series twice","Is an early riser","Has a hidden talent","Has planted a tree",
  "Can recommend a great book","Has won a raffle or contest","Knows a dance move","Has gone camping",
  "Can solve a Rubik's Cube","Has a nickname with a story","Enjoys public speaking","Has been on a boat this year",
  "Can draw a cartoon","Has learned something from YouTube","Prefers mountains to the beach","Has a collection",
  "Can name all 7 days in reverse","Has helped organize an event","Has a favorite comfort food"
];
const LINES = [
  [0,1,2,3,4],[5,6,7,8,9],[10,11,12,13,14],[15,16,17,18,19],[20,21,22,23,24],
  [0,5,10,15,20],[1,6,11,16,21],[2,7,12,17,22],[3,8,13,18,23],[4,9,14,19,24],
  [0,6,12,18,24],[4,8,12,16,20]
];
const shuffle = <T,>(items: T[]) => {
  const a = [...items];
  for (let i=a.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; }
  return a;
};
const newCard = () => { const p=shuffle(PROMPTS).slice(0,24); return [...p.slice(0,12),"FREE SPACE",...p.slice(12)]; };
const newId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now())+Math.random();
const newCode = () => { const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; return Array.from({length:6},()=>chars[Math.floor(Math.random()*chars.length)]).join(""); };
const bingo = (marks:number[]) => { const set=new Set(marks); return LINES.some(line=>line.every(n=>set.has(n))); };
const readRoom = (): Room | null => { try { const s=localStorage.getItem(ROOM_KEY); return s?JSON.parse(s) as Room:null; } catch { return null; } };
const saveRoom = (r:Room) => { localStorage.setItem(ROOM_KEY,JSON.stringify(r)); window.dispatchEvent(new Event("gatherplay-update")); };

export default function HomePage() {
  const [screen,setScreen]=useState<Screen>("home");
  const [room,setRoom]=useState<Room|null>(null);
  const [playerId,setPlayerId]=useState("");
  const [playerName,setPlayerName]=useState("");
  const [hostName,setHostName]=useState("");
  const [eventTitle,setEventTitle]=useState("Friday team mixer");
  const [joinCode,setJoinCode]=useState("");
  const [joinName,setJoinName]=useState("");
  const [error,setError]=useState("");
  const [copied,setCopied]=useState(false);

  useEffect(()=>{
    setRoom(readRoom());
    try { const p=JSON.parse(sessionStorage.getItem(PLAYER_KEY)||"null"); if(p){setPlayerId(p.id);setPlayerName(p.name);} } catch {}
    const refresh=()=>setRoom(readRoom());
    window.addEventListener("storage",refresh);
    window.addEventListener("gatherplay-update",refresh);
    const bc="BroadcastChannel" in window?new BroadcastChannel("gatherplay"):null;
    bc?.addEventListener("message",refresh);
    return ()=>{window.removeEventListener("storage",refresh);window.removeEventListener("gatherplay-update",refresh);bc?.close();};
  },[]);

  const me=room?.players.find(p=>p.id===playerId)||null;
  const winner=room?.players.find(p=>p.id===room.winnerId)||null;
  const marked=me?me.marks.filter(n=>n!==12).length:0;
  const myBingo=me?bingo(me.marks):false;

  function commit(next:Room) {
    saveRoom(next); setRoom(next);
    if("BroadcastChannel" in window){const bc=new BroadcastChannel("gatherplay");bc.postMessage("refresh");bc.close();}
  }
  function create(e:FormEvent) {
    e.preventDefault();setError("");
    const name=hostName.trim(); if(!name)return setError("Enter your name to host the game.");
    const id=newId();
    const next:Room={code:newCode(),title:eventTitle.trim()||"Human Bingo",hostId:id,status:"waiting",players:[{id,name,card:newCard(),marks:[12]}]};
    commit(next);sessionStorage.setItem(PLAYER_KEY,JSON.stringify({id,name}));setPlayerId(id);setPlayerName(name);setScreen("host");
  }
  function join(e:FormEvent) {
    e.preventDefault();setError("");
    const current=readRoom();const code=joinCode.trim().toUpperCase();const name=joinName.trim();
    if(!code||!name)return setError("Enter your room code and your name.");
    if(!current||current.code!==code)return setError("Room not found in this browser preview. Cross-device rooms will be enabled with live backend sync.");
    if(current.status==="finished")return setError("This game has already ended.");
    const id=newId();const next={...current,players:[...current.players,{id,name,card:newCard(),marks:[12]}]};
    commit(next);sessionStorage.setItem(PLAYER_KEY,JSON.stringify({id,name}));setPlayerId(id);setPlayerName(name);setScreen("player");
  }
  function updateMe(fn:(p:Player)=>Player) {
    if(!room||!me)return;
    commit({...room,players:room.players.map(p=>p.id===playerId?fn(p):p)});
  }
  function toggle(n:number) {
    if(n===12||room?.status!=="playing"||!me)return;
    updateMe(p=>({...p,marks:p.marks.includes(n)?p.marks.filter(x=>x!==n):[...p.marks,n]}));
  }
  function claim() {
    if(!room||!me||!myBingo||me.claimAt)return;
    commit({...room,players:room.players.map(p=>p.id===playerId?{...p,claimAt:Date.now()}:p)});
  }
  function newRound() {
    if(!room)return;const host=room.players.find(p=>p.id===playerId);if(!host)return;
    const id=newId();commit({...room,code:newCode(),status:"waiting",winnerId:undefined,players:[{id,name:host.name,card:newCard(),marks:[12]}]});
    sessionStorage.setItem(PLAYER_KEY,JSON.stringify({id,name:host.name}));setPlayerId(id);setScreen("host");
  }
  async function copyCode() {
    if(!room)return;
    try{await navigator.clipboard.writeText(room.code);setCopied(true);window.setTimeout(()=>setCopied(false),1500);}
    catch{setError("Select the code to copy it.");}
  }

  return <main className="shell">
    <div className="preview-bar"><i/> LOCAL PREVIEW <span>·</span> Same-browser play only. Cross-device rooms are next.</div>
    <header className="header">
      <button className="logo" onClick={()=>setScreen("home")}><b className="mark"><i/><i/><i/><i/></b> gather<span>play</span></button>
      <nav><a href="#games">Games</a><a href="#how">How it works</a></nav>
      <button className="outline" onClick={()=>{setError("");setScreen("create");}}>Host a game ↗</button>
    </header>

    {screen==="home"&&<>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">GOOD TIMES, ORGANIZED</div>
          <h1>Bring people<br/>into the <em>game.</em></h1>
          <p>A little friendly chaos goes a long way. Get everyone talking, laughing, and playing together.</p>
          <div className="actions"><button className="primary" onClick={()=>setScreen("create")}>Host Human Bingo <b>↗</b></button><button className="link-btn" onClick={()=>setScreen("join")}>Join with a room code →</button></div>
          <div className="trust"><span className="avatar">J</span><span className="avatar">M</span><span className="avatar">A</span><small>Made for teams, classrooms & friends</small></div>
        </div>
        <div className="hero-visual">
          <div className="orb"/>
          <div className="sticker s1">LET'S PLAY!</div><div className="sticker s2">✳ GOOD VIBES ✳</div>
          <div className="sample-card"><div className="sample-head">HUMAN BINGO <span>•••</span></div><div className="sample-grid">{["Has a pet","Loves music","Can cook","✳","Loves travel","Has a talent","Early bird","Reads books","Loves games"].map((v,i)=><div className={i===3?"sample-free":i===4||i===7?"sample-marked":""} key={i}>{v}</div>)}</div><div className="sample-foot">FIND YOUR PEOPLE <b>✦</b></div></div>
          <div className="float f1"><b>✳</b><span><strong>Meet someone new</strong><small>One square at a time</small></span></div>
          <div className="float f2"><b>✓</b><span><strong>BINGO!</strong><small>We have a winner</small></span></div>
        </div>
      </section>
      <section className="games" id="games">
        <div className="section-top"><div><div className="eyebrow">PICK YOUR KIND OF FUN</div><h2>One game to start.<br/><em>More fun on the way.</em></h2></div><p>Human Bingo is the first fully playable game. The rest are coming soon.</p></div>
        <div className="game-grid">
          <article className="game featured"><div className="game-art bingo-art"><div className="mini-card"><div>H U M A N</div><section>✳　✦　●<br/>★　✚　✳<br/>✦　●　★</section></div><label>01 / PLAY NOW</label></div><div className="game-info"><div><small>ICEBREAKER · SOCIAL</small><h3>Human Bingo</h3><p>Find your people, fill your card, and shout BINGO.</p></div><button onClick={()=>setScreen("create")}>↗</button></div><footer>5 × 5 BINGO CARD <strong>● READY TO PLAY</strong></footer></article>
          <article className="game teaser"><div className="game-art draw-art"><b>✎</b><i>?</i><label>COMING<br/>SOON</label></div><div className="game-info"><div><small>CREATIVE · QUICK</small><h3>Draw Me</h3><p>Sketch, guess, and let the laughs do the talking.</p></div><span>↗</span></div><footer>TEAM DRAWING <strong>IN DEVELOPMENT</strong></footer></article>
          <article className="game teaser"><div className="game-art build-art"><b>✦</b><i>⚡</i><label>COMING<br/>SOON</label></div><div className="game-info"><div><small>TEAMWORK · CHALLENGE</small><h3>Built Different</h3><p>Discover what your team can do together.</p></div><span>↗</span></div><footer>TEAM CHALLENGE <strong>IN DEVELOPMENT</strong></footer></article>
          <article className="game teaser"><div className="game-art quiz-art"><b>?</b><i>!</i><label>COMING<br/>SOON</label></div><div className="game-info"><div><small>TRIVIA · COMPETITIVE</small><h3>Ultimate Quiz</h3><p>Put your knowledge to the test, together.</p></div><span>↗</span></div><footer>LIVE QUIZ <strong>IN DEVELOPMENT</strong></footer></article>
        </div>
      </section>
      <section className="how" id="how"><div><div className="eyebrow">EASY AS 1, 2, PLAY</div><h2>Less setup.<br/><em>More connection.</em></h2><p>Get your group together in just a few simple steps.</p></div><div className="steps"><article><i>01</i><b>＋</b><h3>Create a room</h3><p>Choose Human Bingo and name your game.</p></article><article><i>02</i><b>⌁</b><h3>Bring people in</h3><p>Players join with a room code.</p></article><article><i>03</i><b>✳</b><h3>Play together</h3><p>Meet, mark your squares, celebrate a BINGO.</p></article></div></section>
      <section className="cta"><div><div className="eyebrow">YOUR GROUP. YOUR GAME.</div><h2>Make the next<br/>gathering <em>count.</em></h2></div><button className="primary" onClick={()=>setScreen("create")}>Start Human Bingo ↗</button></section>
    </>}

    {screen==="create"&&<section className="form-wrap"><button className="back" onClick={()=>setScreen("home")}>← Back to games</button><div className="form-panel"><small>HUMAN BINGO · CREATE ROOM</small><h1>Set the <em>scene.</em></h1><p>Give your game a name and tell players who's hosting.</p><form onSubmit={create}><label>GAME / EVENT NAME<input value={eventTitle} onChange={e=>setEventTitle(e.target.value)} maxLength={48}/></label><label>YOUR NAME<input value={hostName} onChange={e=>setHostName(e.target.value)} maxLength={32} placeholder="e.g. Alex"/></label>{error&&<p className="error">{error}</p>}<button className="primary full">Create game room ↗</button></form><div className="hint">✳ Start the game when everyone has joined.</div></div></section>}

    {screen==="join"&&<section className="form-wrap"><button className="back" onClick={()=>setScreen("home")}>← Back to games</button><div className="form-panel"><small>HUMAN BINGO · JOIN ROOM</small><h1>You're on the <em>list.</em></h1><p>Enter the room code from your host and choose your player name.</p><form onSubmit={join}><label>ROOM CODE<input value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase().slice(0,6))} maxLength={6} placeholder="ABC123"/></label><label>YOUR NAME<input value={joinName} onChange={e=>setJoinName(e.target.value)} maxLength={32} placeholder="e.g. Jamie"/></label>{error&&<p className="error">{error}</p>}<button className="primary full">Join the game ↗</button></form><div className="hint">✳ No account needed for this browser preview.</div></div></section>}

    {screen==="host"&&room&&<section className="room">
      <div className="room-bar"><button className="back" onClick={()=>setScreen("home")}>← Leave room</button><span className={"pill "+room.status}>{room.status==="waiting"?"WAITING ROOM":room.status==="playing"?"GAME LIVE":"GAME ENDED"}</span></div>
      <div className="room-title"><div><div className="eyebrow">HOST CONTROL</div><h1>{room.title}</h1><p>Get everyone ready, then start the fun.</p></div><div className="code-box"><small>ROOM CODE</small><b>{room.code}</b><button onClick={async()=>{try{await navigator.clipboard.writeText(room.code);setCopied(true);window.setTimeout(()=>setCopied(false),1500)}catch{setError("Select the code to copy it.")}}}>{copied?"COPIED ✓":"COPY CODE"}</button></div></div>
      <div className="room-cols"><div className="panel"><div className="panel-title"><div><small>PLAYER CHECK-IN</small><h2>Your people</h2></div><span>{room.players.length} joined</span></div>{room.players.map(p=><div className="person" key={p.id}><i>{p.name.slice(0,1).toUpperCase()}</i><b>{p.name}<small>{p.id===room.hostId?"HOST · YOU":"PLAYER"}</small></b><span>{p.claimAt?"BINGO CLAIMED":room.status==="playing"?p.marks.filter(n=>n!==12).length+"/24 MARKED":"READY"}</span>{p.claimAt&&room.status==="playing"&&<button onClick={()=>commit({...room,status:"finished",winnerId:p.id})}>Review win</button>}</div>)}{room.status==="waiting"&&<button className="primary full" onClick={()=>commit({...room,status:"playing"})}>Start Human Bingo ↗</button>}{room.status==="playing"&&<button className="secondary full" onClick={()=>commit({...room,status:"finished"})}>End game</button>}{room.status==="finished"&&<button className="primary full" onClick={newRound}>Start a new round ↗</button>}</div>
      <aside className="panel host-tip"><small>{room.status==="finished"?"THAT'S A WRAP":"HOST TIP"}</small><h2>{room.status==="finished"?(winner?winner.name+" got BINGO!":"Game complete"):room.status==="waiting"?"Let them gather.":"Keep the energy up."}</h2><p>{room.status==="finished"?"Give your winner a round of applause.":room.status==="waiting"?"Use another tab in this browser profile to test a player joining. Cross-device room sharing is not enabled yet.":"Encourage players to meet someone new for every square."}</p><hr/><small>PLAYERS IN ROOM</small><strong>{String(room.players.length).padStart(2,"0")}</strong></aside></div>
    </section>}

    {screen==="player"&&room&&me&&<section className="room player-room">
      <div className="room-bar"><button className="back" onClick={()=>setScreen("home")}>← Leave game</button><span className={"pill "+room.status}>{room.status==="waiting"?"WAITING FOR HOST":room.status==="playing"?"GAME LIVE":"GAME ENDED"}</span></div>
      <div className="player-heading"><div><div className="eyebrow">HUMAN BINGO · ROOM {room.code}</div><h1>Hey, {playerName||me.name}.<br/><em>Find your people.</em></h1><p>Find someone who matches a square, have a chat, then tap it to mark it.</p></div><div className="progress"><b>{marked}<small>/24</small></b><span>SQUARES FOUND</span></div></div>
      {room.status==="waiting"&&<div className="waiting">● You're in! The host will start the game soon.</div>}
      {room.status==="finished"&&<div className="waiting">✦ {winner?winner.name+" won this round. Thanks for playing!":"The host ended the game. Thanks for playing!"}</div>}
      <div className="board-wrap"><div className="board-title"><b>YOUR BINGO CARD</b><span>Tap a square when you find a match</span></div><div className="board">{me.card.map((v,i)=>{const on=me.marks.includes(i)||i===12;return <button key={room.code+"-"+i} className={(i===12?"free ":"")+(on?"on":"")} onClick={()=>toggle(i)} disabled={i===12||room.status!=="playing"}>{i===12?<><b>✳</b><strong>FREE</strong><small>SPACE</small></>:<><i>{on?"✓":"+"}</i>{v}</>}</button>;})}</div><div className="board-legend"><span>✓ FOUND</span><span>○ STILL LOOKING</span><b>5 IN A ROW = BINGO</b></div></div>
      <div className="claim-row"><div><b>{myBingo?"You have a BINGO!":"Keep meeting people."}</b><small>{myBingo?"Let your host know you've completed a line.":"Find matches across a row, column, or diagonal."}</small></div>{me.claimAt?<span className="claimed">BINGO SENT ✓</span>:<button className="primary" onClick={claim} disabled={!myBingo||room.status!=="playing"}>Claim BINGO ↗</button>}</div>
    </section>}

    <footer className="footer"><span className="logo"><b className="mark"><i/><i/><i/><i/></b> gather<span>play</span></span><small>GOOD GAMES. GREAT COMPANY.</small><small>© 2026 GATHERPLAY</small></footer>
  </main>;
}
