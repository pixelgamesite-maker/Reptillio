import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { fmtLeft } from "../lib/game";
import { useGame, useTick } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Gecko } from "./Gecko";
import { CalendarIcon, CheckIcon, DnaIcon, LockIcon, QuizIcon, XGlyph } from "./Icons";

/** Earn: daily check-in, the timed quiz, X missions, Reptile Rush and invites. */
export function ActivityPanel({ onOpenQuiz, onMessage }: {
  onOpenQuiz: () => void;
  onMessage: (msg: string, tone?: "good" | "bad") => void;
}) {
  const { state, tasks, run, now } = useGame();
  const { play } = useSound();
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useTick(1000);

  if (!state) return null;
  const cfg = state.config;
  const t = now();

  const checkinLeft = new Date(state.next_checkin_at).getTime() - t;
  const quizNext = state.quiz.next_at ? new Date(state.quiz.next_at).getTime() : 0;
  const quizRunning = !!state.quiz.open && new Date(state.quiz.open.expires_at).getTime() > t;
  const quizReady = quizRunning || !quizNext || quizNext <= t;
  const cooldownMs = (cfg.quiz_cooldown_minutes ?? 300) * 60_000;
  const quizProgress = quizReady ? 1 : 1 - (quizNext - t) / cooldownMs;

  async function checkin() {
    setBusy("checkin");
    const res = await run(() => api.checkin(), (v) => v.state);
    setBusy(null);
    if (res.ok) {
      play("purchase");
      onMessage(`Checked in · +${res.data.paid} DNA`, "good");
    } else {
      play("error");
      onMessage(res.error, "bad");
    }
  }

  async function doTask(key: string, href: string | null, label: string) {
    play("select");
    if (href) window.open(href, "_blank", "noopener,noreferrer");
    setBusy(key);
    const res = await run(() => api.completeTask(key));
    setBusy(null);
    if (res.ok) onMessage(`${label} · done`, "good");
    else onMessage(res.error, "bad");
  }

  const refLink = `${window.location.origin}/?ref=${state.profile.reptilio_id}`;
  async function copyRef() {
    try {
      await navigator.clipboard.writeText(refLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* no-op */
    }
  }

  const doneSet = new Set(state.tasks_done);
  const disabled = !state.campaign_open;
  const missionsDone = tasks.filter((x) => doneSet.has(x.key)).length;

  return (
    <div className="panel-body">
      {disabled && <p className="note bad">The campaign has ended, so earning is closed. You can still evolve and submit your wallet.</p>}

      <div className="rows">
        <section className={`row ${state.checked_in_today ? "is-done" : "is-live"}`}>
          <span className="row-icon tone-green"><CalendarIcon /></span>
          <div className="row-text">
            <b>Daily check-in</b>
            <small>{state.checked_in_today ? `Next in ${fmtLeft(checkinLeft)}` : "Ready to collect"}</small>
          </div>
          <button className="btn btn-sm" onClick={checkin} disabled={disabled || state.checked_in_today || busy === "checkin"}>
            {state.checked_in_today ? <CheckIcon size={16} /> : `+${cfg.checkin_points ?? 50}`}
          </button>
        </section>

        <section className={`row ${quizReady ? "is-live" : ""}`}>
          <span className="row-icon tone-sky"><QuizIcon /></span>
          <div className="row-text">
            <b>Crypto history quiz</b>
            <small>
              {quizRunning
                ? "In progress. Jump back in!"
                : quizReady
                  ? `1 question · ${cfg.quiz_seconds ?? 60}s · +${cfg.quiz_reward ?? 60} DNA`
                  : `Next quiz in ${fmtLeft(quizNext - t)}`}
            </small>
            {!quizReady && <div className="bar"><span style={{ width: `${Math.max(4, quizProgress * 100)}%` }} /></div>}
          </div>
          <button className="btn btn-sm btn-sky" onClick={() => { play("select"); onOpenQuiz(); }} disabled={disabled || !quizReady}>
            {quizRunning ? "Resume" : quizReady ? "Play" : <LockIcon size={15} />}
          </button>
        </section>
      </div>
      <p className="fine">{state.quiz.correct}/{state.quiz.answered} correct so far · a new quiz every {Math.round((cfg.quiz_cooldown_minutes ?? 300) / 60)}h</p>

      <div className="sub-head">
        <h3>Missions</h3>
        <span className="count">{missionsDone}/{tasks.length}</span>
      </div>
      <ul className="missions">
        {tasks.map((task) => {
          const done = doneSet.has(task.key);
          return (
            <li key={task.key}>
              <button className={`mission ${done ? "is-done" : ""}`} disabled={done || disabled || busy === task.key} onClick={() => doTask(task.key, task.href, task.label)}>
                <span className="mission-check">{done ? <CheckIcon size={14} /> : <XGlyph size={12} />}</span>
                <span className="mission-label">{task.label}</span>
                <span className="mission-pts"><DnaIcon size={13} />{task.points}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <RushCard level={state.profile.level} minLevel={cfg.rush_min_level ?? 3} won={!!state.rush?.won} />

      <div className="sub-head"><h3>Invite friends</h3></div>
      <div className="invite">
        <p>+{cfg.referral_points ?? 50} DNA for each friend who reaches <b>Juvenile</b> (up to {cfg.referral_max_rewarded ?? 10}).</p>
        <div className="copy-row">
          <input readOnly value={refLink} onFocus={(e) => e.currentTarget.select()} />
          <button className="btn btn-sm" onClick={copyRef}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <small className="fine">{state.referrals.joined} joined · {state.referrals.rewarded} paid out</small>
      </div>
    </div>
  );
}

function RushCard({ level, minLevel, won }: { level: number; minLevel: number; won: boolean }) {
  const locked = level < minLevel && !won;
  const inner = (
    <>
      <span className="rush-card-art" aria-hidden="true">
        <Gecko level={Math.max(3, level)} size={54} />
        <svg viewBox="0 0 40 20" className="rush-card-rope"><path d="M2 6 Q20 22 38 6" /></svg>
        <Gecko level={Math.max(3, level)} skin="pink" size={54} flip />
      </span>
      <span className="rush-card-text">
        <small>{won ? "GTD unlocked" : "Upgrade to GTD"}</small>
        <b>Reptile Rush</b>
        <em>{won ? "You cleared it. Submit your wallet from the Lab." : locked ? `Reach Level ${minLevel} to unlock` : "Beat it with a friend. You both get GTD."}</em>
      </span>
      <span className="rush-card-go">{locked ? <LockIcon size={18} /> : won ? <CheckIcon size={18} /> : "Play"}</span>
    </>
  );
  return locked ? (
    <div className="rush-card is-locked" aria-disabled="true">{inner}</div>
  ) : (
    <Link to="/rush" className={`rush-card ${won ? "is-won" : ""}`}>{inner}</Link>
  );
}
