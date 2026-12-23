export type FxProfile = "clean_phone" | "voice_note" | "parasite_subtle" | "parasite_glitch";

type PitchAudioElement = HTMLAudioElement & {
  preservesPitch?: boolean;
  mozPreservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
};

type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext };

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private ambientStarted = false;
  private clipCache = new Map<string, string>();
  private preloadPromises = new Map<string, Promise<void>>();
  private voiceEl: PitchAudioElement | null = null;
  private voiceNodes: AudioNode[] = [];
  private voiceLfo: OscillatorNode | null = null;
  private voiceSeq = 0;
  private ringTimer: number | null = null;
  private ringNodes = new Set<OscillatorNode>();

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private startAmbient(ctx: AudioContext): void {
    if (this.ambientStarted || !this.masterGain) return;
    this.ambientStarted = true;
    const hum = ctx.createOscillator();
    const humGain = ctx.createGain();
    hum.type = "sine";
    hum.frequency.value = 58;
    humGain.gain.value = 0.016;
    hum.connect(humGain).connect(this.masterGain);
    hum.start();

    const air = ctx.createBufferSource();
    const airFilter = ctx.createBiquadFilter();
    const airGain = ctx.createGain();
    air.buffer = this.createNoiseBuffer(ctx, 2);
    air.loop = true;
    airFilter.type = "bandpass";
    airFilter.frequency.value = 420;
    airFilter.Q.value = 0.7;
    airGain.gain.value = 0.006;
    air.connect(airFilter).connect(airGain).connect(this.masterGain);
    air.start();
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx) this.startAmbient(ctx);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.015);
    }
    if (this.voiceEl) this.voiceEl.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public preloadClip(clipId: string): Promise<void> {
    if (!clipId || this.clipCache.has(clipId)) return Promise.resolve();
    const existing = this.preloadPromises.get(clipId);
    if (existing) return existing;
    const promise = (async (): Promise<void> => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}audio/${clipId}.mp3`);
        if (!res.ok) return;
        const blob = await res.blob();
        this.clipCache.set(clipId, URL.createObjectURL(blob));
      } catch {
      } finally {
        this.preloadPromises.delete(clipId);
      }
    })();
    this.preloadPromises.set(clipId, promise);
    return promise;
  }

  private routeVoiceFx(ctx: AudioContext, src: MediaElementAudioSourceNode, fx: FxProfile): void {
    const out = this.masterGain;
    if (!out) return;
    const nodes: AudioNode[] = [src];
    if (fx === "clean_phone") {
      const hp = ctx.createBiquadFilter();
      const lp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 300;
      lp.type = "lowpass";
      lp.frequency.value = 3400;
      src.connect(hp).connect(lp).connect(out);
      nodes.push(hp, lp);
    } else if (fx === "voice_note") {
      const shelf = ctx.createBiquadFilter();
      const lp = ctx.createBiquadFilter();
      shelf.type = "lowshelf";
      shelf.frequency.value = 220;
      shelf.gain.value = 4.5;
      lp.type = "lowpass";
      lp.frequency.value = 5600;
      src.connect(shelf).connect(lp).connect(out);
      nodes.push(shelf, lp);
    } else if (fx === "parasite_subtle") {
      const delay = ctx.createDelay(0.1);
      const wet = ctx.createGain();
      const hp = ctx.createBiquadFilter();
      delay.delayTime.value = 0.028;
      wet.gain.value = 0.36;
      hp.type = "highpass";
      hp.frequency.value = 420;
      src.connect(out);
      src.connect(delay).connect(hp).connect(wet).connect(out);
      nodes.push(delay, hp, wet);
    } else {
      const bp = ctx.createBiquadFilter();
      const delay = ctx.createDelay(0.15);
      const fb = ctx.createGain();
      const wet = ctx.createGain();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      bp.type = "bandpass";
      bp.frequency.value = 1450;
      bp.Q.value = 2.4;
      delay.delayTime.value = 0.045;
      fb.gain.value = 0.42;
      wet.gain.value = 0.55;
      lfo.type = "sine";
      lfo.frequency.value = 7.5;
      lfoGain.gain.value = 0.004;
      lfo.connect(lfoGain).connect(delay.delayTime);
      lfo.start();
      src.connect(bp).connect(out);
      bp.connect(delay).connect(wet).connect(out);
      delay.connect(fb).connect(delay);
      this.voiceLfo = lfo;
      nodes.push(bp, delay, fb, wet, lfo, lfoGain);
    }
    this.voiceNodes = nodes;
  }

  public async playVoice(clipId: string, fxProfile: FxProfile, onEnded?: () => void): Promise<void> {
    const ctx = this.ensureContext();
    this.stopVoice();
    const seq = ++this.voiceSeq;
    const el = new Audio(this.clipCache.get(clipId) ?? `${import.meta.env.BASE_URL}audio/${clipId}.mp3`) as PitchAudioElement;
    el.preload = "auto";
    el.muted = this.muted;
    this.voiceEl = el;

    await new Promise<void>((resolve) => {
      if (el.readyState >= 3) { resolve(); return; }
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        el.removeEventListener("canplay", finish);
        el.removeEventListener("error", finish);
        resolve();
      };
      const timer = window.setTimeout(finish, 1200);
      el.addEventListener("canplay", finish, { once: true });
      el.addEventListener("error", finish, { once: true });
      el.load();
    });

    if (seq !== this.voiceSeq || this.voiceEl !== el) return;
    el.currentTime = 0;
    el.playbackRate = 1.0;
    el.preservesPitch = true;
    el.mozPreservesPitch = true;
    el.webkitPreservesPitch = true;

    if (ctx && this.masterGain) {
      try {
        this.routeVoiceFx(ctx, ctx.createMediaElementSource(el), fxProfile);
      } catch {}
    }

    let ended = false;
    const handleDone = (): void => {
      if (ended) return;
      ended = true;
      if (this.voiceEl === el) this.stopVoice();
      onEnded?.();
    };

    el.onended = handleDone;
    el.onerror = handleDone;
    try {
      await el.play();
    } catch {
      handleDone();
    }
  }

  public stopVoice(): void {
    this.voiceSeq++;
    if (this.voiceEl) {
      this.voiceEl.onended = null;
      this.voiceEl.onerror = null;
      this.voiceEl.pause();
      this.voiceEl.src = "";
      this.voiceEl = null;
    }
    if (this.voiceLfo) {
      try { this.voiceLfo.stop(); } catch {}
      this.voiceLfo = null;
    }
    for (const node of this.voiceNodes) {
      try { node.disconnect(); } catch {}
    }
    this.voiceNodes = [];
  }

  private playTone(freq: number, dur: number, vol: number, type: OscillatorType, endFreq?: number, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  public playRing(): void {
    this.stopRing();
    const burst = (): void => {
      const ctx = this.ensureContext();
      if (!ctx || !this.masterGain) return;
      const t0 = ctx.currentTime;
      for (const offset of [0, 0.45]) {
        for (const freq of [440, 480]) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.0001, t0 + offset);
          gain.gain.linearRampToValueAtTime(0.07, t0 + offset + 0.02);
          gain.gain.setValueAtTime(0.07, t0 + offset + 0.3);
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.34);
          osc.connect(gain).connect(this.masterGain);
          this.ringNodes.add(osc);
          osc.onended = () => {
            this.ringNodes.delete(osc);
            try { osc.disconnect(); gain.disconnect(); } catch {}
          };
          osc.start(t0 + offset);
          osc.stop(t0 + offset + 0.36);
        }
      }
    };
    burst();
    this.ringTimer = window.setInterval(burst, 2600);
  }

  public stopRing(): void {
    if (this.ringTimer !== null) {
      window.clearInterval(this.ringTimer);
      this.ringTimer = null;
    }
    for (const osc of this.ringNodes) {
      osc.onended = null;
      try { osc.stop(); osc.disconnect(); } catch {}
    }
    this.ringNodes.clear();
  }

  public playNotify(): void {
    this.playTone(880, 0.11, 0.09, "sine");
    this.playTone(1320, 0.16, 0.08, "sine", undefined, 0.08);
  }

  public playTap(): void {
    this.playTone(620, 0.028, 0.06, "triangle", 260);
  }

  public playCountdownTick(): void {
    this.playTone(1240, 0.04, 0.07, "square", 980);
  }

  public playDeathGlitch(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t0 = ctx.currentTime;
    const noise = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    noise.buffer = this.createNoiseBuffer(ctx, 0.42);
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1600, t0);
    filter.frequency.exponentialRampToValueAtTime(220, t0 + 0.4);
    gain.gain.setValueAtTime(0.22, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
    noise.connect(filter).connect(gain).connect(this.masterGain);
    noise.start(t0);
    this.playTone(190, 0.42, 0.16, "sawtooth", 44);
  }

  public playRewind(): void {
    this.playTone(180, 0.34, 0.1, "sawtooth", 1480);
    this.playTone(320, 0.28, 0.07, "triangle", 1960, 0.04);
  }

  public playDoorKnock(count = 3): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const n = Math.max(0, Math.floor(count));
    const now = ctx.currentTime;
    const pattern: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = now + i * 0.28;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(118, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(260, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.6, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.24);
      if (i > 0) pattern.push(160);
      pattern.push(45 + i * 15);
    }
    if (pattern.length > 0) this.haptic(pattern);
  }

  public playSwitchClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.028);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
    this.haptic(14);
  }

  public playDoorCreak(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.linearRampToValueAtTime(92, now + 1.4);
    lfo.frequency.setValueAtTime(14, now);
    lfoGain.gain.setValueAtTime(18, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(420, now);
    filter.Q.setValueAtTime(6, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 1.6);
    lfo.stop(now + 1.6);
  }

  public playPageTurn(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.Q.setValueAtTime(1.4, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    this.haptic(10);
  }

  public playHeartbeat(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    for (const [offset, peak] of [[0, 0.38], [0.22, 0.26]] as const) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(58, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.14);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    }
  }

  public haptic(pattern: number | number[]): void {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try { navigator.vibrate(pattern); } catch {}
    }
  }
}

export const audioEngine = new AudioEngine();
