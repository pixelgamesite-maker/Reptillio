import { useState } from "react";
import { api } from "../lib/api";
import { shortAddr } from "../lib/game";
import { useGame } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Gecko } from "./Gecko";
import { XGlyph } from "./Icons";

const isAddr = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a.trim());

/**
 * Whitelist: paste an EVM wallet, done. No wallet connection or signature.
 * One phase only: GTD, for players who cleared Reptile Rush. submit_wallet()
 * in Postgres checks the win and keeps one wallet per player.
 */
export function WhitelistModal({ onClose }: { onClose: () => void }) {
  const { state, run } = useGame();
  const { play } = useSound();
  const [addr, setAddr] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  if (!state) return null;
  const eligible = !!state.rush?.won;
  const alloc = state.allocation;
  const showForm = eligible && (!alloc || editing);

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

  const shareText = `We cleared Reptile Rush 🦎🪢🦎 and both secured GTD on @reptiliorbh 👑\n\nGrab a partner → ${window.location.origin}`;

  return (
    <div className="modal-scrim" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal card wl" role="dialog" aria-modal="true" aria-label="Whitelist">
        <button className="modal-x" onClick={onClose} aria-label="Close" disabled={busy}>×</button>

        {!eligible && (
          <>
            <Gecko level={3} size={120} animated />
            <h2>Not yet, little one</h2>
            <p>Clear <b>Reptile Rush</b> with a friend and you both get a guaranteed (GTD) spot.</p>
            <button className="btn btn-lg" onClick={onClose}>Back to the game</button>
          </>
        )}

        {eligible && alloc && !showForm && (
          <>
            <span className="eyebrow">Whitelist</span>
            <h2>GTD secured</h2>
            <div className="ticket tier-gtd">
              <div className="ticket-main">
                <small>Guaranteed</small>
                <b>GTD #{alloc.number}</b>
              </div>
              <div className="ticket-wallet">
                <small>Wallet</small>
                <code title={alloc.wallet}>{shortAddr(alloc.wallet)}</code>
              </div>
            </div>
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
            <span className="eyebrow">Reptile Rush cleared</span>
            <h2>{editing ? "Change your wallet" : "Claim your GTD spot"}</h2>
            <p className="muted">Paste the EVM wallet you'll mint with. No wallet connection or signature needed.</p>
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
            <button className="btn btn-lg btn-block btn-gold" type="submit" disabled={busy || !addr.trim()}>
              {busy ? "Submitting…" : editing ? "Save wallet" : "Submit for GTD"}
            </button>
            {editing && <button type="button" className="link-btn" onClick={() => setEditing(false)}>Cancel</button>}
          </form>
        )}

        {err && <p className="note bad">{err}</p>}
      </div>
    </div>
  );
}
