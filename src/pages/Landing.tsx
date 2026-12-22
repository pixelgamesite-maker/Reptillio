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
        </header>
        <div className="hero-copy">
          <h1 className="wordmark">Reptilio</h1>
          <button className="btn btn-xl btn-white" disabled={loading} onClick={connect}>
            <XGlyph size={20} />
            <span>Connect with X</span>
          </button>
          <p className="hero-note">Free to play · No wallet needed to play</p>
        </div>
      </section>

      <section className="how">
        <h2>How it works</h2>
        <div className="how-grid">
          <article className="how-card card">
            <div className="how-art tone-sky"><Gecko level={3} size={110} animated /></div>
            <span className="how-step">1</span>
            <h3>Sign in with X</h3>
            <p>One tap with your X account. No wallet, no forms.</p>
          </article>
          <article className="how-card card">
            <div className="how-art tone-green"><Gecko level={3} skin="blue" size={110} animated /></div>
            <span className="how-step">2</span>
            <h3>Unlock the game</h3>
            <p>Follow <b>@reptiliorbh</b>, then like, repost and comment on the campaign post. That opens Reptile Rush.</p>
          </article>
          <article className="how-card card">
            <div className="how-art tone-gold duo">
              <Gecko level={3} size={90} animated />
              <Gecko level={3} skin="pink" size={90} animated flip />
            </div>
            <span className="how-step">3</span>
            <h3>Beat Reptile Rush</h3>
            <p>Team up with a friend in a roped-together rage platformer. Clear it and you <b>both</b> get <b>GTD</b>, then paste your wallet.</p>
          </article>
        </div>
        <button className="btn btn-lg" disabled={loading} onClick={connect}>
          <XGlyph size={16} /> Start with X
        </button>
      </section>

      <footer className="foot">
        <span>© Reptilio</span>
        <a href={LINKS.x} target="_blank" rel="noopener noreferrer"><XGlyph size={14} /> @reptiliorbh</a>
      </footer>
    </div>
  );
}
