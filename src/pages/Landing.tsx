import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useSound } from "../hooks/useSound";
import { LINKS } from "../lib/assets";
import { Gecko } from "../components/Gecko";
import { Logo } from "../components/Shell";
import { XGlyph } from "../components/Icons";

/**
 * What signed-out visitors see: the key art and one button, then a short
 * "how it works". A ?ref= code in the URL is already captured by App, so it
 * survives the X round trip.
 */
export default function Landing() {
  const { signInWithX, loading } = useAuth();
  const { play } = useSound();
  const connect = () => {
    play("select");
    signInWithX("/");
  };

  return (
    <div className="landing">
      <section className="hero">
        <img
          className="hero-art"
          src="/landing/hero.jpg"
          srcSet="/landing/hero-1080.jpg 1080w, /landing/hero.jpg 1920w"
          sizes="(max-aspect-ratio: 1/1) 220vh, 100vw"
          alt=""
          fetchPriority="high"
          draggable={false}
        />
        <div className="hero-shade" aria-hidden="true" />
        <header className="hero-bar">
          <Logo />
          <Link to="/den" className="btn btn-sm btn-white">Leaderboard</Link>
        </header>
        <div className="hero-copy">
          <h1 className="wordmark">Reptilio</h1>
          <p className="hero-tag">Hatch an egg. Evolve your gecko. Win your whitelist spot.</p>
          <button className="btn btn-xl btn-white" disabled={loading} onClick={connect}>
            <XGlyph size={20} />
            <span>Connect with X</span>
          </button>
          <p className="hero-note">Free Genesis Egg when you sign in · No wallet needed to play</p>
        </div>
      </section>

      <section className="how">
        <h2>How it works</h2>
        <div className="how-grid">
          <article className="how-card card">
            <div className="how-art tone-sky"><Gecko level={1} size={110} animated /></div>
            <span className="how-step">1</span>
            <h3>Earn DNA</h3>
            <p>Check in daily, answer a crypto history quiz every few hours and finish a few missions on X.</p>
          </article>
          <article className="how-card card">
            <div className="how-art tone-green"><Gecko level={3} size={110} animated /></div>
            <span className="how-step">2</span>
            <h3>Evolve</h3>
            <p>Spend DNA on specimens to evolve. Reach <b>Hunter</b> (Level 3) and you can submit a wallet for an <b>FCFS</b> spot.</p>
          </article>
          <article className="how-card card">
            <div className="how-art tone-gold duo">
              <Gecko level={5} size={90} animated />
              <Gecko level={5} skin="pink" size={90} animated flip />
            </div>
            <span className="how-step">3</span>
            <h3>Beat Reptile Rush</h3>
            <p>Team up with a friend in a roped-together rage platformer. Clear it and you <b>both</b> get <b>GTD</b>.</p>
          </article>
        </div>
        <button className="btn btn-lg" disabled={loading} onClick={connect}>
          <XGlyph size={16} /> Start with X
        </button>
      </section>

      <footer className="foot">
        <span>© Reptilio</span>
        <a href={LINKS.x} target="_blank" rel="noopener noreferrer"><XGlyph size={14} /> @reptiliorbh</a>
        <Link to="/den">Leaderboard</Link>
      </footer>
    </div>
  );
}
