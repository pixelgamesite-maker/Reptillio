/**
 * Duo voice chat — browser-to-browser WebRTC (audio only), signaled through
 * the Rush room's WebSocket. Uses the "perfect negotiation" pattern so either
 * player can join voice first, leave, or rejoin. When a direct connection
 * isn't possible (strict mobile networks), Cloudflare's TURN relay carries it.
 */
type Signal = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit; bye?: boolean };

/**
 * Tune Opus for talking over a game: mono, ~40 kbps, in-band error
 * correction (FEC) so a lost packet doesn't become a gap, and no
 * discontinuous transmission (DTX), which can clip the start of words.
 */
function tuneOpus(sdp: string | undefined) {
  if (!sdp) return sdp;
  const m = sdp.match(/a=rtpmap:(\d+) opus\/48000[^\r\n]*/i);
  if (!m) return sdp;
  const pt = m[1];
  const want: Record<string, string> = { useinbandfec: "1", usedtx: "0", stereo: "0", maxaveragebitrate: "40000", minptime: "10" };
  const re = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
  const line = sdp.match(re);
  if (!line) return sdp.replace(m[0], `${m[0]}\r\na=fmtp:${pt} ${Object.entries(want).map(([k, v]) => `${k}=${v}`).join(";")}`);
  const params = new Map(line[1].split(";").map((kv) => kv.trim().split("=") as [string, string]).filter(([k]) => k));
  for (const [k, v] of Object.entries(want)) params.set(k, v);
  return sdp.replace(line[0], `a=fmtp:${pt} ${[...params].map(([k, v]) => `${k}=${v}`).join(";")}`);
}

export class Voice {
  private pc: RTCPeerConnection | null = null;
  private mic: MediaStream | null = null;
  private audio: HTMLAudioElement;
  private makingOffer = false;
  private ignoreOffer = false;
  private meter: { ctx: AudioContext; local?: AnalyserNode; remote?: AnalyserNode } | null = null;
  private iceTimer: ReturnType<typeof setTimeout> | null = null;
  micOn = false;
  muted = false;
  needsTap = false;

  constructor(
    public polite: boolean,
    private iceServers: () => Promise<RTCIceServer[]>,
    private sendSignal: (d: Signal) => void,
    private onChange: () => void
  ) {
    this.audio = new Audio();
    this.audio.autoplay = true;
    this.audio.setAttribute("playsinline", ""); // iOS: play inline, not fullscreen
  }

  /** Ask for the mic and start talking. */
  async join() {
    this.mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, sampleRate: 48000 },
    });
    this.micOn = true;
    this.muted = false;
    const pc = await this.ensurePc();
    for (const t of this.mic.getTracks()) this.prioritise(pc.addTrack(t, this.mic));
    this.attachMeter("local", this.mic);
    this.onChange();
  }

  leave() {
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    this.micOn = false;
    this.sendSignal({ bye: true });
    this.reset();
    this.onChange();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = !m));
    this.onChange();
  }

  /** Partner left or reconnected — drop the call; it renegotiates when they're back. */
  reset() {
    try { this.pc?.close(); } catch { /* no-op */ }
    this.pc = null;
    this.makingOffer = false;
    this.ignoreOffer = false;
    if (this.mic) {
      // keep our mic; rebuild a fresh connection so we're ready to talk again
      void this.ensurePc().then((pc) => this.mic!.getTracks().forEach((t) => this.prioritise(pc.addTrack(t, this.mic!))));
    }
  }

  async resumeAudio() {
    try {
      await this.audio.play();
      await this.meter?.ctx.resume();
      this.needsTap = false;
    } catch {
      this.needsTap = true;
    }
    this.onChange();
  }

  level(which: "local" | "remote") {
    const a = this.meter?.[which];
    if (!a) return 0;
    const buf = new Uint8Array(a.fftSize);
    a.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += ((v - 128) / 128) ** 2;
    return Math.sqrt(sum / buf.length);
  }

  async onSignal(d: Signal) {
    if (d.bye) {
      this.reset();
      return;
    }
    const pc = await this.ensurePc();
    try {
      if (d.description) {
        const collision = d.description.type === "offer" && (this.makingOffer || pc.signalingState !== "stable");
        this.ignoreOffer = !this.polite && collision;
        if (this.ignoreOffer) return;
        await pc.setRemoteDescription(d.description);
        if (d.description.type === "offer") {
          await this.setLocal(pc);
          this.sendSignal({ description: pc.localDescription! });
        }
      } else if (d.candidate) {
        try {
          await pc.addIceCandidate(d.candidate);
        } catch (e) {
          if (!this.ignoreOffer) throw e;
        }
      }
    } catch (e) {
      console.warn("voice signal error", e);
    }
  }

  close() {
    this.mic?.getTracks().forEach((t) => t.stop());
    try { this.pc?.close(); } catch { /* no-op */ }
    void this.meter?.ctx.close();
    this.audio.srcObject = null;
  }

  private async ensurePc() {
    if (this.pc) return this.pc;
    const pc = new RTCPeerConnection({ iceServers: await this.iceServers() });
    this.pc = pc;
    pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true;
        await this.setLocal(pc);
        this.sendSignal({ description: pc.localDescription! });
      } catch (e) {
        console.warn("voice offer failed", e);
      } finally {
        this.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => candidate && this.sendSignal({ candidate: candidate.toJSON() });
    pc.ontrack = ({ streams }) => {
      if (!streams[0]) return;
      this.audio.srcObject = streams[0];
      this.attachMeter("remote", streams[0]);
      void this.resumeAudio();
    };
    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      if (this.iceTimer) { clearTimeout(this.iceTimer); this.iceTimer = null; }
      if (st === "failed") pc.restartIce();
      // a network blip (e.g. switching Wi-Fi ↔ 5G): give it 3s, then reconnect
      if (st === "disconnected") this.iceTimer = setTimeout(() => pc.iceConnectionState === "disconnected" && pc.restartIce(), 3000);
      this.onChange();
    };
    return pc;
  }

  /** Create our offer/answer with Opus tuned for voice. */
  private async setLocal(pc: RTCPeerConnection) {
    try {
      const d = pc.signalingState === "have-remote-offer" ? await pc.createAnswer() : await pc.createOffer();
      await pc.setLocalDescription({ type: d.type, sdp: tuneOpus(d.sdp) });
    } catch {
      await pc.setLocalDescription(); // fall back to the browser's defaults
    }
  }

  /** Voice packets go out ahead of other traffic on this device. */
  private prioritise(sender: RTCRtpSender) {
    try {
      const p = sender.getParameters();
      if (!p.encodings?.length) p.encodings = [{}];
      p.encodings[0].priority = "high";
      p.encodings[0].networkPriority = "high";
      p.encodings[0].maxBitrate = 48000;
      void sender.setParameters(p).catch(() => undefined);
    } catch {
      /* not supported everywhere — optional */
    }
  }

  private attachMeter(which: "local" | "remote", stream: MediaStream) {
    try {
      if (!this.meter) this.meter = { ctx: new AudioContext() };
      const src = this.meter.ctx.createMediaStreamSource(stream);
      const an = this.meter.ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      this.meter[which] = an;
    } catch {
      /* meters are cosmetic */
    }
  }
}
