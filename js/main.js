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

  // Concentric tungsten calibration dial silhouette + live sweep indicator
  ctx.save();
  ctx.translate(cx, cy);

  ctx.beginPath();
  ctx.arc(0, 0, 170, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(207, 165, 91, 0.25)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 146, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(56, 232, 255, 0.24)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 8]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Exact-sync tungsten arc preview
  ctx.beginPath();
  ctx.arc(0, 0, 158, -Math.PI * 0.5 - 0.22, -Math.PI * 0.5 + 0.22);
  ctx.strokeStyle = PALETTE.amberGlow;
  ctx.lineWidth = 6;
  ctx.shadowColor = PALETTE.amberGlow;
  ctx.shadowBlur = 16;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Live engine sweep needle locked to the Master Beat Clock phase
  const sweepAngle = -Math.PI * 0.5 + clock.phase * Math.PI * 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(sweepAngle) * 150, Math.sin(sweepAngle) * 150);
  ctx.strokeStyle = "rgba(56, 232, 255, 0.72)";
  ctx.lineWidth = 2;
  ctx.shadowColor = PALETTE.cyanGlow;
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Calibration tick marks
  for (let i = 0; i < 24; i += 1) {
    const angle = (i / 24) * Math.PI * 2;
    const inner = i % 6 === 0 ? 124 : 134;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    ctx.lineTo(Math.cos(angle) * 142, Math.sin(angle) * 142);
    ctx.strokeStyle = i % 6 === 0 ? PALETTE.amberCore : "rgba(156, 176, 196, 0.35)";
    ctx.lineWidth = i % 6 === 0 ? 2 : 1;
    ctx.stroke();
  }

  // Center filament core glow
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.amberCore;
  ctx.shadowColor = PALETTE.amberGlow;
  ctx.shadowBlur = 18;
  ctx.fill();
  ctx.restore();

  // Title typography
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = '600 13px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.cyanGlow;
  ctx.fillText(`${APP_META.id}  •  ${APP_META.subtitle.toUpperCase()}`, cx, cy - 34);

  ctx.font = '700 44px "Bahnschrift", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.shadowColor = "rgba(255, 179, 71, 0.35)";
  ctx.shadowBlur = 22;
  ctx.fillText(APP_META.title.toUpperCase(), cx, cy + 8);
  ctx.shadowBlur = 0;

  ctx.font = '500 14px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.amberGlow;
  ctx.fillText(
    `PHASE 05 CLOCK ONLINE  •  ${clock.bpm} BPM  •  BEAT ${clock.measureBeat}/${clock.beatsPerMeasure}  •  v${APP_META.version}`,
    cx,
    cy + 218
  );

  ctx.font = '400 12px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(
    "Master beat clock active • Split-timing core verified • Ready for Phase 06",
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
