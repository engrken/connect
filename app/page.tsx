"use client";

import { useEffect, useState, type FormEvent } from "react";
import { hasBingo } from "@/lib/bingo";

type Player = { id: string; name: string; card: string[]; marks: number[]; claimAt?: number; role?: "host" | "player" };
type Room = { code: string; title: string; hostId: string; status: "waiting" | "playing" | "finished"; players: Player[]; winnerId?: string };
type Screen = "home" | "create" | "join" | "host" | "player";
type SavedSession = { code: string; playerId: string; name: string; role: "host" | "player" };

const SESSION_KEY = "gatherplay-session-v2";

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
  const [serverReady,setServerReady]=useState(false);

  useEffect(()=>{
    let cancelled=false;
    const restore=async()=>{
      try {
        const saved=JSON.parse(sessionStorage.getItem(SESSION_KEY)||"null") as SavedSession|null;
        if(!saved?.code||!saved.playerId||!saved.role)return;
        const response=await fetch("/api/rooms/"+saved.code,{cache:"no-store"});
        if(!response.ok){sessionStorage.removeItem(SESSION_KEY);return;}
        const data=await response.json();
        if(cancelled)return;
        setRoom(data.room as Room);
        setPlayerId(data.playerId as string);
        setPlayerName(saved.name);
        setScreen(saved.role==="host"?"host":"player");
      } catch {}
    };
    void restore();
    fetch("/api/health",{cache:"no-store"}).then(response=>setServerReady(response.ok)).catch(()=>setServerReady(false));
    return ()=>{cancelled=true;};
  },[]);

  useEffect(()=>{
    if(!room?.code||(screen!=="host"&&screen!=="player"))return;
    let stopped=false;
    const refresh=async()=>{
      try {
        const response=await fetch("/api/rooms/"+room.code,{cache:"no-store"});
        if(!response.ok){
          if(!stopped&&(response.status===401||response.status===404)){
            setError("Your room session is no longer available. Return home and join again with the room code.");
          }
          return;
        }
        const data=await response.json();
        if(!stopped)setRoom(data.room as Room);
      } catch {}
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),2500);
    return ()=>{stopped=true;window.clearInterval(timer);};
  },[room?.code,screen,playerId]);

  const me=room?.players.find(p=>p.id===playerId)||null;
  const winner=room?.players.find(p=>p.id===room.winnerId)||null;
  const marked=me?me.marks.filter(n=>n!==12).length:0;
  const myBingo=me?hasBingo(me.marks):false;

  function rememberSession(code:string,id:string,name:string,role:"host"|"player") {
    const saved:SavedSession={code,playerId:id,name,role};
    sessionStorage.setItem(SESSION_KEY,JSON.stringify(saved));
  }

  async function create(e:FormEvent) {
    e.preventDefault();setError("");
    const name=hostName.trim();
    if(!name)return setError("Enter your name to host the game.");
    try {
      const response=await fetch("/api/rooms",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({hostName:name,eventTitle:eventTitle.trim()||"Human Bingo"})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)return setError(data.error||"Could not create the room. Please try again.");
      const next=data.room as Room;
      setRoom(next);setPlayerId(data.playerId);setPlayerName(data.playerName||name);
      rememberSession(next.code,data.playerId,data.playerName||name,"host");
      setScreen("host");
    } catch { setError("Could not reach the room service. Check your connection and try again."); }
  }

  async function join(e:FormEvent) {
    e.preventDefault();setError("");
    const code=joinCode.trim().toUpperCase();const name=joinName.trim();
    if(!code||!name)return setError("Enter your room code and your name.");
    try {
      const response=await fetch("/api/rooms/"+code+"/join",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)return setError(data.error||"Could not join this room. Check the code and try again.");
      const next=data.room as Room;
      setRoom(next);setPlayerId(data.playerId);setPlayerName(data.playerName||name);
      rememberSession(next.code,data.playerId,data.playerName||name,"player");
      setScreen("player");
    } catch { setError("Could not reach the room service. Check your connection and try again."); }
  }

  async function control(action:string,targetPlayerId?:string) {
    if(!room)return;
    setError("");
    try {
      const response=await fetch("/api/rooms/"+room.code+"/control",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,playerId:targetPlayerId})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)return setError(data.error||"The host action could not be completed.");
      setRoom(data.room as Room);
    } catch { setError("Could not reach the room service. Please try again."); }
  }

  async function toggle(n:number) {
    if(n===12||room?.status!=="playing"||!me)return;
    const marks=me.marks.includes(n)?me.marks.filter(x=>x!==n):[...me.marks,n];
    setError("");
    try {
      const response=await fetch("/api/rooms/"+room.code+"/marks",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({marks})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)return setError(data.error||"That square could not be updated.");
      setRoom(data.room as Room);
    } catch { setError("Could not save your bingo card. Please try again."); }
  }

  async function claim() {
    if(!room||!me||!myBingo||me.claimAt)return;
    setError("");
    try {
      const response=await fetch("/api/rooms/"+room.code+"/claim",{method:"POST"});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)return setError(data.error||"Your BINGO claim could not be sent.");
      setRoom(data.room as Room);
    } catch { setError("Could not send your BINGO claim. Please try again."); }
  }

  function newRound() { void control("restart"); }

  function leaveGame() {
    sessionStorage.removeItem(SESSION_KEY);
    setRoom(null);setPlayerId("");setPlayerName("");setError("");setScreen("home");
  }

  async function copyCode() {
    if(!room)return;
    try{await navigator.clipboard.writeText(room.code);setCopied(true);window.setTimeout(()=>setCopied(false),1500);}
    catch{setError("Select the code to copy it.");}
  }

  return <main className="shell">
    <div className="preview-bar"><i/> {serverReady?"MULTIPLAYER READY":"BACKEND SETUP REQUIRED"} <span>·</span> {serverReady?"Rooms sync across devices.":"Connect the GatherPlay Neon database to enable room play."}</div>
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

    {screen==="join"&&<section className="form-wrap"><button className="back" onClick={()=>setScreen("home")}>← Back to games</button><div className="form-panel"><small>HUMAN BINGO · JOIN ROOM</small><h1>You're on the <em>list.</em></h1><p>Enter the room code from your host and choose your player name.</p><form onSubmit={join}><label>ROOM CODE<input value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase().slice(0,6))} maxLength={6} placeholder="ABC123"/></label><label>YOUR NAME<input value={joinName} onChange={e=>setJoinName(e.target.value)} maxLength={32} placeholder="e.g. Jamie"/></label>{error&&<p className="error">{error}</p>}<button className="primary full">Join the game ↗</button></form><div className="hint">✳ No account needed. Join from any device with the room code.</div></div></section>}

    {screen==="host"&&room&&<section className="room">
      <div className="room-bar"><button className="back" onClick={leaveGame}>← Leave room</button><span className={"pill "+room.status}>{room.status==="waiting"?"WAITING ROOM":room.status==="playing"?"GAME LIVE":"GAME ENDED"}</span></div>
      {error&&<p className="error">{error}</p>}
      <div className="room-title"><div><div className="eyebrow">HOST CONTROL</div><h1>{room.title}</h1><p>Get everyone ready, then start the fun.</p></div><div className="code-box"><small>ROOM CODE</small><b>{room.code}</b><button onClick={async()=>{try{await navigator.clipboard.writeText(room.code);setCopied(true);window.setTimeout(()=>setCopied(false),1500)}catch{setError("Select the code to copy it.")}}}>{copied?"COPIED ✓":"COPY CODE"}</button></div></div>
      <div className="room-cols"><div className="panel"><div className="panel-title"><div><small>PLAYER CHECK-IN</small><h2>Your people</h2></div><span>{room.players.length} joined</span></div>{room.players.map(p=><div className="person" key={p.id}><i>{p.name.slice(0,1).toUpperCase()}</i><b>{p.name}<small>{p.id===room.hostId?"HOST · YOU":"PLAYER"}</small></b><span>{p.claimAt?"BINGO CLAIMED":room.status==="playing"?p.marks.filter(n=>n!==12).length+"/24 MARKED":"READY"}</span>{p.claimAt&&room.status==="playing"&&<button onClick={()=>void control("approve",p.id)}>Review win</button>}</div>)}{room.status==="waiting"&&<button className="primary full" onClick={()=>void control("start")}>Start Human Bingo ↗</button>}{room.status==="playing"&&<button className="secondary full" onClick={()=>void control("finish")}>End game</button>}{room.status==="finished"&&<button className="primary full" onClick={newRound}>Start a new round ↗</button>}</div>
      <aside className="panel host-tip"><small>{room.status==="finished"?"THAT'S A WRAP":"HOST TIP"}</small><h2>{room.status==="finished"?(winner?winner.name+" got BINGO!":"Game complete"):room.status==="waiting"?"Let them gather.":"Keep the energy up."}</h2><p>{room.status==="finished"?"Give your winner a round of applause.":room.status==="waiting"?"Share the six-character room code so players can join from their own phones or laptops.":"Encourage players to meet someone new for every square."}</p><hr/><small>PLAYERS IN ROOM</small><strong>{String(room.players.length).padStart(2,"0")}</strong></aside></div>
    </section>}

    {screen==="player"&&room&&me&&<section className="room player-room">
      <div className="room-bar"><button className="back" onClick={leaveGame}>← Leave game</button><span className={"pill "+room.status}>{room.status==="waiting"?"WAITING FOR HOST":room.status==="playing"?"GAME LIVE":"GAME ENDED"}</span></div>
      {error&&<p className="error">{error}</p>}
      <div className="player-heading"><div><div className="eyebrow">HUMAN BINGO · ROOM {room.code}</div><h1>Hey, {playerName||me.name}.<br/><em>Find your people.</em></h1><p>Find someone who matches a square, have a chat, then tap it to mark it.</p></div><div className="progress"><b>{marked}<small>/24</small></b><span>SQUARES FOUND</span></div></div>
      {room.status==="waiting"&&<div className="waiting">● You're in! The host will start the game soon.</div>}
      {room.status==="finished"&&<div className="waiting">✦ {winner?winner.name+" won this round. Thanks for playing!":"The host ended the game. Thanks for playing!"}</div>}
      <div className="board-wrap"><div className="board-title"><b>YOUR BINGO CARD</b><span>Tap a square when you find a match</span></div><div className="board">{me.card.map((v,i)=>{const on=me.marks.includes(i)||i===12;return <button key={room.code+"-"+i} className={(i===12?"free ":"")+(on?"on":"")} onClick={()=>void toggle(i)} disabled={i===12||room.status!=="playing"}>{i===12?<><b>✳</b><strong>FREE</strong><small>SPACE</small></>:<><i>{on?"✓":"+"}</i>{v}</>}</button>;})}</div><div className="board-legend"><span>✓ FOUND</span><span>○ STILL LOOKING</span><b>5 IN A ROW = BINGO</b></div></div>
      <div className="claim-row"><div><b>{myBingo?"You have a BINGO!":"Keep meeting people."}</b><small>{myBingo?"Let your host know you've completed a line.":"Find matches across a row, column, or diagonal."}</small></div>{me.claimAt?<span className="claimed">BINGO SENT ✓</span>:<button className="primary" onClick={()=>void claim()} disabled={!myBingo||room.status!=="playing"}>Claim BINGO ↗</button>}</div>
    </section>}

    <footer className="footer"><span className="logo"><b className="mark"><i/><i/><i/><i/></b> gather<span>play</span></span><small>GOOD GAMES. GREAT COMPANY.</small><small>© 2026 GATHERPLAY</small></footer>
  </main>;
}
