import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { LEVELS, levelName } from "../lib/game";
import { useGame } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Shell } from "../components/Shell";
import { ItemsPanel } from "../components/ItemsPanel";
import { ActivityPanel } from "../components/ActivityPanel";
import { QuizModal } from "../components/QuizModal";
import { WhitelistModal } from "../components/WhitelistModal";
import { Gecko, ItemArt } from "../components/Gecko";
import { CheckIcon, DnaIcon, WalletIcon } from "../components/Icons";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Toast = { id: number; msg: string; tone: "good" | "bad" };
type Phase = "idle" | "charge" | "burst" | "reveal";

/** The Lab: your gecko in the middle, Specimens on the left, Earn on the right (tabs on phones). */
export default function Lab() {
  const { state, loading, error, nextReqs, canEvolve, run, setState } = useGame();
  const { play } = useSound();

  const [tab, setTab] = useState<"earn" | "evolve">("earn");
  const [quizOpen, setQuizOpen] = useState(false);
  const [wlOpen, setWlOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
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

  async function evolve() {
    if (!canEvolve || phase !== "idle") return;
    window.scrollTo({ top: 0, behavior: "smooth" });
    const t0 = Date.now();
    setPhase("charge");
    play("select");
    const res = await run(() => api.evolve(), () => undefined); // hold the new state until the flash
    if (!res.ok) {
      setPhase("idle");
      play("error");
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
  const missingCost = nextReqs.reduce((s, r) => s + Math.max(0, r.need - r.have) * r.item.price, 0);
  const progress = level >= 6 || canEvolve || missingCost === 0 ? 1 : Math.min(1, state.balance / missingCost);
  const wlEligible = level >= fcfsLvl || rushWon;
  const wlAction = wlEligible && (!state.allocation || (state.allocation.tier === "fcfs" && rushWon));
  const nextBuyable = nextReqs.find((r) => r.have < r.need);

  return (
    <Shell className="lab-shell">
      <div className="lab">
        <aside className={`panel panel-evolve ${tab === "evolve" ? "is-tab" : ""}`} aria-label="Specimens">
          <header className="panel-head">
            <h2>Specimens</h2>
            {canEvolve && <span className="tag tag-gold">Ready to evolve</span>}
          </header>
          <ItemsPanel onMessage={message} />
        </aside>

        <main className={`stage phase-${phase}`}>
          <div className="stage-top">
            <span className="lvl-badge"><b>LV {level}</b> {info.name}</span>
            <span className="stage-id">{state.profile.reptilio_id}</span>
          </div>

          <div className="stage-pet">
            <div className="stage-rays" aria-hidden="true" />
            <Gecko key={level} level={level} size={250} animated className={phase === "reveal" ? "pop-in" : ""} />
            <div className="stage-shadow" aria-hidden="true" />
            {phase === "burst" && <div className="stage-flash" aria-hidden="true" />}
          </div>
          <p className="stage-blurb">{info.blurb}</p>

          {level < 6 ? (
            <div className="evolve-box">
              <div className="evolve-top">
                <span>Next: <b>{levelName(level + 1)}</b></span>
                <span className="muted">{Math.round(progress * 100)}%</span>
              </div>
              <div className="bar big"><span style={{ width: `${Math.max(3, progress * 100)}%` }} /></div>
              <div className="reqs">
                {nextReqs.map((r) => (
                  <button key={r.item.key} className={`req ${r.have >= r.need ? "has" : ""}`} onClick={() => setTab("evolve")} title={r.item.name}>
                    <ItemArt k={r.item.key} size={30} />
                    <span>{r.item.name}{r.need > 1 ? ` ×${r.need}` : ""}</span>
                    {r.have >= r.need ? <CheckIcon size={14} /> : <small><DnaIcon size={12} />{r.item.price}</small>}
                  </button>
                ))}
              </div>
              <button className={`btn btn-lg btn-block evolve-btn ${canEvolve ? "btn-gold is-ready" : ""}`} disabled={!canEvolve || phase !== "idle"} onClick={evolve}>
                {phase !== "idle" ? "Evolving…" : canEvolve ? `Evolve to ${levelName(level + 1)}` : nextBuyable && state.balance >= nextBuyable.item.price ? "Buy the specimen first" : "Earn more DNA"}
              </button>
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

          <button className={`wl-cta ${wlAction ? "is-live" : ""} ${state.allocation ? "is-claimed" : ""}`} onClick={() => setWlOpen(true)}>
            <WalletIcon size={18} />
            <span>
              {state.allocation
                ? `${state.allocation.tier.toUpperCase()} #${state.allocation.number}${wlAction ? " · Upgrade to GTD" : " · Secured"}`
                : wlEligible
                  ? `Submit your wallet for ${rushWon ? "GTD" : "FCFS"}`
                  : `Whitelist unlocks at Level ${fcfsLvl} · ${levelName(fcfsLvl)}`}
            </span>
          </button>
        </main>

        <aside className={`panel panel-earn ${tab === "earn" ? "is-tab" : ""}`} aria-label="Earn DNA">
          <header className="panel-head">
            <h2>Earn DNA</h2>
            <span className="tag"><DnaIcon size={14} /> {state.balance}</span>
          </header>
          <ActivityPanel onOpenQuiz={() => setQuizOpen(true)} onMessage={message} />
        </aside>

        <div className="lab-tabs" role="tablist" aria-label="Lab sections">
          <button role="tab" aria-selected={tab === "earn"} className={tab === "earn" ? "is-active" : ""} onClick={() => setTab("earn")}>
            Earn DNA{!state.checked_in_today && state.campaign_open && <i className="dot" />}
          </button>
          <button role="tab" aria-selected={tab === "evolve"} className={tab === "evolve" ? "is-active" : ""} onClick={() => setTab("evolve")}>
            Specimens{canEvolve && <i className="dot" />}
          </button>
        </div>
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
            <span className="eyebrow">Specimen {state.profile.reptilio_id}</span>
            <Gecko level={1} size={140} animated />
            <h2>Your Genesis Egg has arrived</h2>
            <ol className="steps">
              <li><b>Earn DNA.</b> Check in, take the quiz and finish missions.</li>
              <li><b>Collect specimens.</b> Each one feeds your next evolution.</li>
              <li><b>Evolve.</b> Hunter (Level 3) gets FCFS. Beat Reptile Rush with a friend for GTD.</li>
            </ol>
            <button className="btn btn-lg btn-block" onClick={() => { setWelcome(false); setTab("earn"); }}>Start earning</button>
          </div>
        </div>
      )}
    </Shell>
  );
}
