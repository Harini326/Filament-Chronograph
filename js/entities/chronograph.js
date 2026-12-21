/**
 * Filament Chronograph (G0724)
 * Reusable tungsten-glow chronograph dial component.
 * Pure geometry helpers + canvas renderer driven solely by beatClock snapshots.
 */

import { DEFAULT_TIMING_WINDOWS, PALETTE } from "../core/constants.js";
import { wrapPhase } from "../engine/beatClock.js";

const TWELVE_OCLOCK = -Math.PI * 0.5;

export function phaseToAngle(phase) {
  return TWELVE_OCLOCK + wrapPhase(phase) * Math.PI * 2;
}

export function computeWindowArc(targetPhase = 0, halfWidthCycles = DEFAULT_TIMING_WINDOWS.exact) {
  const center = phaseToAngle(targetPhase);
  const spread = Math.max(0, Math.min(0.5, halfWidthCycles)) * Math.PI * 2;
  return {
    startAngle: center - spread,
    endAngle: center + spread,
  };
}

export function computeNeedleTip(cx, cy, length, phase) {
  const angle = phaseToAngle(phase);
  return {
    x: cx + Math.cos(angle) * length,
    y: cy + Math.sin(angle) * length,
    angle,
  };
}

export function computeDialTickPositions(cx, cy, outerRadius, count = 24, majorEvery = 6) {
  const ticks = [];
  for (let i = 0; i < count; i += 1) {
    const phase = i / count;
    const angle = phaseToAngle(phase);
    const isMajor = i % majorEvery === 0;
    const innerRadius = isMajor ? outerRadius - 18 : outerRadius - 9;
    ticks.push({
      index: i,
      phase,
      isMajor,
      x1: cx + Math.cos(angle) * innerRadius,
      y1: cy + Math.sin(angle) * innerRadius,
      x2: cx + Math.cos(angle) * outerRadius,
      y2: cy + Math.sin(angle) * outerRadius,
    });
  }
  return ticks;
}

export function renderChronograph(ctx, clockSnapshot, config = {}) {
  const cx = config.cx ?? 640;
  const cy = config.cy ?? 338;
  const radius = config.radius ?? 172;
  const targetPhase = config.targetPhase ?? 0;
  const exactWindow = config.exactWindow ?? DEFAULT_TIMING_WINDOWS.exact;
  const goodWindow = config.goodWindow ?? DEFAULT_TIMING_WINDOWS.good;
  const compact = Boolean(config.compact);
  const label = config.label ?? "MASTER CHRONOGRAPH";
  const phase = clockSnapshot?.phase ?? 0;
  const pulse = clockSnapshot?.pulse ?? 0;
  const bpm = clockSnapshot?.bpm ?? 84;
  const measureBeat = clockSnapshot?.measureBeat ?? 1;
  const beatsPerMeasure = clockSnapshot?.beatsPerMeasure ?? 4;

  const faceRadius = radius * 0.88;
  const tickOuter = radius * 0.82;
  const arcRadius = radius * 0.91;

  ctx.save();

  // Outer ambient tungsten bloom on beat pulse
  if (pulse > 0.02) {
    const bloom = ctx.createRadialGradient(cx, cy, radius * 0.82, cx, cy, radius * (1.16 + pulse * 0.1));
    bloom.addColorStop(0, `rgba(255, 179, 71, ${(0.22 * pulse).toFixed(3)})`);
    bloom.addColorStop(1, "rgba(255, 179, 71, 0)");
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer metallic brass bezel
  const bezelGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  bezelGrad.addColorStop(0, "#755829");
  bezelGrad.addColorStop(0.28, "#cfa55b");
  bezelGrad.addColorStop(0.55, "#5c441f");
  bezelGrad.addColorStop(0.84, "#a88342");
  bezelGrad.addColorStop(1, "#2f2310");
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = bezelGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.72)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Dark instrument dial face
  const faceGrad = ctx.createRadialGradient(cx, cy - radius * 0.14, radius * 0.08, cx, cy, faceRadius);
  faceGrad.addColorStop(0, "#17212e");
  faceGrad.addColorStop(0.62, "#0c121a");
  faceGrad.addColorStop(1, "#06090e");
  ctx.beginPath();
  ctx.arc(cx, cy, faceRadius, 0, Math.PI * 2);
  ctx.fillStyle = faceGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(207, 165, 91, 0.42)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Recessed inner tungsten filament halo ring
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.56, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(255, 179, 71, ${(0.18 + pulse * 0.24).toFixed(3)})`;
  ctx.lineWidth = compact ? 1.5 : 2.5;
  ctx.stroke();

  // Dashed cyan harmonic reference ring
  ctx.beginPath();
  ctx.arc(cx, cy, tickOuter - 20, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(56, 232, 255, 0.2)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 7]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Tolerance arcs on bezel track: GOOD (cyan) & EXACT (amber tungsten core)
  const goodArc = computeWindowArc(targetPhase, goodWindow);
  ctx.beginPath();
  ctx.arc(cx, cy, arcRadius, goodArc.startAngle, goodArc.endAngle);
  ctx.strokeStyle = "rgba(56, 232, 255, 0.45)";
  ctx.lineWidth = compact ? 3 : 5;
  ctx.lineCap = "round";
  ctx.stroke();

  const exactArc = computeWindowArc(targetPhase, exactWindow);
  ctx.beginPath();
  ctx.arc(cx, cy, arcRadius, exactArc.startAngle, exactArc.endAngle);
  ctx.strokeStyle = PALETTE.amberGlow;
  ctx.lineWidth = compact ? 4 : 6;
  ctx.lineCap = "round";
  ctx.shadowColor = PALETTE.amberGlow;
  ctx.shadowBlur = compact ? 8 : 14;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Dial tick divisions
  const tickCount = compact ? 12 : 48;
  const majorEvery = compact ? 3 : 6;
  const ticks = computeDialTickPositions(cx, cy, tickOuter, tickCount, majorEvery);
  for (const tick of ticks) {
    const isCardinal = tick.index % (tickCount / 4) === 0;
    ctx.beginPath();
    ctx.moveTo(tick.x1, tick.y1);
    ctx.lineTo(tick.x2, tick.y2);
    ctx.strokeStyle = isCardinal
      ? PALETTE.amberCore
      : tick.isMajor
        ? "rgba(207, 165, 91, 0.72)"
        : "rgba(156, 176, 196, 0.28)";
    ctx.lineWidth = isCardinal ? 2.4 : tick.isMajor ? 1.6 : 1;
    ctx.stroke();
  }

  // Cardinal dial labels & instrument nameplate (non-compact only)
  if (!compact) {
    ctx.save();
    ctx.font = '600 11px "Cascadia Mono", "Consolas", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const labelRadius = tickOuter - 34;
    const cardinals = [
      { text: "00", phase: 0, color: PALETTE.amberCore },
      { text: "25", phase: 0.25, color: PALETTE.textSecondary },
      { text: "50", phase: 0.5, color: PALETTE.textSecondary },
      { text: "75", phase: 0.75, color: PALETTE.textSecondary },
    ];
    for (const c of cardinals) {
      const p = computeNeedleTip(cx, cy, labelRadius, c.phase);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, p.x, p.y);
    }

    // Dial center markings
    ctx.font = '600 10px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = "rgba(56, 232, 255, 0.78)";
    ctx.fillText(label, cx, cy - 38);

    ctx.font = '700 22px "Bahnschrift", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = PALETTE.amberCore;
    ctx.fillText(`${Math.round(bpm)} BPM`, cx, cy + 40);

    ctx.font = '500 11px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.textSecondary;
    ctx.fillText(`BEAT ${measureBeat} / ${beatsPerMeasure}`, cx, cy + 62);
    ctx.restore();
  }

  // Sweep needle driven strictly by master beat phase
  const tip = computeNeedleTip(cx, cy, tickOuter - 4, phase);
  const tail = computeNeedleTip(cx, cy, -radius * 0.2, phase);

  // Subtle trailing glow arc behind needle tip
  ctx.beginPath();
  ctx.arc(cx, cy, tickOuter - 12, tip.angle - 0.34, tip.angle);
  ctx.strokeStyle = "rgba(56, 232, 255, 0.24)";
  ctx.lineWidth = compact ? 2 : 3;
  ctx.stroke();

  // Main needle shaft
  ctx.beginPath();
  ctx.moveTo(tail.x, tail.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.strokeStyle = PALETTE.cyanCore;
  ctx.lineWidth = compact ? 2 : 2.6;
  ctx.lineCap = "round";
  ctx.shadowColor = PALETTE.cyanGlow;
  ctx.shadowBlur = compact ? 8 : 14;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Tungsten tip ember
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, compact ? 2.6 : 4, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.amberCore;
  ctx.fill();

  // Ornate brass + tungsten central pivot cap
  const capRadius = compact ? 7 : 12;
  const capGrad = ctx.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, capRadius);
  capGrad.addColorStop(0, PALETTE.amberCore);
  capGrad.addColorStop(0.55, PALETTE.brassBright);
  capGrad.addColorStop(1, PALETTE.brassDark);
  ctx.beginPath();
  ctx.arc(cx, cy, capRadius, 0, Math.PI * 2);
  ctx.fillStyle = capGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.7)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Subtle curved glass lens reflection
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, faceRadius - 4, Math.PI * 1.12, Math.PI * 1.82);
  ctx.strokeStyle = "rgba(220, 244, 255, 0.14)";
  ctx.lineWidth = compact ? 4 : 8;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}
