/**
 * Filament Chronograph (G0724)
 * Stable requestAnimationFrame loop with fixed-timestep accumulation,
 * clamped delta time, FPS telemetry, and DPR canvas scaling utilities.
 */

import {
  FIXED_DT,
  MAX_DELTA,
  MAX_DPR,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from "./constants.js";

export function clampDelta(rawSeconds, maxDelta = MAX_DELTA) {
  if (!Number.isFinite(rawSeconds) || rawSeconds < 0) return 0;
  return Math.min(rawSeconds, maxDelta);
}

export function computeDprMetrics(devicePixelRatio = 1, maxDpr = MAX_DPR) {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const dpr = Math.min(safeDpr, maxDpr);
  return {
    dpr,
    logicalWidth: VIRTUAL_WIDTH,
    logicalHeight: VIRTUAL_HEIGHT,
    backingWidth: Math.round(VIRTUAL_WIDTH * dpr),
    backingHeight: Math.round(VIRTUAL_HEIGHT * dpr),
  };
}

export function createStepAccumulator(fixedDt = FIXED_DT) {
  let accumulator = 0;

  return {
    advance(rawDt, stepFn) {
      const dt = clampDelta(rawDt);
      accumulator += dt;
      let steps = 0;

      while (accumulator >= fixedDt) {
        stepFn(fixedDt);
        accumulator -= fixedDt;
        steps += 1;
      }

      return { dt, steps, alpha: accumulator / fixedDt };
    },
    reset() {
      accumulator = 0;
    },
  };
}

export function createGameLoop({ onUpdate, onRender, onFpsUpdate, fixedDt = FIXED_DT }) {
  const stepper = createStepAccumulator(fixedDt);
  let rafId = null;
  let running = false;
  let lastTimestamp = null;
  let fpsElapsed = 0;
  let fpsFrames = 0;

  function frame(timestamp) {
    if (!running) return;

    if (lastTimestamp === null) {
      lastTimestamp = timestamp;
    }

    const rawDt = (timestamp - lastTimestamp) / 1000;
    lastTimestamp = timestamp;

    const { dt, alpha } = stepper.advance(rawDt, onUpdate);

    fpsElapsed += dt;
    fpsFrames += 1;
    if (fpsElapsed >= 0.5) {
      const fps = Math.round(fpsFrames / fpsElapsed);
      fpsElapsed = 0;
      fpsFrames = 0;
      if (typeof onFpsUpdate === "function") {
        onFpsUpdate(fps);
      }
    }

    onRender(alpha, dt);
    rafId = requestAnimationFrame(frame);
  }

  return {
    start() {
      if (running) return;
      running = true;
      lastTimestamp = null;
      stepper.reset();
      rafId = requestAnimationFrame(frame);
    },
    stop() {
      if (!running) return;
      running = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTimestamp = null;
    },
    isRunning() {
      return running;
    },
  };
}
