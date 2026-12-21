/**
 * Filament Chronograph (G0724)
 * Phase 2 bootstrap: connects the centralized state machine, fixed-timestep
 * rAF loop, and DPR-aware 1280×720 responsive canvas scaling.
 */

import {
  APP_META,
  GAME_STATES,
  PALETTE,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from "./core/constants.js";
import { isPointInCircle } from "./core/geometry.js";
import { createInputManager } from "./core/input.js";
import { computeDprMetrics, createGameLoop } from "./core/loop.js";
import { createGameState } from "./core/state.js";
import { createBeatClock } from "./engine/beatClock.js";
import { renderChronograph } from "./entities/chronograph.js";
import { createLabBackdrop } from "./render/labBackdrop.js";

function configureCanvas(canvas, ctx, state) {
  const metrics = computeDprMetrics(window.devicePixelRatio || 1);
  if (canvas.width !== metrics.backingWidth || canvas.height !== metrics.backingHeight) {
    canvas.width = metrics.backingWidth;
    canvas.height = metrics.backingHeight;
  }
  ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
  state.runtime.dpr = metrics.dpr;
  return metrics;
}

function renderEngineFrame(ctx, state, backdrop, input, beatClock) {
  const w = VIRTUAL_WIDTH;
  const h = VIRTUAL_HEIGHT;
  const cx = w * 0.5;
  const cy = h * 0.46;
  const t = state.runtime.elapsedTotal;
  const clock = beatClock.getSnapshot();
  const pointerOnDial = input.pointer.inside && isPointInCircle(input.pointer.x, input.pointer.y, cx, cy, 170);

  // Phase 3 offscreen-cached vacuum tube laboratory backdrop + beat-synced atmosphere
  backdrop.render(ctx, t, {
    pulse: clock.pulse,
    heat: state.session.peakHeat / 100,
  });

  // Phase 6 reusable tungsten-glow chronograph dial (driven by beatClock)
  renderChronograph(ctx, clock, {
    cx,
    cy: cy + 16,
    radius: 176,
    label: "MASTER CHRONOGRAPH",
  });

  // Title typography positioned cleanly above/below the dial
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = '600 12px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.cyanGlow;
  ctx.fillText(`${APP_META.id}  •  ${APP_META.subtitle.toUpperCase()}`, cx, 66);

  ctx.font = '700 34px "Bahnschrift", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.shadowColor = "rgba(255, 179, 71, 0.3)";
  ctx.shadowBlur = 18;
  ctx.fillText(APP_META.title.toUpperCase(), cx, 104);
  ctx.shadowBlur = 0;

  ctx.font = '500 14px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.amberGlow;
  ctx.fillText(
    `PHASE 06 CHRONOGRAPH ONLINE  •  ${clock.bpm} BPM  •  BEAT ${clock.measureBeat}/${clock.beatsPerMeasure}  •  v${APP_META.version}`,
    cx,
    576
  );

  ctx.font = '400 12px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(
    "Tungsten-glow dial synced to master beat • Ready for Phase 07 Relay Nodes",
    cx,
    h - 27
  );
  ctx.restore();

  // Subtle interactive dial reticle confirming virtual coordinate mapping
  if (input.pointer.inside) {
    ctx.save();
    const px = input.pointer.x;
    const py = input.pointer.y;
    const color = pointerOnDial ? PALETTE.amberGlow : "rgba(56, 232, 255, 0.55)";
    ctx.beginPath();
    ctx.arc(px, py, input.pointer.down ? 11 : 8, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // Optional lightweight debug telemetry overlay (F3)
  if (state.debugOverlay) {
    ctx.save();
    ctx.fillStyle = "rgba(7, 10, 15, 0.78)";
    ctx.strokeStyle = "rgba(56, 232, 255, 0.4)";
    ctx.lineWidth = 1;
    ctx.fillRect(136, 42, 252, 136);
    ctx.strokeRect(136, 42, 252, 136);
    ctx.font = '500 12px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.cyanGlow;
    ctx.fillText(`STATE : ${state.mode}`, 150, 62);
    ctx.fillText(`FPS   : ${state.runtime.fps}`, 150, 80);
    ctx.fillText(`DPR   : ${state.runtime.dpr.toFixed(2)}`, 150, 98);
    ctx.fillText(`TIME  : ${state.runtime.elapsedTotal.toFixed(1)}s`, 150, 116);
    ctx.fillText(
      `PTR   : ${Math.round(input.pointer.x)},${Math.round(input.pointer.y)}${pointerOnDial ? " [DIAL]" : ""}`,
      150,
      134
    );
    ctx.fillText(
      `BEAT  : ${clock.beatIndex + 1} (${Math.round(clock.phase * 100)}%) ${clock.bpm}BPM`,
      150,
      152
    );
    ctx.fillText(`NEXT  : ${clock.nextBeatTime.toFixed(2)}s`, 150, 170);
    ctx.restore();
  }
}

function bootstrap() {
  const canvas = document.getElementById("game-canvas");
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("Filament Chronograph failed to mount: #game-canvas element not found.");
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Filament Chronograph failed to initialize 2D canvas context.");
  }

  const state = createGameState(GAME_STATES.MENU);
  const backdrop = createLabBackdrop();
  const beatClock = createBeatClock({ bpm: 84, beatsPerMeasure: 4 });
  let metrics = configureCanvas(canvas, ctx, state);

  state.subscribe(({ to }) => {
    beatClock.setPaused(to === GAME_STATES.PAUSED);
  });

  const input = createInputManager(canvas, {
    onAction(action) {
      if (action === "debug") {
        state.toggleDebug();
      } else if (action === "pause") {
        if (state.mode === GAME_STATES.PLAYING) {
          state.transition(GAME_STATES.PAUSED);
        } else if (state.mode === GAME_STATES.PAUSED) {
          state.transition(GAME_STATES.PLAYING);
        }
      }
    },
  });

  const loop = createGameLoop({
    onUpdate(dt) {
      if (state.mode !== GAME_STATES.PAUSED) {
        state.runtime.elapsedTotal += dt;
        state.runtime.frameCount += 1;
        beatClock.update(dt);
        backdrop.update(dt, state.runtime.elapsedTotal);
      }
      if (state.mode === GAME_STATES.PLAYING) {
        state.session.elapsed += dt;
      }
    },
    onRender() {
      renderEngineFrame(ctx, state, backdrop, input, beatClock);
    },
    onFpsUpdate(fps) {
      state.runtime.fps = fps;
    },
  });

  const handleResize = () => {
    metrics = configureCanvas(canvas, ctx, state);
    renderEngineFrame(ctx, state, backdrop, input, beatClock);
  };

  window.addEventListener("resize", handleResize, { passive: true });
  window.addEventListener("beforeunload", () => input.destroy(), { once: true });

  renderEngineFrame(ctx, state, backdrop, input, beatClock);
  loop.start();

  window.__FILAMENT_BOOT__ = Object.freeze({
    id: APP_META.id,
    version: APP_META.version,
    phase: APP_META.phase,
    state: state.mode,
    logicalSize: { width: metrics.logicalWidth, height: metrics.logicalHeight },
    backingSize: { width: metrics.backingWidth, height: metrics.backingHeight },
    dpr: metrics.dpr,
  });

  window.__FILAMENT_APP__ = Object.freeze({
    state,
    loop,
    input,
    beatClock,
    getSnapshot: () => ({
      ...state.getSnapshot(),
      clock: beatClock.getSnapshot(),
    }),
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
