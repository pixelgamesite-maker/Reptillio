import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useGame, useTick } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Shell } from "../components/Shell";
import { Gecko } from "../components/Gecko";
import { RushGame } from "../components/RushGame";
import { WhitelistModal } from "../components/WhitelistModal";
import { CheckIcon, LockIcon, XGlyph } from "../components/Icons";
import { RushClient, createRoom, fetchIce, rushToken } from "../lib/rush";
import { Voice } from "../lib/voice";
import { DEMO } from "../lib/supabase";
import { markDemoRushWin } from "../lib/demo";
import { levelName } from "../lib/game";
import type { RoomStatus, SeatView } from "../../shared/rush/protocol";
import { type World } from "../../shared/rush/sim";
import { STAGE_INFO } from "../../shared/rush/stage";

/** /rush and /rush/:code */
export default function Rush() {
  const { code } = useParams();
  const { signedIn, signInWithX } = useAuth();
  const { state, loading } = useGame();
  const minLevel = state?.config.rush_min_level ?? 3;

  let body: React.ReactNode;
  if (!signedIn) {
    body = (
      <Card>
        <Duo level={3} />
        <h2>Reptile Rush</h2>
        <p>A two-player rage platformer. Tied together by a rope, you and a friend clear it together, and you both win <b>GTD</b>.</p>
        <button className="btn btn-lg" onClick={() => signInWithX(code ? `/rush/${code}` : "/rush")}>
          <XGlyph size={16} /> Sign in to play
        </button>
      </Card>
    );
  } else if (loading || !state) {
    body = <Card><Gecko level={1} size={110} animated /><p>Loading…</p></Card>;
  } else if (state.profile.level < minLevel) {
    body = (
      <Card>
        <div className="lock-badge"><LockIcon size={26} /></div>
        <h2>Reach Level {minLevel} to unlock</h2>
        <p>
          Reptile Rush opens at <b>{levelName(minLevel)}</b>. You're Level {state.profile.level}. Finish your missions and
          evolve in the Lab first. {code && "Your friend's invite will still work once you get there."}
        </p>
        <div className="pips">
          {Array.from({ length: minLevel }).map((_, i) => (
            <span key={i} className={i < state.profile.level ? "on" : ""} />
          ))}
        </div>
        <Link className="btn btn-lg" to="/">Go to the Lab</Link>
      </Card>
    );
  } else if (!code) {
    body = <RushHome />;
  } else {
    body = <RushRoom code={code.toUpperCase()} />;
  }

  return (
    <Shell className="rush-shell">
      <main className="rush-main">{body}</main>
    </Shell>
  );
}

function Card({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={`card rush-box ${wide ? "wide" : ""}`}>{children}</div>;
}

function Duo({ level, size = 110 }: { level: number; size?: number }) {
  return (
    <div className="duo" aria-hidden="true">
      <Gecko level={Math.max(3, level)} size={size} animated />
      <svg viewBox="0 0 60 24" className="duo-rope"><path d="M2 8 Q30 30 58 8" /></svg>
      <Gecko level={Math.max(3, level)} skin="pink" size={size} animated flip />
    </div>
  );
}

function RushHome() {
  const { state } = useGame();
  const navigate = useNavigate();
  const { play } = useSound();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [join, setJoin] = useState("");
  const [wl, setWl] = useState(false);

  async function create() {
    setBusy(true);
    setErr("");
    try {
      const token = await rushToken(state?.profile.handle, state?.profile.level);
      const { code } = await createRoom(token);
      play("select");
      navigate(`/rush/${code}`);
    } catch (e) {
      setErr((e as Error).message);
      play("error");
    }
    setBusy(false);
  }

  const won = state?.rush?.won;

  return (
    <Card wide>
      <Duo level={state?.profile.level ?? 3} />
      <span className="eyebrow">{STAGE_INFO.perRun} random stages out of {STAGE_INFO.total} · no checkpoints</span>
      <h2>Clear it together. Win GTD together.</h2>
      {won ? (
        <div className="won-banner">
          <CheckIcon size={16} /> You've cleared Rush{state?.rush?.partner ? ` with @${state.rush.partner}` : ""}. GTD unlocked.
          {state?.allocation?.tier !== "gtd" && <button className="btn btn-sm btn-gold" onClick={() => setWl(true)}>Submit wallet</button>}
        </div>
      ) : null}
      <ul className="how-list">
        <li><b>You're roped together.</b> You can never get more than 7 tiles apart.</li>
        <li><b>Anchor</b> (hold on the ground) to become a fixed point. <b>Anchor + Jump</b> reels your partner in.</li>
        <li>Stand on your partner's head to reach high ledges. Plates hold gates open.</li>
        <li><b>Every stage is trolling you.</b> Floors drop, spikes pop out, blocks lie, exits run away, and one exit is a fake.</li>
        <li><b>No checkpoints.</b> One death sends you both back to the start of the stage.</li>
        <li>Clear all {STAGE_INFO.perRun} stages and you <b>both</b> win GTD. {won && "You can still play to help a friend."}</li>
      </ul>
      <div className="row-actions">
        <button className="btn btn-lg" onClick={create} disabled={busy}>{busy ? "Creating…" : "Create a room"}</button>
        <form
          className="rush-join"
          onSubmit={(e) => {
            e.preventDefault();
            const c = join.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
            if (c.length === 6) navigate(`/rush/${c}`);
            else setErr("Room codes are 6 letters/numbers.");
          }}
        >
          <input className="input" value={join} onChange={(e) => setJoin(e.target.value)} placeholder="Room code" maxLength={8} aria-label="Room code" />
          <button className="btn btn-white" type="submit">Join</button>
        </form>
      </div>
      {err && <p className="note bad">{err}</p>}
      <small className="muted">Voice chat is built in. Use headphones to avoid echo.</small>
      {wl && <WhitelistModal onClose={() => setWl(false)} />}
    </Card>
  );
}

type Result = { kind: "won"; ms: number; deaths: number; youWon: boolean; recorded: boolean; error?: string } | { kind: "timeout" };

function RushRoom({ code }: { code: string }) {
  const { state, refresh } = useGame();
  const { play } = useSound();
  const navigate = useNavigate();
  const [status, setStatus] = useState<RoomStatus>("lobby");
  const [seats, setSeats] = useState<[SeatView | null, SeatView | null]>([null, null]);
  const [countdownEnd, setCountdownEnd] = useState(0);
  const [paused, setPaused] = useState(false);
  const [fatal, setFatal] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [client, setClient] = useState<RushClient | null>(null);
  const [voiceTick, setVoiceTick] = useState(0);
  const [wl, setWl] = useState(false);
  const [copied, setCopied] = useState(false);
  const hud = useRef<HTMLDivElement>(null);
  const voiceRef = useRef<Voice | null>(null);
  const latestSeats = useRef<[SeatView | null, SeatView | null]>([null, null]);
  const [stageBanner, setStageBanner] = useState<{ n: number; of: number; stage: number } | null>(null);
  const shownLeg = useRef(-1);
  useTick(200);

  // Connect once per room.
  useEffect(() => {
    let c: RushClient | null = null;
    let cancelled = false;
    (async () => {
      const token = await rushToken(state?.profile.handle, state?.profile.level);
      if (cancelled) return;
      c = new RushClient(code, token, {
        onRoom: (s, st, cd, p) => {
          setStatus(s);
          setSeats(st);
          latestSeats.current = st;
          setPaused(p);
          if (s === "countdown") setCountdownEnd(performance.now() + cd);
          if (s === "lobby" || s === "countdown") setResult(null);
          const partner = st[c!.seat === 0 ? 1 : 0];
          if (!partner?.connected) voiceRef.current?.reset();
        },
        onEvent: (e) => {
          if (e.startsWith("death")) {
            play("error");
            const who = Number(e.split(":")[1]);
            const name = latestSeats.current[who]?.handle;
            flash(who === c!.seat ? pick(YOU_DIED) : `💀 @${name ?? "your partner"} ${pick(THEY_DIED)}`);
          }
          if (e === "stage") play("levelup");
          if (e === "trap:runaway") flash("The exit… ran away?! 🏃");
          if (e === "trap:invisible") flash("Wait, there's a block there? 👀");
        },
        onWon: (m) => {
          play("claim");
          setResult({ kind: "won", ms: m.ms, deaths: m.deaths, youWon: m.you_won, recorded: m.recorded, error: m.error });
          if (DEMO && m.you_won) markDemoRushWin();
          void refresh();
        },
        onTimeout: () => setResult({ kind: "timeout" }),
        onSignal: (d) => void voiceRef.current?.onSignal(d as never),
        onError: (msg, isFatal) => (isFatal ? setFatal(msg) : flash(msg)),
        onClose: () => setFatal((f) => f || "Disconnected from the room. Refresh to reconnect."),
      });
      c.connect();
      setClient(c);
      if (DEMO) (window as unknown as { __rush: RushClient }).__rush = c; // demo/testing hook only
      voiceRef.current = new Voice(
        false,
        () => fetchIce(token).catch(() => [{ urls: "stun:stun.cloudflare.com:3478" }]),
        (d) => c!.signal(d),
        () => setVoiceTick((n) => n + 1)
      );
    })();
    return () => {
      cancelled = true;
      c?.close();
      voiceRef.current?.close();
      voiceRef.current = null;
    };
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  // The second seat is the "polite" peer in voice negotiation.
  useEffect(() => {
    if (client && voiceRef.current) voiceRef.current.polite = client.seat === 1;
  }, [client, seats]);

  const flash = useCallback((m: string) => {
    setNote(m);
    setTimeout(() => setNote((n) => (n === m ? "" : n)), 2200);
  }, []);

  const me = client ? seats[client.seat] : null;
  const partner = client ? seats[client.seat === 0 ? 1 : 0] : null;
  const names = useMemo<[string, string]>(() => [seats[0]?.handle ?? "P1", seats[1]?.handle ?? "P2"], [seats]);
  const levels = useMemo<[number, number]>(() => [seats[0]?.level ?? 3, seats[1]?.level ?? 3], [seats]);
  const invite = `${window.location.origin}/rush/${code}`;
  const voice = voiceRef.current;
  void voiceTick;

  async function toggleVoice() {
    if (!voice || !client) return;
    try {
      if (!voice.micOn) {
        await voice.join();
        client.voice(true);
      } else {
        voice.leave();
        client.voice(false);
      }
    } catch {
      flash("Microphone blocked — allow mic access in your browser settings.");
    }
  }

  const onFrame = useCallback((w: World) => {
    // a banner with the stage's name each time a new stage starts
    if (w.status === "playing" && w.leg !== shownLeg.current) {
      shownLeg.current = w.leg;
      setStageBanner({ n: w.leg + 1, of: w.run.length, stage: w.stage });
      setTimeout(() => setStageBanner(null), 3200);
    }
    if (!hud.current) return;
    const s = Math.floor(w.stageTick / 60);
    const left = Math.max(0, 600 - s);
    hud.current.textContent = `Stage ${w.leg + 1}/${w.run.length} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} · ☠ ${w.deaths}`;
  }, []);

  if (fatal) {
    return (
      <Card>
        <h2>Can't join this room</h2>
        <p className="note bad">{fatal}</p>
        <div className="row-actions">
          <button className="btn" onClick={() => window.location.reload()}>Try again</button>
          <Link className="btn btn-white" to="/rush">New room</Link>
        </div>
      </Card>
    );
  }

  const inGame = status === "countdown" || status === "playing" || ((status === "won" || status === "timeout") && client?.predicted);
  const cdLeft = Math.max(0, Math.ceil((countdownEnd - performance.now()) / 1000));

  return (
    <>
      {!inGame && (
        <Card wide>
          <span className="eyebrow">Room {code}</span>
          <h2>{partner ? "Both here — ready up!" : "Invite your partner"}</h2>
          <div className="rush-seats">
            {[0, 1].map((i) => (
              <SeatCard key={i} seat={seats[i]} you={client?.seat === i} speaking={!!voice && (client?.seat === i ? voice.level("local") : voice.level("remote")) > 0.04} />
            ))}
          </div>

          {!partner && (
            <div className="rush-invite">
              <div className="copy-row">
                <input readOnly value={invite} onFocus={(e) => e.currentTarget.select()} />
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    try { await navigator.clipboard.writeText(invite); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no-op */ }
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <a
                className="btn btn-white"
                target="_blank"
                rel="noopener noreferrer"
                href={`https://x.com/intent/tweet?text=${encodeURIComponent(`Need a partner for Reptile Rush 🦎🪢 Join my room → ${invite}`)}`}
              >
                <XGlyph size={14} /> Invite on X
              </a>
              <small className="muted">Your partner must be Level 3 too.</small>
            </div>
          )}

          <div className="row-actions">
            <button className={`btn btn-white ${voice?.micOn ? "is-on" : ""}`} onClick={toggleVoice}>
              {voice?.micOn ? "🎙 Leave voice" : "🎙 Join voice"}
            </button>
            {voice?.micOn && (
              <button className="btn btn-white" onClick={() => voice.setMuted(!voice.muted)}>{voice.muted ? "Unmute" : "Mute"}</button>
            )}
            {voice?.needsTap && <button className="btn btn-white" onClick={() => voice.resumeAudio()}>🔊 Tap to hear partner</button>}
            <button
              className={`btn btn-lg ${me?.ready ? "btn-white" : ""}`}
              disabled={!partner}
              onClick={() => { play("select"); client?.ready(!me?.ready); }}
            >
              {!partner ? "Waiting for partner…" : me?.ready ? (partner.ready ? "Starting…" : "Waiting for partner…") : "I'm ready"}
            </button>
          </div>
          {note && <p className="note">{note}</p>}
          <button className="link-btn" onClick={() => navigate("/rush")}>Leave room</button>
        </Card>
      )}

      {inGame && client && (
        <div className="rush-play">
          <RushGame client={client} names={names} levels={levels} onFrame={onFrame} />
          <div className="rush-hud">
            <button className="hud-exit" aria-label="Leave match" onClick={() => { if (window.confirm("Leave this match? Your partner will be sent back to the lobby.")) navigate("/rush"); }}>×</button>
            <span ref={hud} className="rush-hud-text" />
            <button className={`hud-btn ${voice?.micOn ? (voice.muted ? "" : "is-on") : ""}`} onClick={() => (voice?.micOn ? voice.setMuted(!voice.muted) : toggleVoice())}>
              {voice?.micOn ? (voice.muted ? "🔇" : "🎙") : "🎙+"}
            </button>
            {partner?.voice && <span className={`hud-voice ${voice && voice.level("remote") > 0.04 ? "speaking" : ""}`}>@{partner.handle}</span>}
          </div>
          <div className="rush-keys">A/D move · W/Space jump · S/Shift anchor · anchor + jump = reel</div>
          {status === "countdown" && <div className="rush-countdown" key={cdLeft}>{cdLeft || "GO!"}</div>}
          {paused && <div className="rush-banner">Partner disconnected — waiting up to 60s…</div>}
          {stageBanner && status === "playing" && (
            <div className="rush-stage-banner" key={stageBanner.n}>
              <small>Stage {stageBanner.n} of {stageBanner.of}</small>
              <b>{STAGE_INFO.stages[stageBanner.stage]?.name}</b>
              <span>{STAGE_INFO.stages[stageBanner.stage]?.tagline}</span>
            </div>
          )}
          {note && <div className="rush-toast">{note}</div>}
          {voice?.needsTap && <button className="rush-banner tap" onClick={() => voice.resumeAudio()}>🔊 Tap to hear your partner</button>}

          {result && (
            <div className="modal-scrim">
              <div className="modal card center">
                {result.kind === "won" ? (
                  <>
                    <span className="eyebrow">Run cleared</span>
                    <Duo level={me?.level ?? 3} size={100} />
                    <h2>{result.youWon ? "GTD unlocked! 👑" : "Cleared!"}</h2>
                    <p>
                      {Math.floor(result.ms / 60000)}:{String(Math.floor((result.ms % 60000) / 1000)).padStart(2, "0")} · {result.deaths} falls
                      {partner ? ` · with @${partner.handle}` : ""}
                    </p>
                    {result.error && <p className="note bad">{result.error}</p>}
                    {result.youWon && (
                      <button className="btn btn-lg btn-block btn-gold" onClick={() => setWl(true)}>
                        {state?.allocation?.tier === "gtd" ? "View GTD spot" : "Submit wallet for GTD"}
                      </button>
                    )}
                    <button className="btn btn-white btn-block" onClick={() => client.again()}>Play again</button>
                  </>
                ) : (
                  <>
                    <span className="eyebrow">Time's up</span>
                    <h2>So close</h2>
                    <p>10 minutes ran out on this stage. Talk it through. You'll pick up from the stage you reached.</p>
                    <button className="btn btn-lg btn-block" onClick={() => client.again()}>Try again</button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {wl && <WhitelistModal onClose={() => setWl(false)} />}
    </>
  );
}

function SeatCard({ seat, you, speaking }: { seat: SeatView | null; you: boolean; speaking: boolean }) {
  if (!seat) {
    return (
      <div className="seat empty">
        <div className="seat-avatar">?</div>
        <b>Waiting…</b>
        <small>Share the invite link</small>
      </div>
    );
  }
  return (
    <div className={`seat ${seat.ready ? "is-ready" : ""} ${!seat.connected ? "is-away" : ""}`}>
      <div className={`seat-avatar ${speaking ? "speaking" : ""}`}>
        {seat.avatar_url ? <img src={seat.avatar_url} alt="" /> : <Gecko level={seat.level} size={56} />}
      </div>
      <b>@{seat.handle}{you ? " (you)" : ""}</b>
      <small>Lv {seat.level} · {levelName(seat.level)}{seat.won_before ? " · GTD ✓" : ""}</small>
      <span className="seat-tags">
        {seat.voice && <em>🎙 voice</em>}
        <em className={seat.ready ? "ok" : ""}>{seat.ready ? "Ready" : seat.connected ? "Not ready" : "Reconnecting…"}</em>
      </span>
    </div>
  );
}

const YOU_DIED = ["💀 You fell for it", "💀 Skill issue", "💀 You died. Again.", "💀 That one was on you", "💀 Ouch."];
const THEY_DIED = ["fell for it", "killed you both", "had a skill issue", "is the reason you died", "walked right into that"];
function pick(a: string[]) {
  return a[Math.floor(Math.random() * a.length)];
}
