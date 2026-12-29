/**
 * Synthesizes a realistic, pleasant dual-tone telephone ringback tone (440 Hz + 480 Hz)
 * while connecting a live call to IQRA. Stops immediately on connect or cancel.
 */
export class CallRingtone {
  private ctx: AudioContext | null = null;
  private loopTimer: number | null = null;
  private activeOscillators: OscillatorNode[] = [];
  private activeGains: GainNode[] = [];
  private stopped = false;

  start(): void {
    this.stop();
    this.stopped = false;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const playBurst = () => {
        if (this.stopped || !this.ctx) return;
        const c = this.ctx;
        const now = c.currentTime;
        const duration = 1.45;

        const master = c.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.gain.exponentialRampToValueAtTime(0.11, now + 0.045);
        master.gain.setValueAtTime(0.11, now + duration - 0.08);
        master.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        master.connect(c.destination);

        const osc1 = c.createOscillator();
        const osc2 = c.createOscillator();
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, now);
        osc2.frequency.setValueAtTime(480, now);

        osc1.connect(master);
        osc2.connect(master);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + duration + 0.04);
        osc2.stop(now + duration + 0.04);

        this.activeOscillators.push(osc1, osc2);
        this.activeGains.push(master);

        osc1.onended = () => {
          this.activeOscillators = this.activeOscillators.filter((o) => o !== osc1 && o !== osc2);
          this.activeGains = this.activeGains.filter((g) => g !== master);
        };
      };

      playBurst();
      this.loopTimer = window.setInterval(() => {
        if (!this.stopped) playBurst();
      }, 3400);
    } catch {
      // AudioContext blocked or unsupported; silently skip ringtone.
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.loopTimer !== null) {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    for (const gain of this.activeGains) {
      try {
        gain.gain.cancelScheduledValues(0);
        gain.gain.setValueAtTime(0.0001, this.ctx?.currentTime ?? 0);
      } catch {
        // Ignore cleanup errors.
      }
    }
    for (const osc of this.activeOscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
    }
    this.activeOscillators = [];
    this.activeGains = [];
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

/**
 * Plays a realistic, warm ascending meeting connection chime when joining the AI Interview Room.
 */
export function playMeetingConnectChime(): void {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime + 0.04;
    const notes = [
      { freq: 523.25, start: 0, dur: 0.28, gain: 0.11 }, // C5
      { freq: 659.25, start: 0.13, dur: 0.34, gain: 0.12 }, // E5
      { freq: 783.99, start: 0.26, dur: 0.56, gain: 0.11 }, // G5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const gain = ctx.createGain();
      const harmonicGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(note.freq * 2, now + note.start);
      harmonicGain.gain.setValueAtTime(0.08, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);

      osc.connect(gain);
      harmonic.connect(harmonicGain);
      harmonicGain.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + note.start);
      harmonic.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.05);
      harmonic.stop(now + note.start + note.dur + 0.05);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1250);
  } catch {
    // Ignore blocked Web Audio playback.
  }
}

