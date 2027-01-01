import type { AudioSettings, CustomClipSlot, Team } from './types';

export class StadiumAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;

  private crowdSource: AudioBufferSourceNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicActive = false;

  private settings: AudioSettings;
  private customClips: Partial<Record<CustomClipSlot, { url: string; el: HTMLAudioElement }>> = {};
  private customMusicEl: HTMLAudioElement | null = null;

  private lastTickTime = 0;
  private lastBumperTime = 0;
  private lastPortalTime = 0;
  private lastShutterTime = 0;
  private crowdExcitement = 0;
  private voices: SpeechSynthesisVoice[] = [];
  private activeCaptionHandler: ((text: string) => void) | null = null;

  constructor(initial: AudioSettings) {
    this.settings = { ...initial };
    this.loadVoices();
  }

  public setCaptionHandler(cb: (text: string) => void): void {
    this.activeCaptionHandler = cb;
  }

  public getVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const v = window.speechSynthesis.getVoices();
    if (v.length) this.voices = v;
    return this.voices.filter((x) => x.lang.toLowerCase().startsWith('en'));
  }

  private loadVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = () => {
      this.voices = window.speechSynthesis.getVoices();
    };
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
  }

  private pickMaleVoice(): SpeechSynthesisVoice | null {
    const english = this.getVoices();
    if (!english.length) return null;

    if (this.settings.voiceURI) {
      const exact = english.find((v) => v.voiceURI === this.settings.voiceURI);
      if (exact) return exact;
    }

    const maleHints = [
      'google uk english male',
      'microsoft david',
      'microsoft mark',
      'microsoft ryan',
      'microsoft guy',
      'microsoft george',
      'daniel',
      'alex',
      'fred',
      'arthur',
      'oliver',
      'aaron',
      'james',
      'male',
    ];
    for (const hint of maleHints) {
      const hit = english.find((v) => v.name.toLowerCase().includes(hint));
      if (hit) return hit;
    }
    return english[0];
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.crowdGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();

      this.sfxGain.connect(this.masterGain);
      this.crowdGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.applyVolumes();
      this.startCrowdBed();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.musicActive && !this.musicTimer) {
      this.startMusicLoop();
    }
  }

  public updateSettings(next: AudioSettings): void {
    this.settings = { ...next };
    this.applyVolumes();
    if (this.settings.muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.customMusicEl) {
      this.customMusicEl.volume = this.settings.muted ? 0 : this.settings.musicVol * 0.8;
      if (this.settings.muted || this.settings.musicVol <= 0.01) {
        this.customMusicEl.pause();
      } else if (this.musicActive) {
        this.customMusicEl.play().catch(() => {});
      }
    }
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.crowdGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVol, now, 0.04);
    this.musicGain.gain.setTargetAtTime(this.settings.musicVol, now, 0.04);
    const crowdTarget = (0.045 + this.crowdExcitement * 0.14) * this.settings.crowdVol;
    this.crowdGain.gain.setTargetAtTime(crowdTarget, now, 0.12);
  }

  public setMusicPlaying(active: boolean): void {
    this.musicActive = active;
    if (this.customClips.music) {
      const el = this.customClips.music.el;
      el.loop = true;
      el.volume = this.settings.muted ? 0 : this.settings.musicVol * 0.8;
      this.customMusicEl = el;
      this.stopSynthMusic();
      if (active && !this.settings.muted && this.settings.musicVol > 0.01) {
        el.play().catch(() => {});
      } else {
        el.pause();
      }
      return;
    }

    if (active) {
      this.startMusicLoop();
    } else {
      this.stopSynthMusic();
    }
  }

  private startCrowdBed(): void {
    if (!this.ctx || !this.crowdGain || this.crowdSource) return;
    // Generate seamless 4s pink-ish stadium crowd noise buffer
    const sr = this.ctx.sampleRate;
    const len = sr * 4;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.07;
      b6 = white * 0.115926;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 0.55;

    src.connect(filter);
    filter.connect(this.crowdGain);
    src.start();

    this.crowdSource = src;
    this.crowdFilter = filter;
  }

  public setCrowdExcitement(level: number): void {
    this.crowdExcitement = Math.max(0, Math.min(1, level));
    if (!this.ctx || !this.crowdGain || !this.crowdFilter) return;
    const now = this.ctx.currentTime;
    const targetVol = (0.045 + this.crowdExcitement * 0.22) * this.settings.crowdVol;
    this.crowdGain.gain.setTargetAtTime(targetVol, now, 0.12);
    this.crowdFilter.frequency.setTargetAtTime(560 + this.crowdExcitement * 640, now, 0.15);
  }

  private startMusicLoop(): void {
    if (this.musicTimer || !this.ctx || !this.musicGain) return;
    // 118 BPM energetic stadium bass & percussive pulse (E minor hype groove)
    const bassNotes = [82.41, 82.41, 98.0, 82.41, 110.0, 98.0, 73.42, 82.41];
    this.musicTimer = window.setInterval(() => {
      if (!this.musicActive || this.settings.muted || this.settings.musicVol <= 0.01) return;
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = this.musicStep++ % 8;

      // Kick drum on even beats
      if (step % 2 === 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g).connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.17);
      }

      // Stadium clap/hat on offbeats
      if (step % 2 === 1) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(step === 3 || step === 7 ? 1400 : 2800, now);
        g.gain.setValueAtTime(step === 3 || step === 7 ? 0.045 : 0.022, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(g).connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.05);
      }

      // Driving bass synth
      const bass = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      const bf = this.ctx.createBiquadFilter();
      bass.type = 'sawtooth';
      bass.frequency.value = bassNotes[step];
      bf.type = 'lowpass';
      bf.frequency.value = 340;
      bg.gain.setValueAtTime(0.085, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      bass.connect(bf).connect(bg).connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 0.24);
    }, 254); // ~118 BPM 8th notes
  }

  private stopSynthMusic(): void {
    if (this.musicTimer) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public setCustomClip(slot: CustomClipSlot, url: string | null): void {
    const existing = this.customClips[slot];
    if (existing) {
      existing.el.pause();
      if (existing.url.startsWith('blob:')) {
        URL.revokeObjectURL(existing.url);
      }
      delete this.customClips[slot];
    }
    if (!url) {
      if (slot === 'music') {
        this.customMusicEl = null;
        if (this.musicActive) this.startMusicLoop();
      }
      return;
    }

    const el = new Audio(url);
    el.preload = 'auto';
    this.customClips[slot] = { url, el };

    if (slot === 'music') {
      this.customMusicEl = el;
      this.stopSynthMusic();
      el.loop = true;
      el.volume = this.settings.muted ? 0 : this.settings.musicVol * 0.8;
      if (this.musicActive && !this.settings.muted && this.settings.musicVol > 0.01) {
        el.play().catch(() => {});
      }
    }
  }

  public testCustomClip(slot: CustomClipSlot): void {
    this.unlock();
    const clip = this.customClips[slot];
    if (clip) {
      clip.el.currentTime = 0;
      clip.el.volume = slot === 'music' ? this.settings.musicVol * 0.8 : Math.max(0.2, this.settings.sfxVol);
      clip.el.play().catch(() => {});
      if (slot === 'music') {
        window.setTimeout(() => {
          if (!this.musicActive) clip.el.pause();
        }, 3000);
      }
    } else if (slot === 'goalHorn') {
      this.playGoalHorn(false);
    } else if (slot === 'win') {
      this.playWinFanfare();
    } else if (slot === 'messiGoal') {
      this.speak('Goal for Messi! What a finish!', true);
    } else if (slot === 'ronaldoGoal') {
      this.speak('Ronaldo scores! Unbelievable!', true);
    }
  }

  private playTone(
    freq: number,
    dur: number,
    vol: number,
    type: OscillatorType = 'sine',
    endFreq?: number,
    dest?: AudioNode | null,
    delay = 0
  ): void {
    if (this.settings.muted || !this.ctx || this.ctx.state !== 'running') return;
    const target = dest ?? this.sfxGain;
    if (!target) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(Math.max(0.0001, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(target);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  public playPegHit(intensity = 0.5): void {
    if (!this.ctx || this.settings.muted || this.settings.sfxVol <= 0.01) return;
    const now = performance.now();
    if (now - this.lastTickTime < 48) return;
    this.lastTickTime = now;
    const base = 680 + Math.random() * 260;
    this.playTone(base, 0.055, 0.05 + intensity * 0.04, 'triangle', base * 0.72);
  }

  public playBumperHit(): void {
    if (!this.ctx || this.settings.muted || this.settings.sfxVol <= 0.01) return;
    const now = performance.now();
    if (now - this.lastBumperTime < 75) return;
    this.lastBumperTime = now;
    this.playTone(230, 0.14, 0.14, 'square', 460);
    this.playTone(115, 0.12, 0.16, 'sine', 65);
  }

  public playPortalWarp(): void {
    if (!this.ctx || this.settings.muted || this.settings.sfxVol <= 0.01) return;
    const now = performance.now();
    if (now - this.lastPortalTime < 140) return;
    this.lastPortalTime = now;
    this.playTone(190, 0.22, 0.11, 'sawtooth', 760);
    this.playTone(380, 0.18, 0.07, 'sine', 960, undefined, 0.04);
  }

  public playShutterHit(): void {
    if (!this.ctx || this.settings.muted || this.settings.sfxVol <= 0.01) return;
    const now = performance.now();
    if (now - this.lastShutterTime < 90) return;
    this.lastShutterTime = now;
    this.playTone(150, 0.06, 0.08, 'square', 85);
  }

  public playGoldenPickup(): void {
    if (!this.ctx || this.settings.muted || this.settings.sfxVol <= 0.01) return;
    const notes = [587.33, 880, 1174.66, 1567.98];
    notes.forEach((f, i) => {
      this.playTone(f, 0.18, 0.12, 'triangle', undefined, undefined, i * 0.055);
    });
  }

  public playGoalHorn(isGolden: boolean): void {
    if (this.settings.muted) return;
    const customHorn = this.customClips.goalHorn;
    if (customHorn) {
      customHorn.el.currentTime = 0;
      customHorn.el.volume = this.settings.sfxVol;
      customHorn.el.play().catch(() => {});
      return;
    }
    if (!this.ctx || this.settings.sfxVol <= 0.01) return;
    // Rich stadium brass horn triad
    const freqs = isGolden ? [164.81, 207.65, 246.94, 329.63] : [146.83, 185.0, 220.0];
    const dur = isGolden ? 0.9 : 0.62;
    for (const f of freqs) {
      this.playTone(f, dur, 0.085, 'sawtooth', f * 0.992);
    }
    // Low sub punch
    this.playTone(73.42, 0.45, 0.18, 'sine', 52);
  }

  public playCrowdRoar(durationSec = 1.25): void {
    if (this.settings.muted || !this.ctx || !this.crowdGain || this.settings.crowdVol <= 0.01) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const p = i / len;
      const env = Math.sin(Math.PI * Math.pow(p, 0.65));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 920;
    f.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.value = 0.48 * this.settings.crowdVol;
    src.connect(f).connect(g).connect(this.masterGain ?? this.ctx.destination);
    src.start();
  }

  public playWinFanfare(): void {
    if (this.settings.muted) return;
    const winClip = this.customClips.win;
    if (winClip) {
      winClip.el.currentTime = 0;
      winClip.el.volume = Math.max(0.2, this.settings.commentatorVol);
      winClip.el.play().catch(() => {});
    }
    if (!this.ctx || this.settings.sfxVol <= 0.01) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const times = [0, 0.13, 0.26, 0.42, 0.62, 0.76];
    notes.forEach((f, i) => {
      this.playTone(f, i === notes.length - 1 ? 0.85 : 0.22, 0.15, 'triangle', undefined, undefined, times[i]);
    });
    this.playCrowdRoar(2.4);
  }

  public playStartWhistle(): void {
    if (this.settings.muted || !this.ctx || this.settings.sfxVol <= 0.01) return;
    this.playTone(2650, 0.22, 0.09, 'sine', 2480);
    this.playTone(2720, 0.18, 0.05, 'triangle', 2550, undefined, 0.02);
  }

  public speak(text: string, force = false): void {
    this.activeCaptionHandler?.(text);
    if (this.settings.muted || this.settings.commentatorVol <= 0.01) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (synth.speaking && !force) return;
    if (synth.speaking && force) synth.cancel();

    const u = new SpeechSynthesisUtterance(text);
    const voice = this.pickMaleVoice();
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'en-US';
    u.volume = Math.max(0, Math.min(1, this.settings.commentatorVol));
    u.rate = 1.09; // energetic broadcast cadence
    u.pitch = 0.92; // fuller male announcer tone
    synth.speak(u);
  }

  public commentGoal(
    team: Team,
    score: [number, number],
    names: [string, string],
    pts: number,
    streakCount: number,
    isWinner: boolean,
    target: number,
    speed: number
  ): void {
    const teamName = names[team];
    const otherName = names[team === 0 ? 1 : 0];

    if (isWinner) {
      this.playWinFanfare();
      if (!this.customClips.win) {
        this.speak(`${teamName} wins the match! ${score[0]} to ${score[1]}! What a legendary showdown!`, true);
      }
      return;
    }

    // Play custom goal clip if user uploaded one
    const slot: CustomClipSlot = team === 0 ? 'messiGoal' : 'ronaldoGoal';
    const customClip = this.customClips[slot];
    if (customClip && !this.settings.muted) {
      customClip.el.currentTime = 0;
      customClip.el.volume = Math.max(0.2, this.settings.commentatorVol);
      customClip.el.play().catch(() => {});
      this.activeCaptionHandler?.(
        pts > 1 ? `GOLDEN GOAL! ${teamName.toUpperCase()} +${pts}!` : `${teamName.toUpperCase()} SCORES!`
      );
      return;
    }

    // At 5x/10x speed, throttle spoken commentary so it never stacks annoyingly
    const total = score[0] + score[1];
    if (speed >= 5 && pts === 1 && total % 5 !== 0 && streakCount < 4) {
      this.activeCaptionHandler?.(`${teamName} +${pts} (${score[0]}–${score[1]})`);
      return;
    }

    const diff = score[0] - score[1];
    const leader = diff > 0 ? names[0] : names[1];
    const absDiff = Math.abs(diff);
    const remaining = target - score[team];

    let line = '';
    if (remaining <= 5 && remaining > 0) {
      line = `${teamName} is ${remaining} away from victory! The stadium is erupting!`;
    } else if (pts >= 5) {
      line = `Golden goal for ${teamName}! Plus ${pts} huge points!`;
    } else if (streakCount >= 5 && streakCount % 2 === 1) {
      line = `Unstoppable! ${teamName} is on a ${streakCount} goal streak!`;
    } else if (streakCount === 3) {
      line = `Hat trick! ${teamName} makes it three in a row!`;
    } else if (diff === 0) {
      line = `${teamName} strikes back! We are all tied at ${score[team]}!`;
    } else if (total % 10 === 0) {
      line = `${teamName} scores! ${names[0]} ${score[0]}, ${names[1]} ${score[1]}!`;
    } else {
      const exclaims = [
        `Goal for ${teamName}!`,
        `Oh, what a drop by ${teamName}!`,
        `${teamName} finds the hole!`,
        `Right in for ${teamName}!`,
        `Boom! ${teamName} takes it!`,
      ];
      const opener = exclaims[Math.floor(Math.random() * exclaims.length)];
      if (absDiff <= 2) {
        line = `${opener} ${leader} leads by ${absDiff}!`;
      } else {
        line = `${opener} ${leader} stretches ahead of ${otherName} by ${absDiff}!`;
      }
    }

    this.speak(line, pts >= 5 || streakCount === 3 || remaining <= 5);
  }

  public dispose(): void {
    this.stopSynthMusic();
    if (this.customMusicEl) {
      this.customMusicEl.pause();
    }
    try {
      this.crowdSource?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
