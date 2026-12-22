import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useGame } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { Gecko } from "./Gecko";
import { SoundIcon, XGlyph } from "./Icons";

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Reptilio home">
      <span className="logo-mark"><Gecko level={3} size={50} /></span>
      <span className="logo-word">Reptilio</span>
    </Link>
  );
}

/** Page frame: logo + profile. The whole site is the Reptile Rush lobby now. */
export function Shell({ children, className = "" }: { children: ReactNode; className?: string }) {
  const { signedIn, signInWithX } = useAuth();
  return (
    <div className={`shell ${className}`}>
      <header className="header">
        <Logo />
        <div className="header-right">
          {signedIn ? (
            <ProfileMenu />
          ) : (
            <button className="btn btn-sm btn-white" onClick={() => signInWithX(window.location.pathname)}>
              <XGlyph size={14} /> Sign in
            </button>
          )}
        </div>
      </header>

      <div className="shell-body">{children}</div>
    </div>
  );
}

function ProfileMenu() {
  const { signOut } = useAuth();
  const { state, tasks, tasksLeft } = useGame();
  const { muted, toggleMute } = useSound();
  const [open, setOpen] = useState(false);
  const p = state?.profile;
  const wl = state?.allocation;

  return (
    <div className="profile">
      <button className="avatar-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Your profile">
        {p?.avatar_url ? <img src={p.avatar_url} alt="" /> : <XGlyph size={16} />}
      </button>
      {open && (
        <>
          <button className="scrim-clear" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="menu card" role="dialog" aria-label="Profile">
            <div className="menu-head">
              {p?.avatar_url ? <img src={p.avatar_url} alt="" /> : <span className="menu-avatar"><XGlyph /></span>}
              <div>
                <b>@{p?.handle ?? "…"}</b>
                <small>{p?.reptilio_id}</small>
              </div>
            </div>
            {state && (
              <div className="menu-stats menu-stats-2">
                <div><b>{tasks.length - tasksLeft}/{tasks.length}</b><small>X tasks</small></div>
                <div><b>{wl ? `${wl.tier.toUpperCase()} #${wl.number}` : state.rush?.won ? "Won" : "—"}</b><small>Whitelist</small></div>
              </div>
            )}
            <div className="menu-actions">
              <button className="btn btn-sm btn-white" onClick={toggleMute}>
                <SoundIcon size={16} muted={muted} /> {muted ? "Sound off" : "Sound on"}
              </button>
              <button className="btn btn-sm btn-white" onClick={() => { setOpen(false); signOut(); }}>Sign out</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
