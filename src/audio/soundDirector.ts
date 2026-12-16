import type { ItemQuirk, SoundMaterial } from '../data/itemCatalog';

type BgmMode = 'idle' | 'playing' | 'frenzy' | 'ducked';

/**
 * Studio-grade Web Audio mastering, multi-layered ASMR foley, and procedural
 * indie warehouse jazz-funk BGM engine.
 * - Master DynamicsCompressor + warm studio air EQ
 * - Synthesized stereo warehouse Convolution Reverb (early reflections + smooth tail)
 * - 16th-note lookahead BGM sequencer (Rhodes e-piano, plucked upright bass,
 *   brushed kit, rim-click, and combo-reactive vibraphone)
 */
export class SoundDirector {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private pinkNoise: AudioBuffer | null = null;
  private whiteNoise: AudioBuffer | null = null;

  private muted = false;
  private bgmMuted = false;
  private lastImpactTime = 0;

  // BGM sequencer state
  private bgmMode: BgmMode = 'idle';
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmNextNoteTime = 0;
  private comboEnergy = 0;

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateGainLevels();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    this.updateGainLevels();
  }

  isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  setBgmMode(mode: BgmMode, combo = 0): void {
    this.bgmMode = mode;
    this.comboEnergy = Math.min(1, combo / 8);
    this.updateGainLevels();
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupMasteringChain(this.ctx);
      this.createNoiseBuffers(this.ctx);
      this.startBgmScheduler();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.updateGainLevels();
  }

  private setupMasteringChain(ctx: AudioContext): void {
    // Master glue compressor for crisp, loud, zero-clip studio output
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;

    // Gentle mastering sheen (subtle warm low + crisp presence)
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 120;
    lowShelf.gain.value = 2.2;

    const highShelf = ctx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.value = 6500;
    highShelf.gain.value = 1.6;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.88;

    const sfx = ctx.createGain();
    sfx.gain.value = 0.95;

    const bgm = ctx.createGain();
    bgm.gain.value = this.bgmMuted ? 0 : 0.34;

    // Synthesized stereo tiled-warehouse impulse response for realistic room space
    const reverb = ctx.createConvolver();
    reverb.buffer = this.buildWarehouseImpulse(ctx, 0.58, 3.6);
    const reverbFilter = ctx.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.value = 4200;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 1.0;

    sfx.connect(lowShelf);
    bgm.connect(lowShelf);
    reverbSend.connect(reverb).connect(reverbFilter).connect(wet).connect(lowShelf);

    lowShelf.connect(highShelf).connect(comp).connect(master).connect(ctx.destination);

    this.masterGain = master;
    this.sfxBus = sfx;
    this.bgmBus = bgm;
    this.reverbSend = reverbSend;
  }

  private buildWarehouseImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Crisp early reflections + smooth exponential diffusion tail
        const early = i < rate * 0.035 && i % Math.floor(rate * 0.006 + ch * 19) < 2 ? 0.85 : 0.42;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * early;
      }
    }
    return impulse;
  }

  private createNoiseBuffers(ctx: AudioContext): void {
    const sr = ctx.sampleRate;
    const len = sr * 2;

    const pink = ctx.createBuffer(1, len, sr);
    const pData = pink.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11));
      b6 = w * 0.115926;
    }
    this.pinkNoise = pink;

    const white = ctx.createBuffer(1, len, sr);
    const wData = white.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    this.whiteNoise = white;
  }

  private updateGainLevels(): void {
    if (!this.ctx || !this.masterGain || !this.bgmBus) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.9, now, 0.03);

    const targetBgm =
      this.muted || this.bgmMuted
        ? 0
        : this.bgmMode === 'frenzy'
          ? 0.44
          : this.bgmMode === 'playing'
            ? 0.36
            : this.bgmMode === 'ducked'
              ? 0.14
              : 0.18;
    this.bgmBus.gain.setTargetAtTime(targetBgm, now, 0.08);
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return null;
    return this.ctx;
  }

  private jitter(base: number, pct = 0.06): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  private routeSfx(node: AudioNode, reverbAmount = 0.2): void {
    if (!this.ctx || !this.sfxBus || !this.reverbSend) return;
    node.connect(this.sfxBus);
    if (reverbAmount > 0) {
      const send = this.ctx.createGain();
      send.gain.value = reverbAmount;
      node.connect(send).connect(this.reverbSend);
    }
  }

  // =========================================================================
  // STUDIO DYNAMIC BGM SEQUENCER (COZY-CHAOTIC WAREHOUSE JAZZ-FUNK GROOVE)
  // =========================================================================
  private startBgmScheduler(): void {
    if (this.bgmTimer !== null || !this.ctx) return;
    this.bgmNextNoteTime = this.ctx.currentTime + 0.08;
    this.bgmStep = 0;

    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const bpm =
        this.bgmMode === 'frenzy'
          ? 148
          : this.bgmMode === 'playing'
            ? 112 + this.comboEnergy * 10
            : 98;
      const stepSec = 60 / bpm / 4; // 16th-note grid

      while (this.bgmNextNoteTime < this.ctx.currentTime + 0.14) {
        if (!this.muted && !this.bgmMuted) {
          if (this.bgmMode === 'frenzy') {
            this.scheduleFrenzyStep(this.bgmStep, this.bgmNextNoteTime, stepSec);
          } else {
            this.scheduleBgmStep(this.bgmStep, this.bgmNextNoteTime, stepSec);
          }
        }
        // Straight driving 16ths in Frenzy, jazzy swing in normal groove
        const swing = this.bgmMode === 'frenzy' ? 1.0 : this.bgmStep % 2 === 0 ? 1.12 : 0.88;
        this.bgmNextNoteTime += stepSec * swing;
        this.bgmStep = (this.bgmStep + 1) % 64; // 4-bar loop
      }
    }, 35);
  }

  private scheduleFrenzyStep(step: number, time: number, stepSec: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const beatStep = step % 16;
    const bar = Math.floor(step / 16);
    // Driving industrial minor synth-bassline (D1 -> F1 -> G1 -> A1)
    const pattern = [
      [73.42, 73.42, 146.83, 73.42, 87.31, 73.42, 110.0, 130.81],
      [87.31, 87.31, 174.61, 87.31, 98.0, 87.31, 130.81, 146.83],
      [98.0, 98.0, 196.0, 98.0, 110.0, 98.0, 146.83, 130.81],
      [110.0, 110.0, 220.0, 130.81, 110.0, 98.0, 87.31, 82.41],
    ];
    const bassFreq = pattern[bar][Math.floor(beatStep / 2)];
    if (beatStep % 2 === 0) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassFreq, time);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, time);
      lp.frequency.exponentialRampToValueAtTime(280, time + stepSec * 1.8);
      lp.Q.value = 5.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(0.28, time + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0008, time + stepSec * 1.85);
      osc.connect(lp).connect(g).connect(this.bgmBus);
      osc.start(time);
      osc.stop(time + stepSec * 1.9);
    }

    // Four-on-the-floor punchy kick + crisp industrial clap + offbeat open hat
    if (beatStep % 4 === 0) {
      this.playStudioKick(time, 0.44);
    }
    if (beatStep === 4 || beatStep === 12) {
      this.playBrushedSnare(time, 0.3);
    }
    if (beatStep % 4 === 2) {
      this.playStudioHat(time, 0.12, true);
    } else if (beatStep % 2 === 1) {
      this.playStudioHat(time, 0.06, false);
    }
    // Euphoric high synth arpeggio stabs
    if (beatStep === 0 || beatStep === 3 || beatStep === 6 || beatStep === 10 || beatStep === 14) {
      const arp = [587.33, 698.46, 880.0, 1046.5, 1174.66];
      this.playVibeNote(arp[(step + bar) % arp.length], time, 0.09);
    }
  }

  private scheduleBgmStep(step: number, time: number, stepSec: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const bar = Math.floor(step / 16);
    const beatStep = step % 16;

    // 4-bar cozy warehouse jazz-funk progression: Dm9 -> G13 -> Cmaj9 -> A7#9
    const chords: number[][] = [
      [293.66, 349.23, 440.0, 523.25, 659.25], // Dm9
      [246.94, 349.23, 392.0, 440.0, 659.25],  // G13
      [261.63, 329.63, 392.0, 493.88, 587.33], // Cmaj9
      [220.0, 277.18, 392.0, 493.88, 622.25],  // A7alt
    ];
    const bassRoots = [73.42, 98.0, 65.41, 110.0]; // D2, G2, C2, A2
    const bassWalk = [
      [73.42, 0, 0, 87.31, 0, 0, 110.0, 0, 73.42, 0, 110.0, 0, 130.81, 0, 110.0, 0],
      [98.0, 0, 0, 123.47, 0, 0, 146.83, 0, 98.0, 0, 110.0, 0, 123.47, 0, 87.31, 0],
      [65.41, 0, 0, 82.41, 0, 0, 98.0, 0, 65.41, 0, 98.0, 0, 123.47, 0, 98.0, 0],
      [110.0, 0, 0, 98.0, 0, 0, 82.41, 0, 110.0, 0, 130.81, 0, 110.0, 0, 82.41, 0],
    ];

    // 1. Warm Rhodes Electric Piano stabs (beats 0 and 6 and 11 syncopation)
    if (beatStep === 0 || beatStep === 6 || (this.bgmMode === 'playing' && beatStep === 11)) {
      const vel = beatStep === 0 ? 0.14 : 0.085;
      const dur = beatStep === 0 ? stepSec * 5.2 : stepSec * 2.4;
      this.playRhodesChord(chords[bar], time, dur, vel);
    }

    // 2. Plucked Acoustic Upright / Funk Bass
    const bassFreq = bassWalk[bar][beatStep];
    if (bassFreq > 0 && (this.bgmMode === 'playing' || beatStep % 4 === 0)) {
      this.playPluckedBass(bassFreq || bassRoots[bar], time, stepSec * 2.1, beatStep === 0 ? 0.28 : 0.21);
    }

    // 3. Crisp Acoustic Studio Brush Kit (only full groove in playing mode; gentle brush on title)
    if (this.bgmMode === 'playing') {
      if (beatStep === 0 || beatStep === 10 || (beatStep === 7 && bar % 2 === 1)) {
        this.playStudioKick(time, beatStep === 0 ? 0.34 : 0.22);
      }
      if (beatStep === 4 || beatStep === 12) {
        this.playBrushedSnare(time, 0.19);
      } else if (beatStep === 15 && bar === 3) {
        this.playRimClick(time, 0.14);
      }
      if (beatStep % 2 === 0) {
        this.playStudioHat(time, beatStep % 4 === 0 ? 0.095 : 0.055, beatStep === 14);
      }
    } else {
      // Cozy lobby hi-hat brush
      if (beatStep % 4 === 0) {
        this.playStudioHat(time, 0.045, false);
      }
      if (beatStep === 0) {
        this.playStudioKick(time, 0.18);
      }
    }

    // 4. Sparkling Vibraphone counter-melody when combo heat builds!
    if (this.bgmMode === 'playing' && this.comboEnergy >= 0.25) {
      const vibeSteps = [2, 8, 13];
      if (vibeSteps.includes(beatStep)) {
        const note = chords[bar][(step + bar) % chords[bar].length] * 2;
        this.playVibeNote(note, time, 0.065 * (0.6 + this.comboEnergy * 0.6));
      }
    }
  }

  private playRhodesChord(freqs: number[], time: number, dur: number, vel: number): void {
    if (!this.ctx || !this.bgmBus || !this.reverbSend) return;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, time);
    lp.frequency.exponentialRampToValueAtTime(980, time + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vel, time + 0.012);
    g.gain.exponentialRampToValueAtTime(vel * 0.45, time + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    lp.connect(g);
    g.connect(this.bgmBus);
    const rev = this.ctx.createGain();
    rev.gain.value = 0.28;
    g.connect(rev).connect(this.reverbSend);

    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * (1 + (idx % 2 === 0 ? 0.0012 : -0.0012)), time);
      // Warm Rhodes tine bell overtone on attack
      const tine = this.ctx.createOscillator();
      tine.type = 'triangle';
      tine.frequency.setValueAtTime(f * 2, time);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.14, time);
      tg.gain.exponentialRampToValueAtTime(0.001, time + 0.09);

      osc.connect(lp);
      tine.connect(tg).connect(lp);
      osc.start(time);
      tine.start(time);
      osc.stop(time + dur + 0.02);
      tine.stop(time + 0.1);
    });
  }

  private playPluckedBass(freq: number, time: number, dur: number, vel: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.015, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.025);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, time);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, time);
    lp.frequency.exponentialRampToValueAtTime(210, time + dur * 0.7);
    lp.Q.value = 2.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vel, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(lp);
    sub.connect(lp);
    lp.connect(g).connect(this.bgmBus);
    osc.start(time);
    sub.start(time);
    osc.stop(time + dur + 0.02);
    sub.stop(time + dur + 0.02);
  }

  private playStudioKick(time: number, vel: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.085);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vel, time);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 0.18);

    osc.connect(g).connect(this.bgmBus);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  private playBrushedSnare(time: number, vel: number): void {
    if (!this.ctx || !this.bgmBus || !this.pinkNoise) return;
    const n = this.ctx.createBufferSource();
    n.buffer = this.pinkNoise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200;
    bp.Q.value = 0.8;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vel, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    n.connect(bp).connect(g).connect(this.bgmBus);
    n.start(time, Math.random() * 0.8, 0.14);

    // Snare drum wooden shell body
    const body = this.ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195, time);
    body.frequency.exponentialRampToValueAtTime(132, time + 0.055);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(vel * 0.55, time);
    bg.gain.exponentialRampToValueAtTime(0.001, time + 0.065);
    body.connect(bg).connect(this.bgmBus);
    body.start(time);
    body.stop(time + 0.07);
  }

  private playStudioHat(time: number, vel: number, open: boolean): void {
    if (!this.ctx || !this.bgmBus || !this.whiteNoise) return;
    const n = this.ctx.createBufferSource();
    n.buffer = this.whiteNoise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7800;

    const dur = open ? 0.14 : 0.042;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vel, time);
    g.gain.exponentialRampToValueAtTime(0.0008, time + dur);
    n.connect(hp).connect(g).connect(this.bgmBus);
    n.start(time, Math.random() * 0.9, dur + 0.01);
  }

  private playRimClick(time: number, vel: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1680, time);
    osc.frequency.exponentialRampToValueAtTime(760, time + 0.022);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vel, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.03);
    osc.connect(g).connect(this.bgmBus);
    osc.start(time);
    osc.stop(time + 0.035);
  }

  private playVibeNote(freq: number, time: number, vel: number): void {
    if (!this.ctx || !this.bgmBus || !this.reverbSend) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vel, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, time + 0.36);
    osc.connect(g);
    g.connect(this.bgmBus);
    const send = this.ctx.createGain();
    send.gain.value = 0.45;
    g.connect(send).connect(this.reverbSend);
    osc.start(time);
    osc.stop(time + 0.38);
  }

  // =========================================================================
  // STUDIO-QUALITY MULTI-LAYERED ASMR FOLEY SFX
  // =========================================================================
  playTapeSlice(): void {
    const ctx = this.ready();
    if (!ctx || !this.whiteNoise || !this.pinkNoise) return;
    const now = ctx.currentTime;

    // Layer 1: Crisp packing-tape adhesive zip (tight resonant high-band sweep)
    const zip = ctx.createBufferSource();
    zip.buffer = this.whiteNoise;
    const zf = ctx.createBiquadFilter();
    zf.type = 'bandpass';
    zf.frequency.setValueAtTime(this.jitter(2200), now);
    zf.frequency.exponentialRampToValueAtTime(this.jitter(6400), now + 0.095);
    zf.Q.value = 3.2;

    const zg = ctx.createGain();
    zg.gain.setValueAtTime(0.001, now);
    zg.gain.linearRampToValueAtTime(0.32, now + 0.012);
    zg.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
    zip.connect(zf).connect(zg);
    this.routeSfx(zg, 0.14);
    zip.start(now, Math.random() * 0.7, 0.13);

    // Layer 2: Corrugated cardboard flap burst pop
    const pop = ctx.createOscillator();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(this.jitter(210), now + 0.045);
    pop.frequency.exponentialRampToValueAtTime(62, now + 0.13);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.28, now + 0.045);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    pop.connect(pg);
    this.routeSfx(pg, 0.18);
    pop.start(now + 0.045);
    pop.stop(now + 0.16);

    // Layer 3: Crisp cardboard tear paper crackle
    const paper = ctx.createBufferSource();
    paper.buffer = this.pinkNoise;
    const pf = ctx.createBiquadFilter();
    pf.type = 'bandpass';
    pf.frequency.value = 1150;
    pf.Q.value = 1.1;
    const pag = ctx.createGain();
    pag.gain.setValueAtTime(0.22, now + 0.03);
    pag.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    paper.connect(pf).connect(pag);
    this.routeSfx(pag, 0.12);
    paper.start(now + 0.03, Math.random() * 0.6, 0.17);
  }

  playGrab(mass: number): void {
    const ctx = this.ready();
    if (!ctx || !this.pinkNoise) return;
    const now = ctx.currentTime;

    // Soft tactile hand-on-surface lift rustle + subtle low weight thump
    const n = ctx.createBufferSource();
    n.buffer = this.pinkNoise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = Math.max(450, 1400 - mass * 85);
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    n.connect(f).connect(g);
    this.routeSfx(g, 0.08);
    n.start(now, Math.random() * 0.7, 0.065);
  }

  playImpact(material: SoundMaterial, speed: number, mass: number): void {
    const ctx = this.ready();
    if (!ctx || !this.pinkNoise) return;
    const now = ctx.currentTime;
    if (now - this.lastImpactTime < 0.042) return;
    this.lastImpactTime = now;

    const intensity = Math.min(1, Math.max(0.14, (speed / 480) * (0.65 + mass * 0.07)));

    if (material === 'glass' || material === 'ceramic') {
      // Realistic beating ceramic/glass clink (2 close modal frequencies)
      [1820, 2640].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(this.jitter(freq, 0.05), now);
        const g = ctx.createGain();
        g.gain.setValueAtTime((idx === 0 ? 0.16 : 0.09) * intensity, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
        osc.connect(g);
        this.routeSfx(g, 0.25);
        osc.start(now);
        osc.stop(now + 0.14);
      });
    } else if (material === 'metal' || material === 'electronics') {
      // Resonant hollow metal clang (inharmonic modes + sharp transient)
      [420, 748, 1290].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(this.jitter(freq - mass * 14, 0.05), now);
        const g = ctx.createGain();
        g.gain.setValueAtTime((0.14 / (idx + 1)) * intensity, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.15 - idx * 0.03);
        osc.connect(g);
        this.routeSfx(g, 0.24);
        osc.start(now);
        osc.stop(now + 0.16);
      });
    } else if (material === 'heavy_stone') {
      // Heavy seismic desk slam (sub-bass thud + gritty masonry transient)
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(112, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.17);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.42 * intensity, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      sub.connect(sg);
      this.routeSfx(sg, 0.28);
      sub.start(now);
      sub.stop(now + 0.21);

      const grit = ctx.createBufferSource();
      grit.buffer = this.pinkNoise;
      const gf = ctx.createBiquadFilter();
      gf.type = 'lowpass';
      gf.frequency.value = 640;
      const gg = ctx.createGain();
      gg.gain.setValueAtTime(0.24 * intensity, now);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      grit.connect(gf).connect(gg);
      this.routeSfx(gg, 0.15);
      grit.start(now, Math.random() * 0.5, 0.09);
    } else {
      // Crisp cardboard/plastic/soft desk thump
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.jitter(165 - mass * 7), now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.085);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22 * intensity, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(g);
      this.routeSfx(g, 0.15);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  }

  playStampSlam(kind: 'refund' | 'shred'): void {
    const ctx = this.ready();
    if (!ctx || !this.pinkNoise) return;
    const now = ctx.currentTime;

    // Layer 1: Solid oak wooden stamp desk impact
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(kind === 'shred' ? 132 : 158, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.13);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.45, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thud.connect(tg);
    this.routeSfx(tg, 0.26);
    thud.start(now);
    thud.stop(now + 0.17);

    // Layer 2: Crisp hollow wooden cavity knock
    const wood = ctx.createOscillator();
    wood.type = 'triangle';
    wood.frequency.setValueAtTime(this.jitter(340), now);
    wood.frequency.exponentialRampToValueAtTime(160, now + 0.045);
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.22, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    wood.connect(wg);
    this.routeSfx(wg, 0.18);
    wood.start(now);
    wood.stop(now + 0.055);

    // Layer 3: Wet rubber ink-pad squish + paper smack
    const ink = ctx.createBufferSource();
    ink.buffer = this.pinkNoise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(kind === 'shred' ? 980 : 1350, now);
    f.Q.value = 1.6;
    const ig = ctx.createGain();
    ig.gain.setValueAtTime(0.24, now + 0.006);
    ig.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    ink.connect(f).connect(ig);
    this.routeSfx(ig, 0.14);
    ink.start(now + 0.006, Math.random() * 0.5, 0.08);
  }

  playRefundChime(combo: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Authentic mechanical cash-register bell ascending pentatonic intervals
    const scale = [1, 1.122, 1.26, 1.498, 1.682, 2.0];
    const mult = scale[Math.min(combo, scale.length - 1)];
    const base = 1046.5 * mult;

    // Mechanical spring drawer click
    if (this.whiteNoise) {
      const clack = ctx.createBufferSource();
      clack.buffer = this.whiteNoise;
      const cf = ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.value = 3400;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.12, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      clack.connect(cf).connect(cg);
      this.routeSfx(cg, 0.12);
      clack.start(now, Math.random() * 0.5, 0.03);
    }

    // Crisp metallic register bell partials
    [
      { f: base, a: 0.18, d: 0.42 },
      { f: base * 1.5, a: 0.12, d: 0.34, delay: 0.055 },
      { f: base * 2.76, a: 0.05, d: 0.22, delay: 0.055 },
    ].forEach((p) => {
      const t = now + (p.delay ?? 0);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.f, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(p.a, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0006, t + p.d);
      osc.connect(g);
      this.routeSfx(g, 0.32);
      osc.start(t);
      osc.stop(t + p.d + 0.02);
    });
  }

  playShredCrunch(mass: number, heavyBogdown: boolean): void {
    const ctx = this.ready();
    if (!ctx || !this.pinkNoise || !this.whiteNoise) return;
    const now = ctx.currentTime;
    const dur = heavyBogdown ? 0.62 : 0.34;

    // Layer 1: Dual-shaft industrial shredder motor torque + bogdown sag
    const motor = ctx.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.setValueAtTime(heavyBogdown ? 92 : 146, now);
    motor.frequency.linearRampToValueAtTime(heavyBogdown ? 42 : 98, now + dur * 0.55);
    motor.frequency.linearRampToValueAtTime(heavyBogdown ? 124 : 158, now + dur);

    const mf = ctx.createBiquadFilter();
    mf.type = 'bandpass';
    mf.frequency.value = heavyBogdown ? 380 : 720;
    mf.Q.value = 1.6;

    const mg = ctx.createGain();
    mg.gain.setValueAtTime(0.26, now);
    mg.gain.exponentialRampToValueAtTime(0.001, now + dur);
    motor.connect(mf).connect(mg);
    this.routeSfx(mg, 0.24);
    motor.start(now);
    motor.stop(now + dur + 0.02);

    // Layer 2: Multi-tooth metallic crunch bursts
    const teethCount = heavyBogdown ? 6 : 4;
    for (let i = 0; i < teethCount; i++) {
      const t = now + i * (dur / teethCount);
      const crunch = ctx.createBufferSource();
      crunch.buffer = this.pinkNoise;
      const cf = ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.value = this.jitter(heavyBogdown ? 900 : 1750, 0.22);
      cf.Q.value = 2.0;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(Math.min(0.32, 0.16 + mass * 0.018), t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      crunch.connect(cf).connect(cg);
      this.routeSfx(cg, 0.18);
      crunch.start(t, Math.random() * 0.7, 0.095);
    }

    // Layer 3: High-voltage spark crackles on heavy items
    if (heavyBogdown) {
      const spark = ctx.createBufferSource();
      spark.buffer = this.whiteNoise;
      const sf = ctx.createBiquadFilter();
      sf.type = 'highpass';
      sf.frequency.value = 4600;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.22, now + 0.04);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      spark.connect(sf).connect(sg);
      this.routeSfx(sg, 0.28);
      spark.start(now + 0.04, Math.random() * 0.5, 0.3);
    }
  }

  playWrongBuzzer(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Warm analog desk error double-buzz (filtered, never harsh square screech)
    [152, 118].forEach((freq, i) => {
      const t = now + i * 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 540;
      f.Q.value = 2.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(f).connect(g);
      this.routeSfx(g, 0.22);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  playServiceBell(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Steel striker ping transient
    const click = ctx.createOscillator();
    click.type = 'triangle';
    click.frequency.setValueAtTime(5200, now);
    click.frequency.exponentialRampToValueAtTime(1900, now + 0.012);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.16, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    click.connect(cg);
    this.routeSfx(cg, 0.2);
    click.start(now);
    click.stop(now + 0.02);

    // Measured spun-brass hotel counter bell inharmonic partials
    const partials = [
      { freq: 1479.98, amp: 0.22, decay: 1.15 },
      { freq: 2962.0, amp: 0.11, decay: 0.72 },
      { freq: 4186.0, amp: 0.065, decay: 0.44 },
      { freq: 5840.0, amp: 0.035, decay: 0.26 },
      { freq: 7410.0, amp: 0.018, decay: 0.14 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.amp, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0005, now + p.decay);
      osc.connect(g);
      this.routeSfx(g, 0.38);
      osc.start(now);
      osc.stop(now + p.decay + 0.04);
    }
  }

  playXrayPing(isScam: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const tones = isScam ? [880, 622.25] : [1174.66];
    tones.forEach((f, idx) => {
      const t = now + idx * 0.07;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
      osc.connect(g);
      this.routeSfx(g, 0.3);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  playSpringKick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g);
    this.routeSfx(g, 0.24);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  playPrinterWhir(): void {
    const ctx = this.ready();
    if (!ctx || !this.whiteNoise) return;
    const now = ctx.currentTime;

    // Crisp thermal stepper-motor feed
    for (let i = 0; i < 8; i++) {
      const t = now + i * 0.042;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(360 + (i % 2) * 70, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
      osc.connect(g);
      this.routeSfx(g, 0.12);
      osc.start(t);
      osc.stop(t + 0.04);
    }

    // Crisp serrated paper tear at end of feed
    const tear = ctx.createBufferSource();
    tear.buffer = this.whiteNoise;
    const tf = ctx.createBiquadFilter();
    tf.type = 'bandpass';
    tf.frequency.setValueAtTime(2800, now + 0.34);
    tf.frequency.exponentialRampToValueAtTime(5400, now + 0.44);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.18, now + 0.34);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    tear.connect(tf).connect(tg);
    this.routeSfx(tg, 0.16);
    tear.start(now + 0.34, Math.random() * 0.4, 0.12);
  }

  playUpgradeBuy(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = now + i * 0.052;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.15, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      osc.connect(g);
      this.routeSfx(g, 0.34);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playQuirk(quirk: ItemQuirk): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    switch (quirk) {
      case 'rubber_chicken': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(255, now + 0.28);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 1150;
        f.Q.value = 3.8;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.connect(f).connect(g);
        this.routeSfx(g, 0.22);
        osc.start(now);
        osc.stop(now + 0.32);
        break;
      }
      case 'bubble_wrap': {
        for (let i = 0; i < 3; i++) {
          const t = now + i * 0.048;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(this.jitter(820, 0.18), t);
          osc.frequency.exponentialRampToValueAtTime(190, t + 0.028);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.18, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
          osc.connect(g);
          this.routeSfx(g, 0.14);
          osc.start(t);
          osc.stop(t + 0.038);
        }
        break;
      }
      case 'frog_hop': {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(410, now + 0.08);
        osc.frequency.exponentialRampToValueAtTime(170, now + 0.14);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.15, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g);
        this.routeSfx(g, 0.2);
        osc.start(now);
        osc.stop(now + 0.17);
        break;
      }
      case 'cat_heavy_friction': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(58, now);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 25;
        const lfoG = ctx.createGain();
        lfoG.gain.value = 16;
        lfo.connect(lfoG).connect(osc.frequency);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.15, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        osc.connect(g);
        this.routeSfx(g, 0.12);
        osc.start(now);
        lfo.start(now);
        osc.stop(now + 0.34);
        lfo.stop(now + 0.34);
        break;
      }
      case 'alarm_tick': {
        // Real metallic twin-bell striker rattle!
        for (let i = 0; i < 6; i++) {
          const t = now + i * 0.028;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(i % 2 === 0 ? 2860 : 3220, t);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.085, t);
          g.gain.exponentialRampToValueAtTime(0.0008, t + 0.04);
          osc.connect(g);
          this.routeSfx(g, 0.3);
          osc.start(t);
          osc.stop(t + 0.045);
        }
        break;
      }
      case 'brick_phone_ring': {
        [1046.5, 1318.5, 1046.5].forEach((f, i) => {
          const t = now + i * 0.055;
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, t);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.09, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
          osc.connect(g);
          this.routeSfx(g, 0.2);
          osc.start(t);
          osc.stop(t + 0.055);
        });
        break;
      }
      case 'owl_hoot': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(385, now + 0.24);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.connect(g);
        this.routeSfx(g, 0.32);
        osc.start(now);
        osc.stop(now + 0.28);
        break;
      }
      case 'doll_blink': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1760, now);
        osc.frequency.exponentialRampToValueAtTime(1661, now + 0.38);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.065, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
        osc.connect(g);
        this.routeSfx(g, 0.45);
        osc.start(now);
        osc.stop(now + 0.44);
        break;
      }
      case 'hopping_teeth': {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1240, now);
        osc.frequency.exponentialRampToValueAtTime(360, now + 0.025);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
        osc.connect(g);
        this.routeSfx(g, 0.16);
        osc.start(now);
        osc.stop(now + 0.036);
        break;
      }
      default:
        break;
    }
  }

  // =========================================================================
  // COMPULSION ENGINE STUDIO AUDIO (PENTATONIC CLIMB, FRENZY, PHONE, QUESTS)
  // =========================================================================

  /** C-Major Pentatonic pitch-climb chime; Streak 10+ locks into euphoric shimmer chord */
  playPentatonicPayout(streak: number, tier: 0 | 1 | 2 | 3): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const semitones = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const semi = semitones[Math.min(Math.max(0, streak - 1), semitones.length - 1)];
    const rate = Math.pow(2, semi / 12);
    const root = 523.25 * rate; // C5 upward

    // Crisp register bell chime
    const partials = streak >= 10 || tier >= 2 ? [1, 1.25, 1.5, 2.0] : [1, 1.5];
    partials.forEach((mult, idx) => {
      const t = now + idx * (tier === 3 ? 0.032 : 0.02);
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(root * mult, t);
      const g = ctx.createGain();
      const peak = (tier === 3 ? 0.2 : 0.14) / (idx + 1);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0008, t + (streak >= 10 ? 0.42 : 0.26));
      osc.connect(g);
      this.routeSfx(g, 0.34);
      osc.start(t);
      osc.stop(t + 0.46);
    });

    // Extra cascading coin trill for Mega Jackpot ($2,500+)
    if (tier === 3) {
      for (let i = 0; i < 5; i++) {
        const t = now + 0.06 + i * 0.045;
        const coin = ctx.createOscillator();
        coin.type = 'sine';
        coin.frequency.setValueAtTime(2200 + i * 260, t);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.11, t);
        cg.gain.exponentialRampToValueAtTime(0.0008, t + 0.12);
        coin.connect(cg);
        this.routeSfx(cg, 0.32);
        coin.start(t);
        coin.stop(t + 0.13);
      }
    }
  }

  /** Heavy mechanical tape-jam pitch-drop when a streak breaks */
  playStreakBreakTapeJam(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(138, now + 0.34);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.34);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(lp).connect(g);
    this.routeSfx(g, 0.22);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  playBubblePop(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(920, 0.16), now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.026);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(g);
    this.routeSfx(g, 0.12);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  playStickyNoteSlap(): void {
    const ctx = this.ready();
    if (!ctx || !this.whiteNoise) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2100, now);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(bp).connect(g);
    this.routeSfx(g, 0.14);
    src.start(now);
    src.stop(now + 0.085);
  }

  playDeskPhoneRing(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Dual metallic bell clapper rattle
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.035;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(1680, t);
      osc2.frequency.setValueAtTime(2240, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
      osc1.connect(g);
      osc2.connect(g);
      this.routeSfx(g, 0.28);
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + 0.055);
      osc2.stop(t + 0.055);
    }
  }

  playManagerGarble(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Muffled brass trombone wah-wah intercom yell
    const freqs = [240, 290, 210, 260, 175];
    freqs.forEach((f, i) => {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.linearRampToValueAtTime(f * 0.82, t + 0.09);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(720, t);
      bp.Q.value = 4.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(bp).connect(g);
      this.routeSfx(g, 0.25);
      osc.start(t);
      osc.stop(t + 0.11);
    });
  }

  playQuestScratch(): void {
    const ctx = this.ready();
    if (!ctx || !this.pinkNoise) return;
    const now = ctx.currentTime;
    // Chunky red sharpie stroke across paper + crisp reward ding
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600, now);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.16);
    bp.Q.value = 2.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.28, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    src.connect(bp).connect(ng);
    this.routeSfx(ng, 0.1);
    src.start(now);
    src.stop(now + 0.19);

    const ding = ctx.createOscillator();
    ding.type = 'triangle';
    ding.frequency.setValueAtTime(1174.66, now + 0.12);
    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.18, now + 0.12);
    dg.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);
    ding.connect(dg);
    this.routeSfx(dg, 0.34);
    ding.start(now + 0.12);
    ding.stop(now + 0.48);
  }

  playFrenzySiren(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.52);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    osc.connect(lp).connect(g);
    this.routeSfx(g, 0.35);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  playFrenzyBassDrop(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.46);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(g);
    this.routeSfx(g, 0.24);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  playBankShotPing(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1318.5, now);
    osc.frequency.exponentialRampToValueAtTime(1760, now + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    this.routeSfx(g, 0.28);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playChainLightning(): void {
    const ctx = this.ready();
    if (!ctx || !this.whiteNoise) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(hp).connect(g);
    this.routeSfx(g, 0.25);
    src.start(now);
    src.stop(now + 0.16);
  }

  playGoldFanfare(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.35);
      osc.connect(g);
      this.routeSfx(g, 0.38);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playCursedHum(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.38);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(g);
    this.routeSfx(g, 0.45);
    osc.start(now);
    osc.stop(now + 0.45);
  }
}
