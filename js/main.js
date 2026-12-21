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
import { computeDprMetrics, createGameLoop } from "./core/loop.js";
import { createGameState } from "./core/state.js";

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

function drawBrassRivet(ctx, x, y) {
  const grad = ctx.createRadialGradient(x - 1.5, y - 1.5, 1, x, y, 6);
  grad.addColorStop(0, PALETTE.amberCore);
  grad.addColorStop(0.55, PALETTE.brassBright);
  grad.addColorStop(1, PALETTE.brassDark);
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.65)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function renderEngineFrame(ctx, state) {
  const w = VIRTUAL_WIDTH;
  const h = VIRTUAL_HEIGHT;
  const cx = w * 0.5;
  const cy = h * 0.48;
  const t = state.runtime.elapsedTotal;

  // Base dark vacuum tube lab gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0b1119");
  bg.addColorStop(0.5, PALETTE.bgLabDeep);
  bg.addColorStop(1, PALETTE.bgVoid);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle calibration grid
  ctx.save();
  ctx.strokeStyle = "rgba(130, 158, 186, 0.08)";
  ctx.lineWidth = 1;
  for (let x = 64; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 64; y < h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();

  // Ambient tungsten & cyan lab wash
  const amberWash = ctx.createRadialGradient(cx, cy, 10, cx, cy, 340);
  amberWash.addColorStop(0, "rgba(255, 179, 71, 0.19)");
  amberWash.addColorStop(0.5, "rgba(255, 122, 24, 0.06)");
  amberWash.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = amberWash;
  ctx.fillRect(0, 0, w, h);

  const cyanWash = ctx.createRadialGradient(cx + 300, cy - 120, 10, cx + 300, cy - 120, 280);
  cyanWash.addColorStop(0, "rgba(56, 232, 255, 0.1)");
  cyanWash.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = cyanWash;
  ctx.fillRect(0, 0, w, h);

  // Outer brass bezel frame & rivets
  ctx.save();
  ctx.strokeStyle = "rgba(207, 165, 91, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, w - 44, h - 44);
  drawBrassRivet(ctx, 36, 36);
  drawBrassRivet(ctx, w - 36, 36);
  drawBrassRivet(ctx, 36, h - 36);
  drawBrassRivet(ctx, w - 36, h - 36);
  ctx.restore();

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

  // Live engine sweep needle confirming stable rAF loop
  const sweepAngle = -Math.PI * 0.5 + ((t * 0.5) % 1) * Math.PI * 2;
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
    `PHASE 02 ENGINE ONLINE  •  STATE: ${state.mode}  •  ${VIRTUAL_WIDTH}×${VIRTUAL_HEIGHT}  •  v${APP_META.version}`,
    cx,
    cy + 224
  );

  ctx.font = '400 12px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(
    "Fixed-timestep loop active • FSM verified • F3 toggles telemetry • Ready for Phase 03",
    cx,
    h - 46
  );
  ctx.restore();

  // Optional lightweight debug telemetry overlay (F3)
  if (state.debugOverlay) {
    ctx.save();
    ctx.fillStyle = "rgba(7, 10, 15, 0.78)";
    ctx.strokeStyle = "rgba(56, 232, 255, 0.4)";
    ctx.lineWidth = 1;
    ctx.fillRect(42, 42, 240, 82);
    ctx.strokeRect(42, 42, 240, 82);
    ctx.font = '500 12px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.cyanGlow;
    ctx.fillText(`STATE : ${state.mode}`, 56, 62);
    ctx.fillText(`FPS   : ${state.runtime.fps}`, 56, 80);
    ctx.fillText(`DPR   : ${state.runtime.dpr.toFixed(2)}`, 56, 98);
    ctx.fillText(`TIME  : ${state.runtime.elapsedTotal.toFixed(1)}s`, 56, 116);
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
  let metrics = configureCanvas(canvas, ctx, state);

  const loop = createGameLoop({
    onUpdate(dt) {
      if (state.mode !== GAME_STATES.PAUSED) {
        state.runtime.elapsedTotal += dt;
        state.runtime.frameCount += 1;
      }
      if (state.mode === GAME_STATES.PLAYING) {
        state.session.elapsed += dt;
      }
    },
    onRender() {
      renderEngineFrame(ctx, state);
    },
    onFpsUpdate(fps) {
      state.runtime.fps = fps;
    },
  });

  const handleResize = () => {
    metrics = configureCanvas(canvas, ctx, state);
    renderEngineFrame(ctx, state);
  };

  const handleKeyDown = (event) => {
    if (event.repeat) return;
    if (event.key === "F3") {
      event.preventDefault();
      state.toggleDebug();
    } else if (event.key === "Escape" || event.key === "p" || event.key === "P") {
      if (state.mode === GAME_STATES.PLAYING) {
        state.transition(GAME_STATES.PAUSED);
      } else if (state.mode === GAME_STATES.PAUSED) {
        state.transition(GAME_STATES.PLAYING);
      }
    }
  };

  window.addEventListener("resize", handleResize, { passive: true });
  window.addEventListener("keydown", handleKeyDown);

  renderEngineFrame(ctx, state);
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
    getSnapshot: () => state.getSnapshot(),
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
