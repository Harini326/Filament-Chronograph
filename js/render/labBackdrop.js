/**
 * Filament Chronograph (G0724)
 * Offscreen-cached vacuum tube laboratory backdrop with animated amber/cyan
 * atmospheric lighting, rack filament pulses, floating dust motes, and CRT sheen.
 */

import { PALETTE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from "../core/constants.js";

const DUST_COUNT = 28;
const RACK_SLOTS = Object.freeze([
  { x: 58, y: 118, side: "L", hue: "amber", phase: 0.2 },
  { x: 58, y: 244, side: "L", hue: "amber", phase: 1.7 },
  { x: 58, y: 370, side: "L", hue: "cyan", phase: 3.1 },
  { x: 58, y: 496, side: "L", hue: "amber", phase: 4.5 },
  { x: VIRTUAL_WIDTH - 92, y: 118, side: "R", hue: "cyan", phase: 0.9 },
  { x: VIRTUAL_WIDTH - 92, y: 244, side: "R", hue: "amber", phase: 2.3 },
  { x: VIRTUAL_WIDTH - 92, y: 370, side: "R", hue: "amber", phase: 3.9 },
  { x: VIRTUAL_WIDTH - 92, y: 496, side: "R", hue: "cyan", phase: 5.2 },
]);

function pseudoRandom(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function createDustMotes(count = DUST_COUNT, width = VIRTUAL_WIDTH, height = VIRTUAL_HEIGHT) {
  const motes = [];
  for (let i = 0; i < count; i += 1) {
    const r1 = pseudoRandom(i + 1);
    const r2 = pseudoRandom(i + 41);
    const r3 = pseudoRandom(i + 97);
    const r4 = pseudoRandom(i + 151);
    motes.push({
      x: 110 + r1 * (width - 220),
      y: 60 + r2 * (height - 140),
      vx: (r3 - 0.5) * 14,
      vy: -6 - r4 * 12,
      radius: 0.9 + r3 * 1.8,
      alpha: 0.14 + r4 * 0.28,
      hue: i % 3 === 0 ? "cyan" : "amber",
      driftPhase: r1 * Math.PI * 2,
    });
  }
  return motes;
}

export function updateDustMotes(motes, dt, time = 0, width = VIRTUAL_WIDTH, height = VIRTUAL_HEIGHT) {
  for (let i = 0; i < motes.length; i += 1) {
    const m = motes[i];
    m.x += (m.vx + Math.sin(time * 0.7 + m.driftPhase) * 5) * dt;
    m.y += m.vy * dt;

    if (m.y < 36) {
      m.y = height - 68;
      m.x = 120 + pseudoRandom(i + Math.floor(time * 10) + 7) * (width - 240);
    }
    if (m.x < 96) m.x = width - 96;
    if (m.x > width - 96) m.x = 96;
  }
}

function drawRivet(ctx, x, y, radius = 4.5) {
  const grad = ctx.createRadialGradient(x - 1.2, y - 1.2, 0.6, x, y, radius);
  grad.addColorStop(0, PALETTE.amberCore);
  grad.addColorStop(0.55, PALETTE.brassBright);
  grad.addColorStop(1, PALETTE.brassDark);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.65)";
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

function drawBrassRail(ctx, x, y, w, h) {
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, "#755829");
  grad.addColorStop(0.28, "#cfa55b");
  grad.addColorStop(0.62, "#6c5024");
  grad.addColorStop(1, "#2f2310");
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
}

function drawRackTubeShell(ctx, x, y) {
  const w = 34;
  const h = 84;

  // Recessed bay cavity
  ctx.fillStyle = "rgba(4, 7, 11, 0.85)";
  ctx.fillRect(x - 7, y - 8, w + 14, h + 16);
  ctx.strokeStyle = "rgba(207, 165, 91, 0.28)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 7, y - 8, w + 14, h + 16);

  // Brass top & bottom collars
  ctx.fillStyle = "#5c4521";
  ctx.fillRect(x + 2, y, w - 4, 8);
  ctx.fillRect(x + 2, y + h - 10, w - 4, 10);
  ctx.strokeStyle = "rgba(255, 224, 150, 0.35)";
  ctx.strokeRect(x + 2, y, w - 4, 8);
  ctx.strokeRect(x + 2, y + h - 10, w - 4, 10);

  // Glass envelope silhouette
  const glass = ctx.createLinearGradient(x, y, x + w, y);
  glass.addColorStop(0, "rgba(180, 220, 240, 0.14)");
  glass.addColorStop(0.32, "rgba(255, 255, 255, 0.08)");
  glass.addColorStop(0.75, "rgba(18, 28, 40, 0.28)");
  glass.addColorStop(1, "rgba(140, 200, 225, 0.12)");
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 6, w - 6, h - 14, 11);
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = "rgba(160, 196, 220, 0.28)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Glass specular highlight
  ctx.beginPath();
  ctx.moveTo(x + 9, y + 14);
  ctx.lineTo(x + 9, y + h - 20);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function buildStaticCanvas() {
  const w = VIRTUAL_WIDTH;
  const h = VIRTUAL_HEIGHT;
  const surface = document.createElement("canvas");
  surface.width = w;
  surface.height = h;
  const ctx = surface.getContext("2d");
  if (!ctx) return null;

  // Deep laboratory wall gradient
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#090e15");
  bg.addColorStop(0.45, "#0d141e");
  bg.addColorStop(0.84, "#0a0f16");
  bg.addColorStop(1, "#05070b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural wall panels
  ctx.strokeStyle = "rgba(130, 158, 186, 0.07)";
  ctx.lineWidth = 1;
  for (let x = 128; x < w - 100; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 60);
    ctx.lineTo(x, h - 68);
    ctx.stroke();
  }
  for (let y = 120; y < h - 68; y += 120) {
    ctx.beginPath();
    ctx.moveTo(116, y);
    ctx.lineTo(w - 116, y);
    ctx.stroke();
  }

  // Fine blueprint calibration grid inside main work bay
  ctx.strokeStyle = "rgba(56, 232, 255, 0.032)";
  for (let x = 128; x < w - 116; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 76);
    ctx.lineTo(x, h - 76);
    ctx.stroke();
  }
  for (let y = 92; y < h - 76; y += 32) {
    ctx.beginPath();
    ctx.moveTo(120, y);
    ctx.lineTo(w - 120, y);
    ctx.stroke();
  }

  // Side rack pillars (left & right vacuum tube bays)
  const leftBay = ctx.createLinearGradient(0, 0, 118, 0);
  leftBay.addColorStop(0, "#0a0e13");
  leftBay.addColorStop(0.82, "#121a24");
  leftBay.addColorStop(1, "#0a0f15");
  ctx.fillStyle = leftBay;
  ctx.fillRect(0, 0, 118, h);

  const rightBay = ctx.createLinearGradient(w - 118, 0, w, 0);
  rightBay.addColorStop(0, "#0a0f15");
  rightBay.addColorStop(0.18, "#121a24");
  rightBay.addColorStop(1, "#0a0e13");
  ctx.fillStyle = rightBay;
  ctx.fillRect(w - 118, 0, 118, h);

  // Horizontal power busbars behind rack area
  ctx.strokeStyle = "rgba(142, 108, 50, 0.25)";
  ctx.lineWidth = 3;
  [162, 288, 414, 540].forEach((by) => {
    ctx.beginPath();
    ctx.moveTo(96, by);
    ctx.lineTo(148, by);
    ctx.moveTo(w - 148, by);
    ctx.lineTo(w - 96, by);
    ctx.stroke();
  });

  // Top & bottom brass console headers
  drawBrassRail(ctx, 0, 0, w, 12);
  drawBrassRail(ctx, 0, h - 54, w, 54);
  ctx.fillStyle = "#0e141d";
  ctx.fillRect(18, h - 46, w - 36, 38);
  ctx.strokeStyle = "rgba(207, 165, 91, 0.35)";
  ctx.lineWidth = 1;
  ctx.strokeRect(18, h - 46, w - 36, 38);

  // Engraved metallic console border around inner stage
  ctx.strokeStyle = "rgba(207, 165, 91, 0.36)";
  ctx.lineWidth = 2;
  ctx.strokeRect(118, 22, w - 236, h - 86);
  ctx.strokeStyle = "rgba(130, 158, 186, 0.14)";
  ctx.lineWidth = 1;
  ctx.strokeRect(126, 30, w - 252, h - 102);

  // Left & right glass vacuum tube shells
  for (const slot of RACK_SLOTS) {
    drawRackTubeShell(ctx, slot.x, slot.y);
  }

  // Vertical brass trims separating rack bays from arena
  drawBrassRail(ctx, 114, 12, 6, h - 66);
  drawBrassRail(ctx, w - 120, 12, 6, h - 66);

  // Brass corner & console rivets
  const rivets = [
    [28, 32],
    [w - 28, 32],
    [28, h - 66],
    [w - 28, h - 66],
    [136, 40],
    [w - 136, 40],
    [136, h - 74],
    [w - 136, h - 74],
    [36, h - 27],
    [w - 36, h - 27],
  ];
  for (const [rx, ry] of rivets) {
    drawRivet(ctx, rx, ry, 4.5);
  }

  // Subtle engraved bay labels
  ctx.save();
  ctx.font = '600 10px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = "rgba(207, 165, 91, 0.5)";
  ctx.textAlign = "center";
  ctx.fillText("BANK A", 75, 94);
  ctx.fillText("BANK B", w - 75, 94);
  ctx.fillText("VACUUM RACK 01", 75, h - 84);
  ctx.fillText("VACUUM RACK 02", w - 75, h - 84);
  ctx.restore();

  // Cached subtle CRT scanlines
  ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
  for (let y = 0; y < h; y += 4) {
    ctx.fillRect(0, y, w, 1);
  }

  // Atmospheric outer vignette
  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.46, 260, w * 0.5, h * 0.5, w * 0.64);
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(3, 5, 8, 0.58)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  return surface;
}

export function createLabBackdrop() {
  const staticCanvas = buildStaticCanvas();
  const motes = createDustMotes();

  return {
    update(dt, time = 0) {
      updateDustMotes(motes, dt, time);
    },
    render(ctx, time = 0, options = {}) {
      const w = VIRTUAL_WIDTH;
      const h = VIRTUAL_HEIGHT;
      const pulse = options.pulse ?? 0;
      const heat = options.heat ?? 0;

      // 1. Cached static laboratory structure
      if (staticCanvas) {
        ctx.drawImage(staticCanvas, 0, 0, w, h);
      } else {
        ctx.fillStyle = PALETTE.bgLabDeep;
        ctx.fillRect(0, 0, w, h);
      }

      // 2. Animated amber & cyan volumetric washes
      const amberBoost = 0.16 + Math.sin(time * 1.1) * 0.03 + pulse * 0.08;
      const amberWash = ctx.createRadialGradient(w * 0.5, h * 0.48, 24, w * 0.5, h * 0.48, 430);
      amberWash.addColorStop(0, `rgba(255, 179, 71, ${amberBoost.toFixed(3)})`);
      amberWash.addColorStop(0.55, "rgba(255, 122, 24, 0.045)");
      amberWash.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = amberWash;
      ctx.fillRect(0, 0, w, h);

      const cyanBoost = 0.095 + Math.cos(time * 0.85 + 1.2) * 0.025;
      const cyanWash = ctx.createRadialGradient(w * 0.72, h * 0.28, 12, w * 0.72, h * 0.28, 340);
      cyanWash.addColorStop(0, `rgba(56, 232, 255, ${cyanBoost.toFixed(3)})`);
      cyanWash.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cyanWash;
      ctx.fillRect(0, 0, w, h);

      if (heat > 0.01) {
        const heatAlpha = Math.min(0.24, heat * 0.22);
        const heatWash = ctx.createRadialGradient(w * 0.5, h * 0.5, 180, w * 0.5, h * 0.5, w * 0.6);
        heatWash.addColorStop(0, "rgba(255, 59, 71, 0)");
        heatWash.addColorStop(1, `rgba(255, 59, 71, ${heatAlpha.toFixed(3)})`);
        ctx.fillStyle = heatWash;
        ctx.fillRect(0, 0, w, h);
      }

      // 3. Animated glowing tungsten filaments inside side rack tubes
      ctx.save();
      for (const slot of RACK_SLOTS) {
        const flicker = 0.72 + Math.sin(time * 2.4 + slot.phase) * 0.16 + Math.sin(time * 9.3 + slot.phase) * 0.06;
        const isCyan = slot.hue === "cyan";
        const glowColor = isCyan ? "56, 232, 255" : "255, 179, 71";
        const coreColor = isCyan ? PALETTE.cyanCore : PALETTE.amberCore;
        const fx = slot.x + 17;
        const fy = slot.y + 42;

        const tubeGlow = ctx.createRadialGradient(fx, fy, 2, fx, fy, 42);
        tubeGlow.addColorStop(0, `rgba(${glowColor}, ${(0.42 * flicker).toFixed(3)})`);
        tubeGlow.addColorStop(0.5, `rgba(${glowColor}, ${(0.12 * flicker).toFixed(3)})`);
        tubeGlow.addColorStop(1, `rgba(${glowColor}, 0)`);
        ctx.fillStyle = tubeGlow;
        ctx.fillRect(fx - 44, fy - 48, 88, 96);

        // Glowing twin tungsten filament coil
        ctx.strokeStyle = coreColor;
        ctx.globalAlpha = Math.min(1, 0.58 * flicker + 0.18);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(fx - 4, slot.y + 66);
        ctx.lineTo(fx - 4, slot.y + 24);
        ctx.lineTo(fx, slot.y + 18);
        ctx.lineTo(fx + 4, slot.y + 24);
        ctx.lineTo(fx + 4, slot.y + 66);
        ctx.stroke();
      }
      ctx.restore();

      // 4. Subtle floating laboratory dust motes
      ctx.save();
      for (let i = 0; i < motes.length; i += 1) {
        const m = motes[i];
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
        ctx.fillStyle =
          m.hue === "cyan"
            ? `rgba(140, 240, 255, ${m.alpha.toFixed(3)})`
            : `rgba(255, 214, 148, ${m.alpha.toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();
    },
    getDustCount: () => motes.length,
    isCached: () => staticCanvas !== null,
  };
}
