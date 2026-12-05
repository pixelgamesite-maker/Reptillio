import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useGame, useTick } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Shell } from "../components/Shell";
import { Gecko } from "../components/Gecko";
import { RushGame, StageBackdrop } from "../components/RushGame";
import { WhitelistModal } from "../components/WhitelistModal";
import { CheckIcon, LockIcon, XGlyph } from "../components/Icons";
import { RushClient, createRoom, fetchIce, rushToken } from "../lib/rush";
import { PracticeClient } from "../lib/practice";
import { Voice } from "../lib/voice";
import { DEMO } from "../lib/supabase";
import { markDemoRushWin } from "../lib/demo";
import { levelName } from "../lib/game";
import { RUSH_SKINS, cleanSkin, type RoomStatus, type RushSkin, type SeatView } from "../../shared/rush/protocol";
import { inExitNow, type World } from "../../shared/rush/sim";
import { STAGES, STAGE_INFO, randomRun } from "../../shared/rush/stage";

// ── little helpers ─────────────────────────────────────────────────────
const SKIN_KEY = "reptilio_skin";
const SKIN_NAMES: Record<RushSkin, string> = { green: "Leaf", pink: "Bubblegum", gold: "Sunburst", blue: "Lagoon" };
const STAGE_COLORS = ["#7ed957", "#ff8a6b", "#6b7682", "#8fdcff", "#a98aff"];

function useSkin(): [RushSkin, (s: RushSkin) => void] {
  const [skin, set] = useState<RushSkin>(() => {
    try {
      return cleanSkin(localStorage.getItem(SKIN_KEY), "green");
    } catch {
      return "green";
    }
  });
  const save = useCallback((s: RushSkin) => {
    set(s);
    try {
      localStorage.setItem(SKIN_KEY, s);
    } catch {
      /* no-op */
    }
  }, []);
  return [skin, save];
}

/** Enter = the big button, unless you're typing in a field. */
function useEnter(fn: (() => void) | null) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (document.querySelector(".modal-scrim")) return;
      if (ref.current) {
        e.preventDefault();
        ref.current();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}

/**
 * "Restart stage": for when you've got yourselves stuck. Tap twice (or press R
 * twice) so nobody restarts by accident. Sends both of you back to the start.
 */
function useRestart(doRestart: () => void, flash: (m: string) => void) {
  const armed = useRef(0);
  const press = useCallback(() => {
    const now = performance.now();
    if (now - armed.current < 2500) {
      armed.current = 0;
      doRestart();
    } else {
      armed.current = now;
      flash("Stuck? Press ↻ again to restart the stage");
    }
  }, [doRestart, flash]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.code === "KeyR" && !e.repeat && !(document.activeElement instanceof HTMLInputElement)) press();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [press]);
  return press;
}

/** If one of you waits in the exit for a while, remind you both need to be in it. */
function useExitHint(flash: (m: string) => void) {
  const since = useRef(0);
  const shownForLeg = useRef(-1);
  return useCallback((w: World) => {
    if (w.status !== "playing") return;
    const a = inExitNow(w, 0), b = inExitNow(w, 1);
    if (a !== b) {
      since.current++;
      if (since.current > 120 && shownForLeg.current !== w.leg) {
        shownForLeg.current = w.leg;
        flash("Both of you need to be in the exit at the same time 🚪");
      }
    } else since.current = 0;
  }, [flash]);
}

// ── layout ─────────────────────────────────────────────────────────────
function Arena({ left, center, right }: { left: ReactNode; center: ReactNode; right: ReactNode }) {
  const [stage] = useState(() => Math.floor(Math.random() * STAGES.length));
  return (
    <div className="arena">
      <StageBackdrop stage={stage} />
      <div className="arena-shade" aria-hidden="true" />
      <div className="arena-grid">
        <aside className="arena-left">{left}</aside>
        <div className="arena-center">{center}</div>
        <aside className="arena-right">{right}</aside>
      </div>
    </div>
  );
}

type Fighter = { level: number; skin: RushSkin; handle?: string; ready?: boolean; away?: boolean; speaking?: boolean };

/** The geckos on their podium, in the middle of the lobby. */
function Podium({ me, partner, onSkin, sub }: {
  me: Fighter;
  /** null = an empty spot waiting for a partner; undefined = no partner shown */
  partner?: Fighter | null;
  onSkin?: (s: RushSkin) => void;
  sub?: string;
}) {
  const cycle = (d: number) => {
    if (!onSkin) return;
    const i = RUSH_SKINS.indexOf(me.skin);
    onSkin(RUSH_SKINS[(i + d + RUSH_SKINS.length) % RUSH_SKINS.length]);
  };
  return (
    <div className="podium">
      <div className={`podium-stage ${partner !== undefined ? "is-duo" : ""}`}>
        <div className={`fighter ${me.ready ? "is-ready" : ""} ${me.speaking ? "is-speaking" : ""}`}>
          {me.ready && <span className="fighter-flag">READY</span>}
          <Gecko level={Math.max(3, me.level)} skin={me.skin} size={partner !== undefined ? 170 : 220} animated />
        </div>
        {partner !== undefined && (
          <>
            <svg viewBox="0 0 120 40" className="podium-rope" aria-hidden="true"><path d={partner ? "M4 10 Q60 44 116 10" : "M4 10 Q40 30 70 26"} /></svg>
            {partner ? (
              <div className={`fighter ${partner.ready ? "is-ready" : ""} ${partner.away ? "is-away" : ""} ${partner.speaking ? "is-speaking" : ""}`}>
                {partner.ready && <span className="fighter-flag">READY</span>}
                <Gecko level={Math.max(3, partner.level)} skin={partner.skin === me.skin ? (me.skin === "pink" ? "green" : "pink") : partner.skin} size={170} animated flip />
                <span className="fighter-name">@{partner.handle}</span>
              </div>
            ) : (
              <div className="fighter is-ghost">
                <Gecko level={3} size={170} flip />
                <span className="ghost-plus">+</span>
                <span className="fighter-name">Waiting for a partner</span>
              </div>
            )}
          </>
        )}
        <div className="podium-base" aria-hidden="true" />
      </div>
      <h1 className="podium-name">{me.handle ? `@${me.handle}` : "Reptile Rush"}</h1>
      <p className="podium-sub">{sub ?? `Your gecko · Lv ${me.level} ${levelName(me.level)}`}</p>
      {onSkin && (
        <div className="skin-picker">
          <button className="btn btn-white btn-sq" onClick={() => cycle(-1)} aria-label="Previous colour">‹</button>
          <span className="skin-current">
            <i style={{ background: `var(--skin-${me.skin})` }} />
            {SKIN_NAMES[me.skin]}
          </span>
          <button className="btn btn-white btn-sq" onClick={() => cycle(1)} aria-label="Next colour">›</button>
        </div>
      )}
    </div>
  );
}

function ProfileCard({ onHelp }: { onHelp: () => void }) {
  const { state } = useGame();
  const { signedIn } = useAuth();
  const p = state?.profile;
  const won = !!state?.rush?.won;
  return (
    <div className="card arena-card profile-card">
      {signedIn && p ? (
        <div className="pc-head">
          <span className="pc-avatar">{p.avatar_url ? <img src={p.avatar_url} alt="" /> : <Gecko level={p.level} size={54} />}</span>
          <div>
            <b>@{p.handle}</b>
            <span className="pc-lvl"><em>LV {p.level}</em> {levelName(p.level)}</span>
          </div>
        </div>
      ) : (
        <div className="pc-head"><span className="pc-avatar"><Gecko level={3} size={54} /></span><div><b>Guest</b><span className="pc-lvl">Sign in to play</span></div></div>
      )}
      <div className={`pc-gtd ${won ? "is-won" : ""}`}>
        {won ? <CheckIcon size={18} /> : <LockIcon size={16} />}
        <div>
          <b>{won ? "GTD unlocked" : "GTD locked"}</b>
          <small>{won ? `Cleared${state?.rush?.partner ? ` with @${state.rush.partner}` : ""}` : `Clear ${STAGE_INFO.perRun} stages with a friend`}</small>
        </div>
      </div>
      <div className="pc-section">
        <div className="pc-section-head"><span>Stage pool</span><em>{STAGE_INFO.perRun} random per run</em></div>
        <ul className="pc-stages">
          {STAGE_INFO.stages.map((s, i) => (
            <li key={s.name}><i style={{ background: STAGE_COLORS[i] }} />{s.name}</li>
          ))}
        </ul>
      </div>
      <button className="btn btn-white btn-block" onClick={onHelp}>How to play</button>
    </div>
  );
}

function HowToPlay({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card" role="dialog" aria-modal="true" aria-label="How to play">
        <button className="modal-x" onClick={onClose} aria-label="Close">×</button>
        <span className="eyebrow">Reptile Rush</span>
        <h2>How to play</h2>
        <ul className="keys">
          <li><kbd>A</kbd><kbd>D</kbd><span>Move</span></li>
          <li><kbd>W</kbd><kbd>Space</kbd><span>Jump</span></li>
          <li><kbd>S</kbd><kbd>Shift</kbd><span>Anchor: become a fixed point (hold, on the ground)</span></li>
          <li><kbd>S</kbd>+<kbd>W</kbd><span>Reel your partner in while anchored</span></li>
        </ul>
        <ul className="how-list">
          <li><b>You're roped together.</b> You can never get more than 7 tiles apart.</li>
          <li>Stand on your partner's head to reach high ledges. Plates hold gates open.</li>
          <li><b>Every stage trolls you.</b> Floors drop, spikes pop, blocks lie, exits run away. One exit is a fake.</li>
          <li><b>No checkpoints.</b> One death sends you both back to the start of the stage.</li>
          <li><b>Both of you</b> must stand in the exit at the same time.</li>
          <li><b>Stuck?</b> Press ↻ (or R) twice to restart the stage.</li>
          <li><b>Practice</b> lets you try the stages alone: WASD drives one gecko, the arrow keys the other.</li>
        </ul>
      </div>
    </div>
  );
}

// ── page ───────────────────────────────────────────────────────────────
/** /rush and /rush/:code */
export default function Rush() {
  const { code } = useParams();
  const [practice, setPractice] = useState(false);
  return (
    <Shell className="rush-shell">
      {practice ? <PracticeGame onExit={() => setPractice(false)} /> : code ? <RushRoom code={code.toUpperCase()} /> : <RushHome onPractice={() => setPractice(true)} />}
    </Shell>
  );
}

function RushHome({ onPractice }: { onPractice: () => void }) {
  const { signedIn, signInWithX } = useAuth();
  const { state, loading } = useGame();
  const navigate = useNavigate();
  const { play } = useSound();
  const [skin, setSkin] = useSkin();
  const [mode, setMode] = useState<"online" | "practice">("online");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [join, setJoin] = useState("");
  const [help, setHelp] = useState(false);
  const [wl, setWl] = useState(false);

  const minLevel = state?.config.rush_min_level ?? 3;
  const level = state?.profile.level ?? 3;
  const locked = signedIn && !!state && level < minLevel;
  const won = !!state?.rush?.won;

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

  const primary = mode === "practice"
    ? () => { play("select"); onPractice(); }
    : !signedIn
      ? () => signInWithX("/rush")
      : loading || !state
        ? null
        : locked
          ? () => navigate("/")
          : busy
            ? null
            : create;
  useEnter(primary);

  return (
    <>
      <Arena
        left={<ProfileCard onHelp={() => setHelp(true)} />}
        center={
          <Podium
            me={{ level, skin, handle: state?.profile.handle }}
            partner={mode === "online" && !locked ? null : undefined}
            onSkin={setSkin}
            sub={!signedIn ? "A two-player rage platformer" : undefined}
          />
        }
        right={
          <div className="card arena-card mode-card">
            <div className="mode-title">
              <b>REPTILE RUSH</b>
              <span className="tag tag-gold">{mode === "online" ? "DUO" : "SOLO"}</span>
            </div>
            <div className="seg" role="tablist" aria-label="Mode">
              <button role="tab" aria-selected={mode === "online"} className={mode === "online" ? "is-on" : ""} onClick={() => setMode("online")}>
                <i className="live-dot" /> Online duo
              </button>
              <button role="tab" aria-selected={mode === "practice"} className={mode === "practice" ? "is-on" : ""} onClick={() => setMode("practice")}>
                Practice
              </button>
            </div>

            {mode === "online" ? (
              <p className="mode-copy">
                {!signedIn
                  ? "Sign in with X, invite a friend and clear the run together. You both win GTD."
                  : locked
                    ? `Reach Level ${minLevel} (${levelName(minLevel)}) in the Lab to unlock online play. You can practise now.`
                    : won
                      ? "You've already won GTD. Play again to help a friend get theirs."
                      : `Invite a friend and clear ${STAGE_INFO.perRun} random stages together. You both win GTD.`}
              </p>
            ) : (
              <p className="mode-copy">Learn the stages on your own. WASD drives one gecko, the arrow keys the other (on phones, tap SWAP). Practice doesn't count toward GTD.</p>
            )}

            {won && mode === "online" && state?.allocation?.tier !== "gtd" && (
              <button className="btn btn-gold btn-block" onClick={() => setWl(true)}>Submit wallet for GTD</button>
            )}

            <button className={`play-btn ${locked && mode === "online" ? "is-locked" : ""}`} disabled={!primary} onClick={() => primary?.()}>
              <span className="play-label">
                {mode === "practice" ? "PRACTICE" : !signedIn ? "SIGN IN" : locked ? "LOCKED" : busy ? "…" : "PLAY"}
              </span>
              <span className="play-key">
                {mode === "online" && !signedIn ? <XGlyph size={20} /> : locked && mode === "online" ? <LockIcon size={20} /> : <>→<kbd>Enter</kbd></>}
              </span>
            </button>
            {locked && mode === "online" && <Link className="link-btn" to="/">Go to the Lab</Link>}

            {mode === "online" && signedIn && !locked && (
              <form
                className="join-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const c = join.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
                  if (c.length === 6) navigate(`/rush/${c}`);
                  else setErr("Room codes are 6 letters or numbers.");
                }}
              >
                <input className="input" value={join} onChange={(e) => setJoin(e.target.value)} placeholder="Got a room code?" maxLength={8} aria-label="Room code" />
                <button className="btn btn-white" type="submit">Join</button>
              </form>
            )}
            {err && <p className="note bad">{err}</p>}
            <small className="fine center">Voice chat is built in. Use headphones to avoid echo.</small>
          </div>
        }
      />
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {wl && <WhitelistModal onClose={() => setWl(false)} />}
    </>
  );
}

// ── practice ───────────────────────────────────────────────────────────
function PracticeGame({ onExit }: { onExit: () => void }) {
  const { state } = useGame();
  const { play } = useSound();
  const [skin] = useSkin();
  const [note, setNote] = useState("");
  const [done, setDone] = useState<{ ms: number; deaths: number } | null>(null);
  const [stageBanner, setStageBanner] = useState<{ n: number; of: number; stage: number } | null>(null);
  const shownLeg = useRef(-1);
  const hud = useRef<HTMLSpanElement>(null);
  const flash = useCallback((m: string) => {
    setNote(m);
    setTimeout(() => setNote((n) => (n === m ? "" : n)), 2000);
  }, []);
  const [client, setClient] = useState(() => makeClient());
  const restart = useRestart(useCallback(() => client.restart(), [client]), flash);
  const exitHint = useExitHint(flash);

  function makeClient() {
    return new PracticeClient(randomRun(), (e) => {
      if (e.startsWith("death")) { play("error"); flash(pick(YOU_DIED)); }
      if (e.startsWith("restart")) flash("↻ Back to the start of the stage");
      if (e === "stage") play("levelup");
      if (e === "trap:runaway") flash("The exit… ran away?! 🏃");
      if (e === "trap:invisible") flash("Wait, there's a block there? 👀");
      if (e === "win") play("claim");
    });
  }

  const onFrame = useCallback((w: World) => {
    if (w.status === "playing" && w.leg !== shownLeg.current) {
      shownLeg.current = w.leg;
      setStageBanner({ n: w.leg + 1, of: w.run.length, stage: w.stage });
      setTimeout(() => setStageBanner(null), 3200);
    }
    if (w.status === "won" && !done) setDone({ ms: Math.round((w.tick / 60) * 1000), deaths: w.deaths });
    exitHint(w);
    if (hud.current) hud.current.textContent = `Practice · Stage ${w.leg + 1}/${w.run.length} · ☠ ${w.deaths}`;
  }, [done, exitHint]);

  const level = state?.profile.level ?? 3;
  const skins = useMemo<[RushSkin, RushSkin]>(() => [skin, skin === "pink" ? "green" : "pink"], [skin]);

  return (
    <div className="rush-play">
      <RushGame client={client} names={["WASD", "ARROWS"]} levels={[Math.max(3, level), Math.max(3, level)]} skins={skins} onFrame={onFrame} />
      <div className="rush-hud">
        <button className="hud-exit" aria-label="Leave practice" onClick={onExit}>×</button>
        <span ref={hud} className="rush-hud-text" />
        <button className="hud-btn" title="Restart this stage (R)" onClick={restart}>↻</button>
      </div>
      <div className="rush-keys">WASD = left gecko · arrows = right gecko · S/↓ anchor · anchor + jump = reel · R = restart stage</div>
      {stageBanner && (
        <div className="rush-stage-banner" key={stageBanner.n}>
          <small>Practice · stage {stageBanner.n} of {stageBanner.of}</small>
          <b>{STAGE_INFO.stages[stageBanner.stage]?.name}</b>
          <span>{STAGE_INFO.stages[stageBanner.stage]?.tagline}</span>
        </div>
      )}
      {note && <div className="rush-toast">{note}</div>}
      {done && (
        <div className="modal-scrim">
          <div className="modal card center">
            <span className="eyebrow">Practice run cleared</span>
            <Podium me={{ level, skin }} partner={{ level, skin: skins[1], handle: "you again" }} sub="Now do it for real, with a friend." />
            <p>{Math.floor(done.ms / 60000)}:{String(Math.floor((done.ms % 60000) / 1000)).padStart(2, "0")} · {done.deaths} falls</p>
            <button className="btn btn-lg btn-block" onClick={onExit}>Back to the lobby</button>
            <button className="btn btn-white btn-block" onClick={() => { shownLeg.current = -1; setDone(null); setClient(makeClient()); }}>Practice again</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── an online room ─────────────────────────────────────────────────────
type Result = { kind: "won"; ms: number; deaths: number; youWon: boolean; recorded: boolean; error?: string } | { kind: "timeout" };

function RushRoom({ code }: { code: string }) {
  const { state, refresh } = useGame();
  const { signedIn, signInWithX } = useAuth();
  const { play } = useSound();
  const navigate = useNavigate();
  const [skin, setSkinLocal] = useSkin();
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
  const [help, setHelp] = useState(false);
  const [copied, setCopied] = useState(false);
  const hud = useRef<HTMLSpanElement>(null);
  const voiceRef = useRef<Voice | null>(null);
  const latestSeats = useRef<[SeatView | null, SeatView | null]>([null, null]);
  const [stageBanner, setStageBanner] = useState<{ n: number; of: number; stage: number } | null>(null);
  const shownLeg = useRef(-1);
  useTick(200);

  const flash = useCallback((m: string) => {
    setNote(m);
    setTimeout(() => setNote((n) => (n === m ? "" : n)), 2200);
  }, []);
  const restart = useRestart(useCallback(() => client?.restart(), [client]), flash);
  const exitHint = useExitHint(flash);

  const canJoin = signedIn && !!state && state.profile.level >= (state.config.rush_min_level ?? 3);

  // Connect once per room.
  useEffect(() => {
    if (!canJoin) return;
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
          if (s === "lobby") shownLeg.current = -1;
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
          if (e.startsWith("restart")) {
            const who = Number(e.split(":")[1]);
            flash(who === c!.seat ? "↻ You restarted the stage" : `↻ @${latestSeats.current[who]?.handle ?? "your partner"} restarted the stage`);
          }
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
      }, skin);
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
  }, [code, canJoin]); // eslint-disable-line react-hooks/exhaustive-deps

  // The second seat is the "polite" peer in voice negotiation.
  useEffect(() => {
    if (client && voiceRef.current) voiceRef.current.polite = client.seat === 1;
  }, [client, seats]);

  const me = client ? seats[client.seat] : null;
  const partner = client ? seats[client.seat === 0 ? 1 : 0] : null;
  const names = useMemo<[string, string]>(() => [seats[0]?.handle ?? "P1", seats[1]?.handle ?? "P2"], [seats]);
  const levels = useMemo<[number, number]>(() => [seats[0]?.level ?? 3, seats[1]?.level ?? 3], [seats]);
  const skins = useMemo<[RushSkin, RushSkin]>(() => [cleanSkin(seats[0]?.skin, "green"), cleanSkin(seats[1]?.skin, "pink")], [seats]);
  const invite = `${window.location.origin}/rush/${code}`;
  const voice = voiceRef.current;
  void voiceTick;

  const setSkin = (s: RushSkin) => {
    setSkinLocal(s);
    client?.setSkin(s);
  };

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
      flash("Microphone blocked. Allow mic access in your browser settings.");
    }
  }

  const onFrame = useCallback((w: World) => {
    // a banner with the stage's name each time a new stage starts
    if (w.status === "playing" && w.leg !== shownLeg.current) {
      shownLeg.current = w.leg;
      setStageBanner({ n: w.leg + 1, of: w.run.length, stage: w.stage });
      setTimeout(() => setStageBanner(null), 3200);
    }
    exitHint(w);
    if (!hud.current) return;
    const s = Math.floor(w.stageTick / 60);
    const left = Math.max(0, 600 - s);
    hud.current.textContent = `Stage ${w.leg + 1}/${w.run.length} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} · ☠ ${w.deaths}`;
  }, [exitHint]);

  const inGame = status === "countdown" || status === "playing" || ((status === "won" || status === "timeout") && client?.predicted);
  const cdLeft = Math.max(0, Math.ceil((countdownEnd - performance.now()) / 1000));
  const readyAction = !inGame && partner && client && !fatal ? () => { play("select"); client.ready(!me?.ready); } : null;
  useEnter(readyAction);

  if (!inGame) {
    const minLevel = state?.config.rush_min_level ?? 3;
    const tooLow = !!state && state.profile.level < minLevel;
    const blocker = !signedIn ? "signin" : tooLow ? "level" : fatal ? "fatal" : null;
    const myLevel = me?.level ?? state?.profile.level ?? 3;

    return (
      <>
        <Arena
          left={
            <div className="arena-left-stack">
              <ProfileCard onHelp={() => setHelp(true)} />
            </div>
          }
          center={
            <Podium
              me={{ level: myLevel, skin, handle: me?.handle ?? state?.profile.handle, ready: me?.ready, speaking: !!voice && voice.level("local") > 0.04 }}
              partner={
                blocker
                  ? undefined
                  : partner
                    ? { level: partner.level, skin: cleanSkin(partner.skin, "pink"), handle: partner.handle, ready: partner.ready, away: !partner.connected, speaking: !!voice && voice.level("remote") > 0.04 }
                    : null
              }
              onSkin={blocker ? undefined : setSkin}
              sub={partner ? `Lv ${myLevel} ${levelName(myLevel)} + @${partner.handle} · Lv ${partner.level} ${levelName(partner.level)}` : undefined}
            />
          }
          right={
            <div className="card arena-card mode-card">
              <div className="mode-title">
                <b>ROOM</b>
                <span className="room-code">{code}</span>
              </div>

              {blocker === "signin" && (
                <>
                  <p className="mode-copy">Sign in with X to join this room.</p>
                  <button className="play-btn" onClick={() => signInWithX(`/rush/${code}`)}><span className="play-label">SIGN IN</span><span className="play-key"><XGlyph size={20} /></span></button>
                </>
              )}
              {blocker === "level" && (
                <>
                  <p className="mode-copy">Reptile Rush opens at Level {minLevel} ({levelName(minLevel)}). Your friend's invite will still work once you get there.</p>
                  <Link className="play-btn" to="/"><span className="play-label">LAB</span><span className="play-key">→</span></Link>
                </>
              )}
              {blocker === "fatal" && (
                <>
                  <p className="note bad">{fatal}</p>
                  <div className="row-actions">
                    <button className="btn" onClick={() => window.location.reload()}>Try again</button>
                    <Link className="btn btn-white" to="/rush">New room</Link>
                  </div>
                </>
              )}

              {!blocker && (
                <>
                  {!partner ? (
                    <>
                      <p className="mode-copy">Send this link to a friend who's Level {minLevel} or higher.</p>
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
                        className="btn btn-white btn-block"
                        target="_blank"
                        rel="noopener noreferrer"
                        href={`https://x.com/intent/tweet?text=${encodeURIComponent(`Need a partner for Reptile Rush 🦎🪢 Join my room → ${invite}`)}`}
                      >
                        <XGlyph size={14} /> Invite on X
                      </a>
                    </>
                  ) : (
                    <p className="mode-copy">
                      {me?.ready && partner.ready ? "Starting…" : me?.ready ? `Waiting for @${partner.handle} to ready up.` : partner.ready ? `@${partner.handle} is ready. Your turn!` : "Both here. Talk it through, then ready up."}
                    </p>
                  )}

                  <div className="voice-row">
                    <button className={`btn btn-sm ${voice?.micOn ? "" : "btn-white"}`} onClick={toggleVoice}>
                      {voice?.micOn ? "🎙 In voice" : "🎙 Join voice"}
                    </button>
                    {voice?.micOn && (
                      <button className="btn btn-sm btn-white" onClick={() => voice.setMuted(!voice.muted)}>{voice.muted ? "Unmute" : "Mute"}</button>
                    )}
                    {voice?.needsTap && <button className="btn btn-sm btn-white" onClick={() => voice.resumeAudio()}>🔊 Hear partner</button>}
                  </div>

                  <button className={`play-btn ${me?.ready ? "is-ready" : ""}`} disabled={!readyAction} onClick={() => readyAction?.()}>
                    <span className="play-label">{!partner ? "WAITING…" : me?.ready ? "CANCEL" : "READY"}</span>
                    <span className="play-key">→<kbd>Enter</kbd></span>
                  </button>
                  {note && <p className="note">{note}</p>}
                </>
              )}
              <button className="link-btn" onClick={() => navigate("/rush")}>Leave room</button>
            </div>
          }
        />
        {help && <HowToPlay onClose={() => setHelp(false)} />}
        {wl && <WhitelistModal onClose={() => setWl(false)} />}
      </>
    );
  }

  return (
    <>
      {client && (
        <div className="rush-play">
          <RushGame client={client} names={names} levels={levels} skins={skins} onFrame={onFrame} />
          <div className="rush-hud">
            <button className="hud-exit" aria-label="Leave match" onClick={() => { if (window.confirm("Leave this match? Your partner will be sent back to the lobby.")) navigate("/rush"); }}>×</button>
            <span ref={hud} className="rush-hud-text" />
            <button className="hud-btn" title="Restart this stage (R)" aria-label="Restart this stage" onClick={restart}>↻</button>
            <button className={`hud-btn ${voice?.micOn ? (voice.muted ? "" : "is-on") : ""}`} onClick={() => (voice?.micOn ? voice.setMuted(!voice.muted) : toggleVoice())}>
              {voice?.micOn ? (voice.muted ? "🔇" : "🎙") : "🎙+"}
            </button>
            {partner?.voice && <span className={`hud-voice ${voice && voice.level("remote") > 0.04 ? "speaking" : ""}`}>@{partner.handle}</span>}
          </div>
          <div className="rush-keys">A/D move · W/Space jump · S/Shift anchor · anchor + jump = reel · R = restart stage</div>
          {status === "countdown" && <div className="rush-countdown" key={cdLeft}>{cdLeft || "GO!"}</div>}
          {paused && <div className="rush-banner">Partner disconnected. Waiting up to 60s…</div>}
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
                    <Podium
                      me={{ level: me?.level ?? 3, skin: cleanSkin(me?.skin, "green") }}
                      partner={partner ? { level: partner.level, skin: cleanSkin(partner.skin, "pink"), handle: partner.handle } : undefined}
                      sub={`${Math.floor(result.ms / 60000)}:${String(Math.floor((result.ms % 60000) / 1000)).padStart(2, "0")} · ${result.deaths} falls`}
                    />
                    <h2>{result.youWon ? "GTD unlocked! 👑" : "Cleared!"}</h2>
                    {result.error && <p className="note bad">{result.error}</p>}
                    {result.youWon && (
                      <button className="btn btn-lg btn-block btn-gold" onClick={() => setWl(true)}>
                        {state?.allocation?.tier === "gtd" ? "View GTD spot" : "Submit wallet for GTD"}
                      </button>
                    )}
                    <button className="btn btn-white btn-block" onClick={() => client.again()}>Back to the lobby</button>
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

const YOU_DIED = ["💀 You fell for it", "💀 Skill issue", "💀 You died. Again.", "💀 That one was on you", "💀 Ouch."];
const THEY_DIED = ["fell for it", "killed you both", "had a skill issue", "is the reason you died", "walked right into that"];
function pick(a: string[]) {
  return a[Math.floor(Math.random() * a.length)];
}
