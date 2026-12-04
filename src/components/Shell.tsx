import { useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useGame } from "../hooks/useGame";
import { useSound } from "../hooks/useSound";
import { levelName } from "../lib/game";
import { Gecko } from "./Gecko";
import { DnaIcon, FlaskIcon, RopeIcon, SoundIcon, TrophyIcon, XGlyph } from "./Icons";

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Reptilio home">
      <span className="logo-mark"><Gecko level={3} size={50} /></span>
      <span className="logo-word">Reptilio</span>
    </Link>
  );
}

const NAV = [
  { to: "/", label: "Lab", icon: <FlaskIcon size={20} />, end: true },
  { to: "/rush", label: "Reptile Rush", short: "Rush", icon: <RopeIcon size={20} /> },
  { to: "/den", label: "Leaderboard", short: "Ranks", icon: <TrophyIcon size={20} /> },
];

/** Page frame: header with nav + balance + profile, and a tab bar on phones. */
export function Shell({ children, className = "" }: { children: ReactNode; className?: string }) {
  const { signedIn, signInWithX } = useAuth();
  const { state } = useGame();
  return (
    <div className={`shell ${className}`}>
      <header className="header">
        <Logo />
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              {n.icon}
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="header-right">
          {signedIn && state && (
            <span className="dna-pill" title="Your DNA balance">
              <DnaIcon size={16} /> {state.balance.toLocaleString()}
            </span>
          )}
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

      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `tab ${isActive ? "is-active" : ""}`}>
            {n.icon}
            <span>{n.short ?? n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function ProfileMenu() {
  const { signOut } = useAuth();
  const { state } = useGame();
  const { muted, toggleMute } = useSound();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const p = state?.profile;
  const link = p ? `${window.location.origin}/?ref=${p.reptilio_id}` : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the field stays selectable */
    }
  }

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
                <small>{p?.reptilio_id} · Lv {p?.level} {p ? levelName(p.level) : ""}</small>
              </div>
            </div>
            {state && (
              <div className="menu-stats">
                <div><b>{state.balance}</b><small>DNA</small></div>
                <div><b>{state.earned}</b><small>Earned</small></div>
                <div><b>{state.referrals.joined}</b><small>Invited</small></div>
              </div>
            )}
            <label className="label">Your invite link</label>
            <div className="copy-row">
              <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <button className="btn btn-sm" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
            </div>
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
