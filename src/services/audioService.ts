export function midiToFrequency(pitch: number): number {
  return 440 * Math.pow(2, (pitch - 69) / 12);
}

export function velocityToGain(velocity = 100): number {
  const norm = Math.max(0.05, Math.min(1, velocity / 127));
  return 0.04 + 0.36 * Math.pow(norm, 1.3);
}

export interface DemoNoteEvent {
  pitch: number;
  startSec: number;
  durationSec: number;
  velocity?: number;
}

interface ActiveVoice {
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  gain: GainNode;
  autoStopTimer: ReturnType<typeof setTimeout>;
}

class AudioService {
  private ctx: AudioContext | null = null;
  private isMuted = false;
  private gestureHooked = false;
  private stateListeners = new Set<(running: boolean) => void>();
  private activeVoices = new Map<number, ActiveVoice>();

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.ctx.onstatechange = () => {
        const running = this.ctx?.state === 'running';
        this.stateListeners.forEach((cb) => cb(running));
      };
    }
    return this.ctx;
  }

  public onRunningChange(cb: (running: boolean) => void): () => void {
    this.stateListeners.add(cb);
    cb(this.isRunning());
    return () => this.stateListeners.delete(cb);
  }

  public initGestureUnlock(): void {
    if (typeof window === 'undefined' || this.gestureHooked) return;
    this.gestureHooked = true;

    const handleGesture = () => {
      void this.unlock();
    };

    window.addEventListener('pointerdown', handleGesture, { passive: true, capture: true });
    window.addEventListener('keydown', handleGesture, { passive: true, capture: true });
    window.addEventListener('touchstart', handleGesture, { passive: true, capture: true });
  }

  public async unlock(): Promise<boolean> {
    const ctx = this.getContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    const running = ctx.state === 'running';
    this.stateListeners.forEach((cb) => cb(running));
    return running;
  }

  public isRunning(): boolean {
    return this.ctx?.state === 'running';
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (muted) {
      this.stopAll();
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  /**
   * Starts a sustained note that rings while the key is held down,
   * with volume and harmonic brightness scaled by MIDI velocity (1..127).
   */
  public noteOn(pitch: number, velocity = 100): void {
    if (this.isMuted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    // Cleanly release any existing voice on the same pitch before re-striking
    if (this.activeVoices.has(pitch)) {
      this.noteOff(pitch);
    }

    const now = ctx.currentTime;
    const freq = midiToFrequency(pitch);
    const normVel = Math.max(0.05, Math.min(1, velocity / 127));
    const peakGain = velocityToGain(velocity);
    const sustainGain = Math.max(0.015, peakGain * 0.45);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const osc2Gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);
    osc2Gain.gain.setValueAtTime(0.12 + 0.25 * normVel, now);

    filter.type = 'lowpass';
    const brightCutoff = Math.min(7500, freq * (2.5 + 5.5 * normVel));
    filter.frequency.setValueAtTime(brightCutoff, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(350, freq * 1.8), now + 1.2);

    // Attack -> initial piano decay -> long natural string ring while held
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(sustainGain, now + 0.45);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.005, sustainGain * 0.25), now + 4.5);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);

    // Safety cap after 15s in case a noteOff event is missed
    const autoStopTimer = setTimeout(() => {
      this.noteOff(pitch);
    }, 15000);

    this.activeVoices.set(pitch, { osc1, osc2, gain, autoStopTimer });
  }

  /**
   * Releases a ringing note smoothly when the key is lifted.
   */
  public noteOff(pitch: number): void {
    const voice = this.activeVoices.get(pitch);
    if (!voice) return;
    this.activeVoices.delete(pitch);
    clearTimeout(voice.autoStopTimer);

    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    const currentVal = Math.max(0.0001, voice.gain.gain.value);
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(currentVal, now);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    try {
      voice.osc1.stop(now + 0.24);
      voice.osc2.stop(now + 0.24);
    } catch {
      // Ignore if already stopped
    }
  }

  public stopAll(): void {
    Array.from(this.activeVoices.keys()).forEach((pitch) => this.noteOff(pitch));
  }

  public playNote(pitch: number, durationSec = 0.45, velocity = 100): void {
    this.noteOn(pitch, velocity);
    setTimeout(() => {
      this.noteOff(pitch);
    }, durationSec * 1000);
  }

  /**
   * Plays a timed sequence of DemoNoteEvents, sustaining each note for its exact durationSec.
   */
  public async playDemoEvents(
    events: DemoNoteEvent[],
    onNoteStart?: (event: DemoNoteEvent) => void,
    onNoteEnd?: (event: DemoNoteEvent) => void,
    onComplete?: () => void
  ): Promise<() => void> {
    await this.unlock();
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let maxEndMs = 0;

    for (const ev of events) {
      const startMs = Math.max(0, ev.startSec * 1000);
      const durMs = Math.max(80, ev.durationSec * 1000);
      const endMs = startMs + durMs;
      if (endMs > maxEndMs) maxEndMs = endMs;

      timers.push(
        setTimeout(() => {
          if (cancelled) return;
          this.noteOn(ev.pitch, ev.velocity ?? 95);
          onNoteStart?.(ev);
        }, startMs)
      );

      timers.push(
        setTimeout(() => {
          if (cancelled) return;
          this.noteOff(ev.pitch);
          onNoteEnd?.(ev);
        }, endMs)
      );
    }

    if (onComplete) {
      timers.push(
        setTimeout(() => {
          if (!cancelled) onComplete();
        }, maxEndMs + 100)
      );
    }

    return () => {
      cancelled = true;
      timers.forEach((t) => clearTimeout(t));
      this.stopAll();
    };
  }

  public async playDemoSequence(
    pitches: number[],
    bpm = 100,
    onStep?: (index: number) => void
  ): Promise<() => void> {
    const stepSec = 60 / bpm;
    const events: DemoNoteEvent[] = pitches.map((pitch, idx) => ({
      pitch,
      startSec: idx * stepSec,
      durationSec: stepSec * 0.9,
      velocity: 95,
    }));
    let idx = 0;
    return this.playDemoEvents(events, () => {
      onStep?.(idx++);
    });
  }
}

export const audioService = new AudioService();
