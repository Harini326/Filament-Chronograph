/**
 * Filament Chronograph (G0724)
 * Lightweight procedural Web Audio engine.
 * Respects autoplay restrictions and degrades silently if AudioContext is unavailable.
 */

export function createAudioEngine(options = {}) {
  let muted = Boolean(options.muted);
  let volume = Number.isFinite(options.volume) ? Math.max(0, Math.min(1, options.volume)) : 0.35;
  let ctx = null;
  let masterGain = null;
  let humOsc = null;
  let humGain = null;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : volume;
      masterGain.connect(ctx.destination);

      // Subtle low vacuum-tube transformer hum bed
      humOsc = ctx.createOscillator();
      humGain = ctx.createGain();
      humOsc.type = "sine";
      humOsc.frequency.value = 60;
      humGain.gain.value = 0.018;
      humOsc.connect(humGain);
      humGain.connect(masterGain);
      humOsc.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, duration, type = "sine", gainLevel = 0.16, endFreq = null, delay = 0) {
    if (muted) return false;
    const ac = ensureContext();
    if (!ac || !masterGain) return false;
    try {
      const now = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainLevel, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);
      return true;
    } catch {
      return false;
    }
  }

  return {
    unlock() {
      ensureContext();
    },

    setMuted(next) {
      muted = Boolean(next);
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
      }
      return muted;
    },

    toggleMute() {
      return this.setMuted(!muted);
    },

    isMuted: () => muted,

    setVolume(next) {
      volume = Math.max(0, Math.min(1, Number(next) || 0));
      if (masterGain && ctx && !muted) {
        masterGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
      }
      return volume;
    },

    playBeatTick(accent = false) {
      return tone(accent ? 880 : 620, 0.045, "triangle", accent ? 0.075 : 0.04, 340);
    },

    playSelect() {
      return tone(520, 0.055, "sine", 0.08, 680);
    },

    playPlace(cooling = false) {
      return cooling
        ? tone(440, 0.14, "triangle", 0.12, 740)
        : tone(280, 0.08, "square", 0.06, 210);
    },

    playSync(label) {
      if (label === "PERFECT") {
        tone(587.33, 0.24, "sine", 0.18, null, 0);
        return tone(880, 0.34, "triangle", 0.15, null, 0.055);
      }
      if (label === "GOOD") {
        return tone(523.25, 0.18, "triangle", 0.14, 659.25);
      }
      return tone(185, 0.22, "sawtooth", 0.11, 118);
    },

    playOverheat() {
      return tone(340, 0.16, "sawtooth", 0.09, 260);
    },

    playWin() {
      tone(523.25, 0.22, "triangle", 0.16, null, 0);
      tone(659.25, 0.22, "triangle", 0.16, null, 0.11);
      return tone(783.99, 0.42, "sine", 0.18, null, 0.22);
    },

    playLose() {
      tone(293.66, 0.26, "sawtooth", 0.12, 220, 0);
      return tone(196, 0.4, "sawtooth", 0.12, 130, 0.18);
    },

    destroy() {
      if (humOsc) {
        try { humOsc.stop(); } catch {}
        humOsc = null;
      }
      if (ctx && typeof ctx.close === "function") {
        ctx.close().catch(() => {});
      }
      ctx = null;
      masterGain = null;
    },
  };
}
