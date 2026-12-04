import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { CampaignStats, LeaderRow } from "../lib/game";
import { LEVELS, levelName } from "../lib/game";
import { useGame } from "../hooks/useGame";
import { Shell } from "../components/Shell";
import { Gecko } from "../components/Gecko";
import { DnaIcon } from "../components/Icons";

/** Leaderboard: who's furthest along, and how full the whitelist pools are. */
export default function Den() {
  const { state } = useGame();
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [stats, setStats] = useState<CampaignStats | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    Promise.all([api.leaderboard(50), api.stats()])
      .then(([r, s]) => {
        setRows(r);
        setStats(s);
      })
      .catch((e: Error) => setErr(e.message));
  }, []);

  const maxBar = stats ? Math.max(1, ...Object.values(stats.by_level)) : 1;

  return (
    <Shell>
      <div className="page">
        <div className="page-head">
          <h1>Leaderboard</h1>
          <p>Ranked by evolution level, then by who got there first.</p>
        </div>

        {stats && (
          <section className="stats">
            <div className="stat card">
              <small>Players</small>
              <b>{stats.players.toLocaleString()}</b>
            </div>
            <Pool label="FCFS spots" taken={stats.fcfs_taken} limit={stats.fcfs_limit} />
            <Pool label="GTD spots" taken={stats.gtd_taken} limit={stats.gtd_limit} gold />
            <div className="stat card">
              <small>Rush clears</small>
              <b>{(stats.rush_matches ?? 0).toLocaleString()}</b>
            </div>
          </section>
        )}

        {stats && (
          <section className="levels card" aria-label="Players by level">
            {LEVELS.map((l) => {
              const n = stats.by_level[l.level] ?? 0;
              return (
                <div key={l.level} className="lv-col">
                  <em>{n}</em>
                  <span className="lv-track"><span className="lv-bar" style={{ height: `${Math.max(4, (n / maxBar) * 100)}%` }} /></span>
                  <Gecko level={l.level} size={34} />
                  <small>{l.name}</small>
                </div>
              );
            })}
          </section>
        )}

        <section className="board card">
          {err && <p className="note bad">{err}</p>}
          {!rows && !err && <p className="muted pad">Loading…</p>}
          {rows && rows.length === 0 && <p className="muted pad">No geckos yet. Be the first.</p>}
          {rows && rows.length > 0 && (
            <ol>
              {rows.map((r) => {
                const me = state?.profile.reptilio_id === r.reptilio_id;
                return (
                  <li key={r.reptilio_id} className={`board-row ${me ? "is-me" : ""} ${r.rank <= 3 ? `top top-${r.rank}` : ""}`}>
                    <span className="board-rank">{r.rank}</span>
                    <span className="board-pet"><Gecko level={r.level} size={40} /></span>
                    <span className="board-who">
                      <b>@{r.handle}</b>
                      <small>{r.reptilio_id}</small>
                    </span>
                    <span className="board-lvl">Lv {r.level} <span>{levelName(r.level)}</span></span>
                    <span className="board-dna"><DnaIcon size={13} /> {r.earned}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </Shell>
  );
}

function Pool({ label, taken, limit, gold }: { label: string; taken: number; limit: number; gold?: boolean }) {
  const pct = limit > 0 ? Math.min(100, (taken / limit) * 100) : 0;
  return (
    <div className={`stat card ${gold ? "is-gold" : ""}`}>
      <small>{label}</small>
      <b>{taken.toLocaleString()}{limit > 0 && <span>/{limit.toLocaleString()}</span>}</b>
      {limit > 0 ? <div className="bar"><span style={{ width: `${pct}%` }} /></div> : <em>No cap</em>}
    </div>
  );
}
