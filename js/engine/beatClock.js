/**
 * Filament Chronograph (G0724)
 * Deterministic master beat clock and split-timing core.
 * Pure simulation module — zero DOM or rendering dependencies.
 */

import { DEFAULT_TIMING_WINDOWS, SYNC_GRADES } from "../core/constants.js";

export const TIMING_ACCURACY = Object.freeze({
  EARLY: "early",
  PERFECT: "perfect",
  LATE: "late",
});

export function bpmToBeatInterval(bpm) {
  if (!Number.isFinite(bpm) || bpm <= 0) {
    throw new RangeError(`Invalid BPM: ${bpm}. Expected a finite positive number.`);
  }
  return 60 / bpm;
}

export function wrapPhase(value) {
  if (!Number.isFinite(value)) return 0;
  const mod = value % 1;
  return mod < 0 ? mod + 1 : mod;
}

/**
 * Signed shortest circular deviation from targetPhase in [-0.5, 0.5] beat cycles.
 * Negative = early (before target), Positive = late (after target).
 */
export function measurePhaseDeviation(phase, targetPhase = 0) {
  let diff = wrapPhase(phase) - wrapPhase(targetPhase);
  if (diff > 0.5) diff -= 1;
  if (diff < -0.5) diff += 1;
  return diff;
}

export function classifyTiming(
  deviationCycles,
  beatInterval,
  windows = DEFAULT_TIMING_WINDOWS
) {
  const exact = windows?.exact ?? DEFAULT_TIMING_WINDOWS.exact;
  const good = windows?.good ?? DEFAULT_TIMING_WINDOWS.good;
  const absCycles = Math.abs(deviationCycles);
  const signedMs = deviationCycles * beatInterval * 1000;
  const absMs = Math.abs(signedMs);

  let accuracy;
  if (absCycles <= exact) {
    accuracy = TIMING_ACCURACY.PERFECT;
  } else {
    accuracy = deviationCycles < 0 ? TIMING_ACCURACY.EARLY : TIMING_ACCURACY.LATE;
  }

  let grade;
  if (absCycles <= exact) {
    grade = SYNC_GRADES.EXACT;
  } else if (absCycles <= good) {
    grade = SYNC_GRADES.GOOD;
  } else {
    grade = SYNC_GRADES.MISS;
  }

  return {
    accuracy,
    grade,
    deviationCycles,
    absDeviationCycles: absCycles,
    signedMs: Math.round(signedMs * 10) / 10,
    deviationMs: Math.round(absMs * 10) / 10,
  };
}

export function createBeatClock(options = {}) {
  let bpm = options.bpm ?? 90;
  let beatInterval = bpmToBeatInterval(bpm);
  let beatsPerMeasure = options.beatsPerMeasure ?? 4;
  let defaultWindows = {
    exact: options.exactWindow ?? DEFAULT_TIMING_WINDOWS.exact,
    good: options.goodWindow ?? DEFAULT_TIMING_WINDOWS.good,
  };

  let elapsed = 0;
  let totalBeats = 0; // continuous fractional beat count
  let beatIndex = 0;  // completed integer beat count
  let phase = 0;      // [0, 1)
  let paused = false;
  let lastBeatTime = 0;
  let splits = [];

  function syncDerived() {
    beatIndex = Math.floor(totalBeats + 1e-9);
    const rawPhase = totalBeats - beatIndex;
    phase = rawPhase < 1e-9 ? 0 : wrapPhase(rawPhase);
  }

  return {
    update(dt) {
      if (paused || !Number.isFinite(dt) || dt <= 0) {
        return {
          crossedBeat: false,
          beatIndex,
          phase,
          pulse: this.getPulseStrength(),
        };
      }

      const prevBeat = beatIndex;
      elapsed += dt;
      totalBeats += dt / beatInterval;
      syncDerived();

      const crossedBeat = beatIndex > prevBeat;
      if (crossedBeat) {
        lastBeatTime = elapsed;
      }

      return {
        crossedBeat,
        beatIndex,
        phase,
        pulse: this.getPulseStrength(),
      };
    },

    pause() {
      paused = true;
    },

    resume() {
      paused = false;
    },

    setPaused(value) {
      paused = Boolean(value);
    },

    setBpm(nextBpm) {
      bpm = nextBpm;
      beatInterval = bpmToBeatInterval(nextBpm);
    },

    reset(nextBpm = bpm) {
      bpm = nextBpm;
      beatInterval = bpmToBeatInterval(nextBpm);
      elapsed = 0;
      totalBeats = 0;
      beatIndex = 0;
      phase = 0;
      lastBeatTime = 0;
      paused = false;
      splits = [];
    },

    getNextBeatTime() {
      const remainingCycles = 1 - phase;
      return elapsed + remainingCycles * beatInterval;
    },

    getPulseStrength(decay = 6) {
      if (elapsed === 0 && beatIndex === 0) return 0;
      const sinceBeat = Math.max(0, elapsed - lastBeatTime);
      return Math.exp(-sinceBeat * decay);
    },

    evaluateStrike(targetPhase = 0, windows = defaultWindows) {
      const deviation = measurePhaseDeviation(phase, targetPhase);
      return classifyTiming(deviation, beatInterval, windows);
    },

    recordSplit(label = `SPLIT ${splits.length + 1}`, targetPhase = 0, windows = defaultWindows) {
      const result = this.evaluateStrike(targetPhase, windows);
      const entry = {
        index: splits.length + 1,
        label,
        time: Math.round(elapsed * 1000) / 1000,
        beat: beatIndex + 1,
        targetPhase: wrapPhase(targetPhase),
        ...result,
      };
      splits.push(entry);
      return entry;
    },

    getSplits() {
      return splits.map((s) => ({ ...s }));
    },

    getSnapshot() {
      return {
        bpm,
        beatInterval,
        beatsPerMeasure,
        elapsed,
        beatIndex,
        measureBeat: (beatIndex % beatsPerMeasure) + 1,
        phase,
        nextBeatTime: this.getNextBeatTime(),
        paused,
        splitCount: splits.length,
        pulse: this.getPulseStrength(),
      };
    },
  };
}
