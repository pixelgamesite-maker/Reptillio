import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { shortAddr } from "../lib/game";
import { useGame } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Gecko } from "./Gecko";
import { XGlyph } from "./Icons";

const isAddr = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a.trim());

/**
 * Whitelist: paste an EVM wallet, done. No wallet connection or signature.
 * submit_wallet() in Postgres decides the tier (FCFS at Level 3, GTD after a
 * Rush win), enforces any caps and keeps one wallet per player.
 */
export function WhitelistModal({ onClose }: { onClose: () => void }) {
  const { state, run } = useGame();
  const { play } = useSound();
  const [addr, setAddr] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  if (!state) return null;
  const lvl = state.profile.level;
  const fcfsLvl = state.config.fcfs_level ?? 3;
  const rushWon = !!state.rush?.won;
  const eligible: "gtd" | "fcfs" | null = rushWon ? "gtd" : lvl >= fcfsLvl ? "fcfs" : null;
  const alloc = state.allocation;
  const upgrade = alloc?.tier === "fcfs" && eligible === "gtd";
  const showForm = eligible && (!alloc || upgrade || editing);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const a = addr.trim();
    if (!isAddr(a)) {
      setErr("That doesn't look like an EVM wallet. It should start with 0x and be 42 characters long.");
      play("error");
      return;
    }
    setErr("");
    setBusy(true);
    const res = await run(() => api.submitWallet(a));
    setBusy(false);
    if (res.ok) {
      play("claim");
      setEditing(false);
      setAddr("");
    } else {
      setErr(res.error);
      play("error");
    }
  }

  const shareText = alloc
    ? alloc.tier === "gtd"
      ? `We cleared Reptile Rush 🦎🪢🦎 and both secured GTD on @reptiliorbh 👑\n\nGrab a partner → ${window.location.origin}/?ref=${state.profile.reptilio_id}`
      : `My gecko evolved to Hunter 🦎 and secured an FCFS spot on @reptiliorbh 🧬\n\nEvolve yours → ${window.location.origin}/?ref=${state.profile.reptilio_id}`
    : "";

  return (
    <div className="modal-scrim" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal card wl" role="dialog" aria-modal="true" aria-label="Whitelist">
        <button className="modal-x" onClick={onClose} aria-label="Close" disabled={busy}>×</button>

        {!eligible && (
          <>
            <Gecko level={lvl} size={120} animated />
            <h2>Not yet, little one</h2>
            <p>Reach <b>Level {fcfsLvl} · Hunter</b> for an FCFS spot. Then clear <b>Reptile Rush</b> with a friend for a guaranteed (GTD) spot.</p>
            <button className="btn btn-lg" onClick={onClose}>Keep evolving</button>
          </>
        )}

        {eligible && alloc && !showForm && (
          <>
            <span className="eyebrow">Whitelist</span>
            <h2>{alloc.tier === "gtd" ? "GTD secured" : "FCFS secured"}</h2>
            <div className={`ticket tier-${alloc.tier}`}>
              <div className="ticket-main">
                <small>{alloc.tier === "gtd" ? "Guaranteed" : "First come, first served"}</small>
                <b>{alloc.tier.toUpperCase()} #{alloc.number}</b>
              </div>
              <div className="ticket-wallet">
                <small>Wallet</small>
                <code title={alloc.wallet}>{shortAddr(alloc.wallet)}</code>
              </div>
            </div>
            {alloc.tier === "fcfs" && (
              <p className="muted">Want GTD? Clear <Link to="/rush" onClick={onClose}>Reptile Rush</Link> with a friend to upgrade this spot.</p>
            )}
            <div className="row-actions">
              <a className="btn btn-white" href={`https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
                <XGlyph size={14} /> Share on X
              </a>
              {state.campaign_open && (
                <button className="btn btn-white" onClick={() => { setEditing(true); setAddr(alloc.wallet); }}>Change wallet</button>
              )}
            </div>
          </>
        )}

        {showForm && (
          <form onSubmit={submit} className="wl-form">
            <span className="eyebrow">{eligible === "gtd" ? "Reptile Rush cleared" : `Level ${fcfsLvl} reached`}</span>
            <h2>{editing ? "Change your wallet" : upgrade ? "Upgrade to GTD" : eligible === "gtd" ? "Claim your GTD spot" : "Claim your FCFS spot"}</h2>
            <p className="muted">
              Paste the EVM wallet you'll mint with. No wallet connection or signature needed.
              {eligible === "fcfs" && !editing && " FCFS spots are numbered in the order wallets come in."}
            </p>
            <label className="label" htmlFor="wl-addr">Wallet address</label>
            <input
              id="wl-addr"
              className={`input mono ${addr && !isAddr(addr) ? "is-bad" : ""}`}
              value={addr}
              onChange={(e) => setAddr(e.target.value)}
              placeholder="0x…"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              inputMode="text"
              maxLength={60}
              autoFocus
            />
            <small className="hint">Double-check it. You can change it until the campaign ends.</small>
            <button className={`btn btn-lg btn-block ${eligible === "gtd" ? "btn-gold" : ""}`} type="submit" disabled={busy || !addr.trim()}>
              {busy ? "Submitting…" : editing ? "Save wallet" : `Submit for ${eligible === "gtd" ? "GTD" : "FCFS"}`}
            </button>
            {editing && <button type="button" className="link-btn" onClick={() => setEditing(false)}>Cancel</button>}
          </form>
        )}

        {err && <p className="note bad">{err}</p>}
      </div>
    </div>
  );
}
