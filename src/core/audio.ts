/**
 * All sound is synthesised with WebAudio: no audio files.
 * Soft engine, tyre/road noise, wind, rain, birds and night insects.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private started = false;

  // engine
  private engOsc: OscillatorNode[] = [];
  private engGain!: GainNode;
  private engFilter!: BiquadFilterNode;
  private engSubGain!: GainNode;
  // noise beds
  private tireG!: GainNode;
  private tireFilter!: BiquadFilterNode;
  private tireHiG!: GainNode;
  private tireHiFilter!: BiquadFilterNode;
  private windG!: GainNode;
  private windFilter!: BiquadFilterNode;
  private rainG!: GainNode;
  private rainFilter!: BiquadFilterNode;
  // ambience
  private birdTimer = 1.5;
  private cricketG!: GainNode;
  private birdBus!: GainNode;

  volume = 0.8;
  muted = false;

  /** create the audio graph (must be called from a user gesture) */
  init(): void {
    if (this.started) {
      void this.ctx?.resume();
      return;
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.started = true;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(ctx.destination);

    // shared pink-ish noise buffer
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    }
    const noise = (): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start(0, Math.random() * 1.5);
      return s;
    };

    // ── engine: soft purr ─────────────────────────────────────────────────
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 240;
    this.engFilter.Q.value = 0.7;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0.0;
    this.engFilter.connect(this.engGain).connect(this.master);
    const shapes: Array<[OscillatorType, number, number]> = [
      ['sawtooth', 1, 0.32],
      ['triangle', 2, 0.22],
      ['sine', 0.5, 0.5],
      ['sine', 3, 0.05],
    ];
    for (const [type, mult, g] of shapes) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 40 * mult;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(this.engFilter);
      o.start();
      this.engOsc.push(o);
    }
    // engine rumble noise
    {
      const s = noise();
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 150;
      const g = ctx.createGain();
      g.gain.value = 0.35;
      s.connect(f).connect(g).connect(this.engFilter);
    }

    // ── tyres ─────────────────────────────────────────────────────────────
    this.tireFilter = ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 420;
    this.tireFilter.Q.value = 0.55;
    this.tireG = ctx.createGain();
    this.tireG.gain.value = 0;
    noise().connect(this.tireFilter).connect(this.tireG).connect(this.master);

    this.tireHiFilter = ctx.createBiquadFilter();
    this.tireHiFilter.type = 'bandpass';
    this.tireHiFilter.frequency.value = 1500;
    this.tireHiFilter.Q.value = 0.5;
    this.tireHiG = ctx.createGain();
    this.tireHiG.gain.value = 0;
    noise().connect(this.tireHiFilter).connect(this.tireHiG).connect(this.master);

    // ── wind ──────────────────────────────────────────────────────────────
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windG = ctx.createGain();
    this.windG.gain.value = 0;
    noise().connect(this.windFilter).connect(this.windG).connect(this.master);

    // ── rain ──────────────────────────────────────────────────────────────
    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'highpass';
    this.rainFilter.frequency.value = 1100;
    this.rainG = ctx.createGain();
    this.rainG.gain.value = 0;
    noise().connect(this.rainFilter).connect(this.rainG).connect(this.master);

    // ── birds / insects bus ───────────────────────────────────────────────
    this.birdBus = ctx.createGain();
    this.birdBus.gain.value = 1;
    this.birdBus.connect(this.master);

    // crickets: high band noise pulsed by an AM oscillator
    {
      const s = noise();
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 4600;
      f.Q.value = 6;
      const am = ctx.createGain();
      am.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 21;
      const lfoG = ctx.createGain();
      lfoG.gain.value = 0.5;
      lfo.connect(lfoG).connect(am.gain);
      lfo.start();
      this.cricketG = ctx.createGain();
      this.cricketG.gain.value = 0;
      s.connect(f).connect(am).connect(this.cricketG).connect(this.birdBus);
    }
  }

  chirpPublic(): void {
    if (this.ctx) this.chirp();
  }

  setVolume(v: number, muted: boolean): void {
    this.volume = v;
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : v, this.ctx.currentTime, 0.06);
  }

  private chirp(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.02;
    const base = 2100 + Math.random() * 1700;
    const notes = 2 + Math.floor(Math.random() * 3);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const out = ctx.createGain();
    out.gain.value = 0.5 + Math.random() * 0.4;
    if (pan) {
      pan.pan.value = Math.random() * 1.6 - 0.8;
      out.connect(pan).connect(this.birdBus);
    } else out.connect(this.birdBus);
    for (let n = 0; n < notes; n++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      const g = ctx.createGain();
      const ts = t0 + n * (0.09 + Math.random() * 0.05);
      const dur = 0.06 + Math.random() * 0.06;
      const f0 = base * (0.92 + Math.random() * 0.2);
      o.frequency.setValueAtTime(f0, ts);
      o.frequency.exponentialRampToValueAtTime(f0 * (1.25 + Math.random() * 0.25), ts + dur * 0.5);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.95, ts + dur);
      g.gain.setValueAtTime(0.0001, ts);
      g.gain.exponentialRampToValueAtTime(0.035, ts + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, ts + dur);
      o.connect(g).connect(out);
      o.start(ts);
      o.stop(ts + dur + 0.02);
    }
  }

  /** per-frame update with driving + weather + biome context */
  update(
    dt: number,
    s: { speed: number; rpm: number; throttle: number; onRoad: boolean; surface: number; slipping: boolean; drifting: boolean; rain: number; snow: number; windMul: number; night: number; paused: boolean; biome: string; nearWater: boolean },
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const sp = Math.abs(s.speed);
    const run = s.paused ? 0.25 : 1;
    // engine: rpm 0.1..0.95 → 32..118 Hz fundamental
    const f = 30 + s.rpm * 88 + (s.throttle > 0.1 ? 6 : 0);
    for (let i = 0; i < this.engOsc.length; i++) {
      const mult = [1, 2, 0.5, 3][i];
      this.engOsc[i].frequency.setTargetAtTime(f * mult, t, 0.05);
    }
    this.engFilter.frequency.setTargetAtTime(150 + s.rpm * 520 + s.throttle * 180, t, 0.08);
    const eng = (0.035 + s.throttle * 0.06 + s.rpm * 0.035) * run;
    this.engGain.gain.setTargetAtTime(eng, t, 0.08);

    // tyres: gentle hiss, stronger on gravel and when sliding
    const sn = Math.min(1, sp / 26);
    const off = !s.onRoad;
    const gravel = s.surface === 1;
    const baseTire = sn * (off ? 0.42 : gravel ? 0.26 : 0.13);
    this.tireFilter.frequency.setTargetAtTime(off ? 260 : gravel ? 720 : 430, t, 0.1);
    this.tireG.gain.setTargetAtTime((baseTire + (s.drifting ? 0.12 : 0)) * run, t, 0.09);
    this.tireHiG.gain.setTargetAtTime((sn * (gravel ? 0.075 : off ? 0.03 : 0.03) + (s.slipping ? 0.05 : 0)) * run, t, 0.08);

    // wind
    const wind = Math.pow(sn, 1.6) * 0.32 * (0.7 + 0.3 * s.windMul);
    this.windFilter.frequency.setTargetAtTime(280 + sn * 780, t, 0.15);
    this.windG.gain.setTargetAtTime(wind * run, t, 0.15);

    // rain & insects & birds
    this.rainG.gain.setTargetAtTime(s.rain * 0.22 * run, t, 0.4);
    this.rainFilter.frequency.setTargetAtTime(900 + s.rain * 500, t, 0.3);
    const nightAmt = Math.max(0, Math.min(1, s.night));
    const nightCalm = Math.max(0, Math.min(1, s.night * 1.6));
    const dry = 1 - Math.min(1, s.rain + s.snow);
    this.cricketG.gain.setTargetAtTime((0.012 + 0.03 * nightCalm) * dry * (s.biome === 'snow' ? 0.15 : 1) * run, t, 0.5);
    // daytime birds
    if (!s.paused) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = (1.4 + Math.random() * 4.2) / Math.max(0.25, 1 - nightAmt * 0.9 - (s.rain + s.snow) * 0.6);
        if (nightAmt < 0.55 && s.rain + s.snow < 0.5) {
          this.chirp();
          if (Math.random() < 0.3) this.birdTimer += 0.35;
          if (Math.random() < 0.3) setTimeout(() => this.chirp(), 260);
        }
      }
    }
    void nightAmt;
  }
}
