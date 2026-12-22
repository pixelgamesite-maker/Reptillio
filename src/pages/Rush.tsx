import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useGame, useTick } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Shell } from "../components/Shell";
import { Gecko } from "../components/Gecko";
import { RushGame, StageBackdrop } from "../components/RushGame";
import { WhitelistModal } from "../components/WhitelistModal";
import { SocialTasks, useSocialTask } from "../components/SocialTasks";
import { CheckIcon, LockIcon, XGlyph } from "../components/Icons";
import { RushClient, createRoom, fetchIce, rushToken } from "../lib/rush";
import { PracticeClient } from "../lib/practice";
import { Voice } from "../lib/voice";
import { DEMO } from "../lib/supabase";
import { markDemoRushWin } from "../lib/demo";
import { RUSH_SKINS, cleanSkin, type RoomStatus, type RushSkin, type SeatView } from "../../shared/rush/protocol";
import { TILE, inExitNow, type World } from "../../shared/rush/sim";
import { STAGES, STAGE_INFO, randomRun } from "../../shared/rush/stage";

// ── little helpers ─────────────────────────────────────────────────────
const SKIN_KEY = "reptilio_skin";
const SKIN_NAMES: Record<RushSkin, string> = { green: "Leaf", pink: "Bubblegum", gold: "Sunburst", blue: "Lagoon" };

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

/**
 * One of you has been stuck well below the other near a wall for a couple of
 * seconds: explain the pull (once per stage). `me` = your seat online, or
 * null in practice.
 */
function usePullHint(flash: (m: string) => void, me: () => 0 | 1 | null) {
  const since = useRef(0);
  const shownForLeg = useRef(-1);
  return useCallback((w: World) => {
    if (w.status !== "playing" || shownForLeg.current === w.leg) return;
    const [a, b] = w.players;
    const upper = a.y < b.y ? 0 : 1;
    const stuck = Math.abs(a.y - b.y) >= 3 * TILE && Math.abs(a.x - b.x) < 6 * TILE && a.grounded && b.grounded;
    since.current = stuck ? since.current + 1 : 0;
    if (since.current < 150) return;
    shownForLeg.current = w.leg;
    const seat = me();
    flash(
      seat === null
        ? "Stuck below? Hold toward the wall, and walk the top gecko away from the edge to pull it up 🪢"
        : seat === upper
          ? "Walk away from the edge to pull your partner up 🪢 (they hold toward the wall)"
          : "Hold toward the wall: your partner walks away from the edge to pull you up 🪢"
    );
  }, [flash, me]);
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

/**
 * Rush plays best sideways. On Android we can go full-screen and lock to
 * landscape (needs a tap, so it's called from the Ready/Practice buttons);
 * iPhones don't allow that, so a "turn your phone" screen asks instead.
 */
const isTouch = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
function goLandscape() {
  if (!isTouch()) return;
  const el = document.documentElement as HTMLElement & { requestFullscreen?: (o?: FullscreenOptions) => Promise<void> };
  const lock = () => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.("landscape").catch(() => undefined);
  if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen({ navigationUI: "hide" }).then(lock).catch(() => undefined);
  else void lock();
}
function leaveFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
}
function RotateHint() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="rotate-hint" role="dialog" aria-label="Turn your phone sideways">
      <div className="rotate-phone" aria-hidden="true"><span /></div>
      <b>Turn your phone sideways</b>
      <p>Reptile Rush plays best in landscape.</p>
      <button className="link-btn" onClick={() => setDismissed(true)}>Play upright anyway</button>
    </div>
  );
}

// ── layout: title, the duo on a floating island, one control bar ─────────
/** Everyone plays as the same full-body gecko (there are no levels any more). */
const GECKO_LEVEL = 3;
const GECKO_LEVELS: [number, number] = [GECKO_LEVEL, GECKO_LEVEL];

function Lobby({ onHelp, island, dock }: { onHelp: () => void; island: ReactNode; dock: ReactNode }) {
  const [stage] = useState(() => Math.floor(Math.random() * STAGES.length));
  const { state } = useGame();
  const won = !!state?.rush?.won;
  return (
    <div className="arena">
      <StageBackdrop stage={stage} />
      <div className="arena-shade" aria-hidden="true" />
      <div className="rh">
        <div className="rh-top">
          <span className={`rh-pill ${won ? "is-won" : ""}`}>
            {won ? <CheckIcon size={16} /> : <LockIcon size={14} />}
            {won ? "GTD unlocked" : "Win together → GTD"}
          </span>
          <button className="rh-help" onClick={onHelp}>How to play</button>
        </div>
        <div className="rh-title">
          <h1 className="rh-logo"><span>Reptile</span><span>Rush</span></h1>
          <p>2 geckos · 1 rope · {STAGE_INFO.perRun} random stages · no checkpoints</p>
        </div>
        {island}
        <div className="rh-dock card">{dock}</div>
      </div>
    </div>
  );
}

type Fighter = { level: number; skin: RushSkin; handle?: string; ready?: boolean; away?: boolean; speaking?: boolean };

/** The two geckos roped together on a floating island (with a colour picker for yours). */
function Island({ me, partner, onSkin }: {
  me: Fighter;
  /** null = an empty spot waiting for a partner; undefined = just you */
  partner?: Fighter | null;
  onSkin?: (s: RushSkin) => void;
}) {
  const pSkin = partner && partner.skin === me.skin ? (me.skin === "pink" ? "green" : "pink") : partner?.skin;
  return (
    <div className="island-wrap">
      <div className="island">
        <div className={`isl-gecko ${me.ready ? "is-ready" : ""} ${me.speaking ? "is-speaking" : ""}`}>
          {me.ready && <span className="isl-flag">READY</span>}
          <Gecko level={GECKO_LEVEL} skin={me.skin} size={partner !== undefined ? 150 : 190} animated />
        </div>
        {partner !== undefined && (
          <>
            <svg viewBox="0 0 120 40" className="isl-rope" aria-hidden="true"><path d="M4 8 Q60 46 116 8" /></svg>
            {partner ? (
              <div className={`isl-gecko ${partner.ready ? "is-ready" : ""} ${partner.away ? "is-away" : ""} ${partner.speaking ? "is-speaking" : ""}`}>
                {partner.ready && <span className="isl-flag">READY</span>}
                <Gecko level={GECKO_LEVEL} skin={pSkin as RushSkin} size={150} animated flip />
              </div>
            ) : (
              <div className="isl-gecko is-ghost">
                <Gecko level={GECKO_LEVEL} size={150} flip />
                <span className="ghost-plus">?</span>
              </div>
            )}
          </>
        )}
        <div className="isl-rock" aria-hidden="true" />
        <div className="isl-signs">
          <span className="isl-sign">{me.handle ? `@${me.handle}` : "You"}</span>
          {partner !== undefined && <span className={`isl-sign ${partner ? "" : "is-empty"}`}>{partner ? `@${partner.handle}` : "Your partner"}</span>}
        </div>
      </div>
      {onSkin && (
        <div className="swatches" role="radiogroup" aria-label="Your gecko's colour">
          {RUSH_SKINS.map((s) => (
            <button key={s} role="radio" aria-checked={me.skin === s} title={SKIN_NAMES[s]} className={me.skin === s ? "is-on" : ""} style={{ background: `var(--skin-${s})` }} onClick={() => onSkin(s)} />
          ))}
        </div>
      )}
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

        </ul>
        <ul className="how-list">
          <li><b>You're roped together.</b> You can never get more than 7 tiles apart.</li>
          <li>Stand on your partner's head to reach high ledges. Plates hold gates open.</li>
          <li><b>Partner stuck below a wall?</b> They hold toward the wall, you walk away from the edge: you dig in and the rope pulls them up.</li>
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
/** "/" (signed in) and /rush/:code */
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
  const { state, loading, tasks, rushUnlocked, tasksLeft } = useGame();
  const navigate = useNavigate();
  const { play } = useSound();
  const [skin, setSkin] = useSkin();
  const [mode, setMode] = useState<"online" | "practice">("online");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const social = useSocialTask(setErr);
  const [join, setJoin] = useState("");
  const [help, setHelp] = useState(false);
  const [wl, setWl] = useState(false);

  const locked = signedIn && !!state && !rushUnlocked;
  const won = !!state?.rush?.won;

  async function create() {
    setBusy(true);
    setErr("");
    try {
      const token = await rushToken(state?.profile.handle, rushUnlocked);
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
    ? () => { goLandscape(); onPractice(); }
    : !signedIn
      ? () => signInWithX("/")
      : loading || !state
        ? null
        : locked
          ? social.next && !social.busy ? () => social.doTask(social.next!.key, social.next!.href) : null
          : busy
            ? null
            : create;
  useEnter(primary);

  return (
    <>
      <Lobby
        onHelp={() => setHelp(true)}
        island={<Island me={{ level: GECKO_LEVEL, skin, handle: state?.profile.handle }} partner={mode === "online" && !locked ? null : undefined} onSkin={setSkin} />}
        dock={
          <>
            <div className="dock-main">
              <div className="seg" role="tablist" aria-label="Mode">
                <button role="tab" aria-selected={mode === "online"} className={mode === "online" ? "is-on" : ""} onClick={() => setMode("online")}>
                  <i className="live-dot" /> Online duo
                </button>
                <button role="tab" aria-selected={mode === "practice"} className={mode === "practice" ? "is-on" : ""} onClick={() => setMode("practice")}>
                  Practice
                </button>
              </div>
              {locked && mode === "online" ? (
                <div className="unlock">
                  <p className="unlock-title"><LockIcon size={15} /> Do these on X to unlock online play <small>{tasks.length - tasksLeft}/{tasks.length}</small></p>
                  <SocialTasks onError={setErr} />
                </div>
              ) : (
              <p className="dock-copy">
                {mode === "practice"
                  ? "Learn the stages alone: WASD drives one gecko, the arrow keys the other. Doesn't count toward GTD."
                  : !signedIn
                    ? "Sign in with X, do the quick social tasks, then clear the run with a friend. You both win GTD."
                    : won
                        ? "You've already won GTD. Play again to help a friend get theirs."
                        : "Create a room, send the link to a friend, and clear it together. You both win GTD."}
              </p>
              )}
            </div>
            <div className="dock-side">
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
                  <input className="input" value={join} onChange={(e) => setJoin(e.target.value)} placeholder="Room code" maxLength={8} aria-label="Room code" />
                  <button className="btn btn-white" type="submit">Join</button>
                </form>
              )}
              {won && mode === "online" && state?.allocation?.tier !== "gtd" && (
                <button className="btn btn-gold" onClick={() => setWl(true)}>Submit wallet</button>
              )}
              {locked && mode === "online" ? (
                <button className="go-btn is-locked" disabled={!primary} onClick={() => primary?.()} aria-label="Do the next social task">
                  <LockIcon size={20} /> {tasks.length - tasksLeft}/{tasks.length}
                </button>
              ) : (
                <button className="go-btn" disabled={!primary} onClick={() => primary?.()}>
                  {mode === "online" && !signedIn ? <><XGlyph size={18} /> Sign in</> : <>{mode === "practice" ? "Practice" : busy ? "…" : "Play"} <span className="go-tri" aria-hidden="true" /></>}
                </button>
              )}
            </div>
            {err && <p className="note bad dock-err">{err}</p>}
          </>
        }
      />
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {wl && <WhitelistModal onClose={() => setWl(false)} />}
    </>
  );
}

// ── practice ───────────────────────────────────────────────────────────
function PracticeGame({ onExit }: { onExit: () => void }) {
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
  const pullHint = usePullHint(flash, useCallback(() => null, []));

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
    pullHint(w);
    if (hud.current) hud.current.textContent = `Practice · Stage ${w.leg + 1}/${w.run.length} · ☠ ${w.deaths}`;
  }, [done, exitHint, pullHint]);

  const level = GECKO_LEVEL;
  const skins = useMemo<[RushSkin, RushSkin]>(() => [skin, skin === "pink" ? "green" : "pink"], [skin]);

  return (
    <div className="rush-play">
      <RotateHint />
      <RushGame client={client} names={["WASD", "ARROWS"]} levels={GECKO_LEVELS} skins={skins} onFrame={onFrame} />
      <div className="rush-hud">
        <button className="hud-exit" aria-label="Leave practice" onClick={() => { leaveFullscreen(); onExit(); }}>×</button>
        <span ref={hud} className="rush-hud-text" />
        <button className="hud-btn" title="Restart this stage (R)" onClick={restart}>↻</button>
      </div>
      <div className="rush-keys">WASD = left gecko · arrows = right gecko · R = restart stage</div>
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
            <Island me={{ level, skin, handle: "you" }} partner={{ level, skin: skins[1], handle: "also you" }} />
            <h2>Now do it for real</h2>
            <p>{Math.floor(done.ms / 60000)}:{String(Math.floor((done.ms % 60000) / 1000)).padStart(2, "0")} · {done.deaths} falls</p>
            <button className="btn btn-lg btn-block" onClick={() => { leaveFullscreen(); onExit(); }}>Back to the lobby</button>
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
  const { state, refresh, rushUnlocked, tasks, tasksLeft } = useGame();
  const { signedIn, signInWithX } = useAuth();
  const [taskErr, setTaskErr] = useState("");
  const social = useSocialTask(setTaskErr);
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
  const clientRef = useRef<RushClient | null>(null);
  clientRef.current = client;
  const pullHint = usePullHint(flash, useCallback(() => clientRef.current?.seat ?? null, []));

  const canJoin = signedIn && !!state && rushUnlocked;

  // Connect once per room.
  useEffect(() => {
    if (!canJoin) return;
    let c: RushClient | null = null;
    let cancelled = false;
    (async () => {
      const token = await rushToken(state?.profile.handle, rushUnlocked);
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
    pullHint(w);
    if (!hud.current) return;
    const s = Math.floor(w.stageTick / 60);
    const left = Math.max(0, 600 - s);
    hud.current.textContent = `Stage ${w.leg + 1}/${w.run.length} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} · ☠ ${w.deaths}`;
  }, [exitHint, pullHint]);

  const inGame = status === "countdown" || status === "playing" || ((status === "won" || status === "timeout") && client?.predicted);
  const cdLeft = Math.max(0, Math.ceil((countdownEnd - performance.now()) / 1000));
  const readyAction = !inGame && partner && client && !fatal ? () => { if (!me?.ready) goLandscape(); client.ready(!me?.ready); } : null;
  useEnter(readyAction);

  if (!inGame) {
    const blocker = !signedIn ? "signin" : state && !rushUnlocked ? "tasks" : fatal ? "fatal" : null;
    const myLevel = GECKO_LEVEL;

    return (
      <>
        <Lobby
          onHelp={() => setHelp(true)}
          island={
            <Island
              me={{ level: myLevel, skin, handle: me?.handle ?? state?.profile.handle, ready: me?.ready, speaking: !!voice && voice.level("local") > 0.04 }}
              partner={
                blocker
                  ? undefined
                  : partner
                    ? { level: GECKO_LEVEL, skin: cleanSkin(partner.skin, "pink"), handle: partner.handle, ready: partner.ready, away: !partner.connected, speaking: !!voice && voice.level("remote") > 0.04 }
                    : null
              }
              onSkin={blocker ? undefined : setSkin}
            />
          }
          dock={
            <>
              <div className="dock-main">
                <div className="room-chip"><small>Room</small><b>{code}</b></div>
                {blocker === "tasks" ? (
                <div className="unlock">
                  <p className="unlock-title"><LockIcon size={15} /> Do these on X to join this room <small>{tasks.length - tasksLeft}/{tasks.length}</small></p>
                  <SocialTasks onError={setTaskErr} />
                  {taskErr && <p className="note bad">{taskErr}</p>}
                </div>
                ) : (
                <p className="dock-copy">
                  {blocker === "signin"
                    ? "Sign in with X to join this room."
                    : blocker === "fatal"
                        ? fatal
                        : !partner
                          ? "Send the link to a friend. They'll need to do the quick X tasks too."
                          : me?.ready && partner.ready
                            ? "Starting…"
                            : me?.ready
                              ? `Waiting for @${partner.handle} to ready up.`
                              : partner.ready
                                ? `@${partner.handle} is ready. Your turn!`
                                : "Both here. Talk it through, then ready up."}
                </p>
                )}
              </div>
              <div className="dock-side">
                {blocker === "signin" && <button className="go-btn" onClick={() => signInWithX(`/rush/${code}`)}><XGlyph size={18} /> Sign in</button>}
                {blocker === "tasks" && (
                  <button
                    className="go-btn is-locked"
                    disabled={!social.next || !!social.busy}
                    onClick={() => social.next && social.doTask(social.next.key, social.next.href)}
                    aria-label="Do the next social task"
                  >
                    <LockIcon size={20} /> {tasks.length - tasksLeft}/{tasks.length}
                  </button>
                )}
                {blocker === "fatal" && (
                  <>
                    <button className="btn" onClick={() => window.location.reload()}>Try again</button>
                    <Link className="btn btn-white" to="/">New room</Link>
                  </>
                )}
                {!blocker && (
                  <>
                    {!partner && (
                      <>
                        <button
                          className="btn btn-white"
                          onClick={async () => {
                            try { await navigator.clipboard.writeText(invite); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no-op */ }
                          }}
                        >
                          {copied ? "Link copied" : "Copy invite link"}
                        </button>
                        <a
                          className="btn btn-white btn-sq"
                          aria-label="Invite on X"
                          target="_blank"
                          rel="noopener noreferrer"
                          href={`https://x.com/intent/tweet?text=${encodeURIComponent(`Need a partner for Reptile Rush 🦎🪢 Join my room → ${invite}`)}`}
                        >
                          <XGlyph size={16} />
                        </a>
                      </>
                    )}
                    <button className={`btn ${voice?.micOn ? "" : "btn-white"}`} onClick={toggleVoice}>{voice?.micOn ? "🎙 On" : "🎙 Voice"}</button>
                    {voice?.micOn && <button className="btn btn-white" onClick={() => voice.setMuted(!voice.muted)}>{voice.muted ? "Unmute" : "Mute"}</button>}
                    {voice?.needsTap && <button className="btn btn-white" onClick={() => voice.resumeAudio()}>🔊 Hear partner</button>}
                    <button className={`go-btn ${me?.ready ? "is-ready" : ""}`} disabled={!readyAction} onClick={() => readyAction?.()}>
                      {!partner ? "Waiting…" : me?.ready ? "Cancel" : <>Ready <span className="go-tri" aria-hidden="true" /></>}
                    </button>
                  </>
                )}
              </div>
              <div className="dock-foot">
                {note && <span className="note">{note}</span>}
                <button className="link-btn" onClick={() => navigate("/")}>Leave room</button>
              </div>
            </>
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
          <RotateHint />
          <RushGame client={client} names={names} levels={GECKO_LEVELS} skins={skins} onFrame={onFrame} />
          <div className="rush-hud">
            <button className="hud-exit" aria-label="Leave match" onClick={() => { if (window.confirm("Leave this match? Your partner will be sent back to the lobby.")) { leaveFullscreen(); navigate("/"); } }}>×</button>
            <span ref={hud} className="rush-hud-text" />
            <button className="hud-btn" title="Restart this stage (R)" aria-label="Restart this stage" onClick={restart}>↻</button>
            <button className={`hud-btn ${voice?.micOn ? (voice.muted ? "" : "is-on") : ""}`} onClick={() => (voice?.micOn ? voice.setMuted(!voice.muted) : toggleVoice())}>
              {voice?.micOn ? (voice.muted ? "🔇" : "🎙") : "🎙+"}
            </button>
            {partner?.voice && <span className={`hud-voice ${voice && voice.level("remote") > 0.04 ? "speaking" : ""}`}>@{partner.handle}</span>}
          </div>
          <div className="rush-keys">A/D move · W/Space jump · R = restart stage</div>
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
                    <Island
                      me={{ level: GECKO_LEVEL, skin: cleanSkin(me?.skin, "green"), handle: me?.handle }}
                      partner={partner ? { level: GECKO_LEVEL, skin: cleanSkin(partner.skin, "pink"), handle: partner.handle } : undefined}
                    />
                    <h2>{result.youWon ? "GTD unlocked! 👑" : "Cleared!"}</h2>
                    <p className="muted">{Math.floor(result.ms / 60000)}:{String(Math.floor((result.ms % 60000) / 1000)).padStart(2, "0")} · {result.deaths} falls</p>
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
