/**
 * Filament Chronograph (G0724)
 * Phase 1 bootstrap: mounts the HTML5 Canvas, configures DPR-aware scaling,
 * and paints an initial calibration screen confirming lab rendering readiness.
 */

import {
  APP_META,
  GAME_STATES,
  PALETTE,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from "./core/constants.js";

function configureCanvas(canvas, ctx) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(VIRTUAL_WIDTH * dpr);
  canvas.height = Math.round(VIRTUAL_HEIGHT * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return dpr;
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

function renderCalibrationFrame(ctx) {
  const w = VIRTUAL_WIDTH;
  const h = VIRTUAL_HEIGHT;
  const cx = w * 0.5;
  const cy = h * 0.48;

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

  // Concentric tungsten calibration dial silhouette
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
    `PHASE 01 SCAFFOLD ONLINE  •  ${VIRTUAL_WIDTH}×${VIRTUAL_HEIGHT}  •  v${APP_META.version}`,
    cx,
    cy + 224
  );

  ctx.font = '400 12px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText("Canvas mounted • Design tokens loaded • Ready for Phase 02 Core Loop", cx, h - 46);
  ctx.restore();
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

  const draw = () => {
    const dpr = configureCanvas(canvas, ctx);
    renderCalibrationFrame(ctx);
    window.__FILAMENT_BOOT__ = Object.freeze({
      id: APP_META.id,
      version: APP_META.version,
      phase: APP_META.phase,
      state: GAME_STATES.MENU,
      logicalSize: { width: VIRTUAL_WIDTH, height: VIRTUAL_HEIGHT },
      backingSize: { width: canvas.width, height: canvas.height },
      dpr,
    });
  };

  draw();
  window.addEventListener("resize", draw, { passive: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
