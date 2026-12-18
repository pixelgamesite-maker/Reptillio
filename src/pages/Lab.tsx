import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { LEVELS, levelName } from "../lib/game";
import { useGame } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Shell } from "../components/Shell";
import { ActivityPanel } from "../components/ActivityPanel";
import { QuizModal } from "../components/QuizModal";
import { WhitelistModal } from "../components/WhitelistModal";
import { Gecko, ItemArt } from "../components/Gecko";
import { CheckIcon, DnaIcon, WalletIcon } from "../components/Icons";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Toast = { id: number; msg: string; tone: "good" | "bad" };
type Phase = "idle" | "charge" | "burst" | "reveal";

/**
 * The Lab, kept simple: your gecko with ONE button that always does the next
 * thing (buy the specimen, then evolve), and a card of ways to earn DNA.
 */
export default function Lab() {
  const { state, loading, error, nextReqs, canEvolve, run, setState } = useGame();
  const { play } = useSound();

  const [quizOpen, setQuizOpen] = useState(false);
  const [wlOpen, setWlOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [busy, setBusy] = useState(false);
  const [evolvedTo, setEvolvedTo] = useState<number | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [welcome, setWelcome] = useState(false);
  const toastId = useRef(0);

  // One-time welcome for a brand-new egg.
  useEffect(() => {
    if (!state) return;
    const k = `reptilio_welcomed_${state.profile.reptilio_id}`;
    try {
      if (!localStorage.getItem(k) && state.profile.level === 1 && state.earned === 0) setWelcome(true);
      localStorage.setItem(k, "1");
    } catch {
      /* no-op */
    }
  }, [state?.profile.reptilio_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const message = useCallback((msg: string, tone: "good" | "bad" = "good") => {
    const id = ++toastId.current;
    setToast({ id, msg, tone });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 3600);
  }, []);

  if (loading || !state) {
    return (
      <Shell>
        <div className="center-fill">
          <Gecko level={1} size={130} animated />
          <p>{error || "Warming up the Lab…"}</p>
        </div>
      </Shell>
    );
  }

  const level = state.profile.level;
  const info = LEVELS[level - 1];
  const fcfsLvl = state.config.fcfs_level ?? 3;
  const rushWon = !!state.rush?.won;
  const need = nextReqs.find((r) => r.have < r.need) ?? null; // the specimen still to buy
  const spec = nextReqs[0]?.item ?? null;
  const short = need ? Math.max(0, need.item.price - state.balance) : 0;
  const progress = level >= 6 ? 1 : canEvolve ? 1 : need ? Math.min(1, state.balance / Math.max(1, need.item.price)) : 0;
  const wlEligible = level >= fcfsLvl || rushWon;
  const wlAction = wlEligible && (!state.allocation || (state.allocation.tier === "fcfs" && rushWon));

  async function evolve() {
    if (!canEvolve || phase !== "idle") return;
    const t0 = Date.now();
    setPhase("charge");
    const res = await run(() => api.evolve(), () => undefined); // hold the new state until the flash
    if (!res.ok) {
      setPhase("idle");
      message(res.error, "bad");
      return;
    }
    await sleep(Math.max(0, 1400 - (Date.now() - t0)));
    setPhase("burst");
    play("levelup");
    await sleep(380);
    setState(res.data.state);
    setPhase("reveal");
    await sleep(1100);
    setPhase("idle");
    setEvolvedTo(res.data.new_level);
  }

  async function buy() {
    if (!need || short > 0) return;
    setBusy(true);
    const res = await run(() => api.purchase(need.item.key));
    setBusy(false);
    if (res.ok) message(`${need.item.name} collected. Time to evolve!`);
    else message(res.error, "bad");
  }

  return (
    <Shell>
      <div className="lab2">
        <main className={`pet-card phase-${phase}`}>
          <div className="pet-head">
            <span className="lvl-badge"><b>LV {level}</b> {info.name}</span>
          </div>

          <div className="stage-pet">
            <div className="stage-rays" aria-hidden="true" />
            <Gecko key={level} level={level} size={240} animated className={phase === "reveal" ? "pop-in" : ""} />
            <div className="stage-shadow" aria-hidden="true" />
            {phase === "burst" && <div className="stage-flash" aria-hidden="true" />}
          </div>

          {level < 6 && spec ? (
            <div className="next-box">
              <div className="next-row">
                <span className="next-art"><ItemArt k={spec.key} size={52} /></span>
                <div className="next-text">
                  <small>Next: {levelName(level + 1)}</small>
                  <b>{canEvolve ? `${spec.name} collected` : `Needs ${spec.name}`}</b>
                  {!canEvolve && <div className="bar"><span style={{ width: `${Math.max(3, progress * 100)}%` }} /></div>}
                </div>
                <span className="next-price">{canEvolve ? <CheckIcon size={18} /> : <><DnaIcon size={14} /> {state.balance}/{spec.price}</>}</span>
              </div>
              {canEvolve ? (
                <button className="btn btn-lg btn-block btn-gold evolve-btn is-ready" disabled={phase !== "idle"} onClick={evolve}>
                  {phase !== "idle" ? "Evolving…" : `Evolve to ${levelName(level + 1)}`}
                </button>
              ) : short > 0 ? (
                <button className="btn btn-lg btn-block btn-white" disabled>Earn {short} more DNA</button>
              ) : (
                <button className="btn btn-lg btn-block" disabled={busy} onClick={buy}>
                  {busy ? "Collecting…" : `Buy ${spec.name} · ${spec.price} DNA`}
                </button>
              )}
            </div>
          ) : (
            <p className="apex-note">Apex reached. Your lineage is complete.</p>
          )}

          <ol className="track" aria-label="Evolution track">
            {LEVELS.map((l) => (
              <li key={l.level} className={`${l.level <= level ? "on" : ""} ${l.level === level ? "cur" : ""}`}>
                <span className="track-pet"><Gecko level={l.level} size={34} /></span>
                <small>{l.name}</small>
                {l.level === fcfsLvl && <em>FCFS</em>}
              </li>
            ))}
          </ol>

          {wlEligible && (
            <button className={`wl-cta ${wlAction ? "is-live" : ""} ${state.allocation ? "is-claimed" : ""}`} onClick={() => setWlOpen(true)}>
              <WalletIcon size={18} />
              <span>
                {state.allocation
                  ? `${state.allocation.tier.toUpperCase()} #${state.allocation.number}${wlAction ? " · Upgrade to GTD" : " · Secured"}`
                  : `Submit your wallet for ${rushWon ? "GTD" : "FCFS"}`}
              </span>
            </button>
          )}
        </main>

        <aside className="earn-card" aria-label="Earn DNA">
          <header className="panel-head">
            <h2>Earn DNA</h2>
          </header>
          <ActivityPanel onOpenQuiz={() => setQuizOpen(true)} onMessage={message} />
        </aside>
      </div>

      {toast && <div key={toast.id} className={`toast ${toast.tone}`} role="status">{toast.msg}</div>}
      {quizOpen && <QuizModal onClose={() => setQuizOpen(false)} />}
      {wlOpen && <WhitelistModal onClose={() => setWlOpen(false)} />}

      {evolvedTo && (
        <div className="modal-scrim" onClick={(e) => e.target === e.currentTarget && setEvolvedTo(null)}>
          <div className="modal card center" role="dialog" aria-modal="true">
            <span className="eyebrow">Evolution complete</span>
            <Gecko level={evolvedTo} size={170} animated className="pop-in" />
            <h2>{levelName(evolvedTo)}</h2>
            <p>{LEVELS[evolvedTo - 1].blurb}</p>
            {evolvedTo === fcfsLvl && (
              <div className="unlocks">
                <span className="tag tag-green">FCFS unlocked</span>
                <span className="tag tag-gold">Reptile Rush unlocked</span>
              </div>
            )}
            {evolvedTo === fcfsLvl ? (
              <button className="btn btn-lg btn-block" onClick={() => { setEvolvedTo(null); setWlOpen(true); }}>Submit wallet for FCFS</button>
            ) : (
              <button className="btn btn-lg btn-block" onClick={() => setEvolvedTo(null)}>Keep evolving</button>
            )}
          </div>
        </div>
      )}

      {welcome && (
        <div className="modal-scrim">
          <div className="modal card center" role="dialog" aria-modal="true">
            <Gecko level={1} size={140} animated />
            <h2>Your egg has arrived</h2>
            <ol className="steps">
              <li><b>Earn DNA</b> with the daily check-in, the quiz and missions.</li>
              <li><b>Buy the specimen</b> your egg needs, then <b>evolve</b>.</li>
              <li>At <b>Level 3</b> you can claim FCFS. Beat <b>Reptile Rush</b> with a friend for GTD.</li>
            </ol>
            <button className="btn btn-lg btn-block" onClick={() => setWelcome(false)}>Let's go</button>
          </div>
        </div>
      )}
    </Shell>
  );
}
