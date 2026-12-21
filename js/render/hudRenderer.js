/**
 * Filament Chronograph (G0724)
 * Sports telemetry HUD, animated in-canvas sync/thermal feedback,
 * and crisp WIN / LOSE / PAUSED overlays.
 */

import { GAME_STATES, PALETTE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from "../core/constants.js";
import { THERMAL_LEVELS } from "../engine/thermalSystem.js";

const MAX_CALLOUTS = 6;
const MAX_RINGS = 8;

export function formatFeedbackBanner(syncResult) {
  if (!syncResult || !syncResult.ok) return null;
  const sign = syncResult.signedMs >= 0 ? "+" : "";
  const suffix = syncResult.refunded
    ? "+1 MOVE REFUND"
    : syncResult.locked
      ? "LOCKED"
      : "-1 MOVE";
  const color =
    syncResult.label === "PERFECT"
      ? PALETTE.syncOk
      : syncResult.label === "GOOD"
        ? PALETTE.amberGlow
        : PALETTE.heatDanger;

  return {
    text: `${syncResult.nodeId}: ${syncResult.label} (${sign}${syncResult.signedMs}ms)  •  ${suffix}`,
    shortText: syncResult.refunded
      ? `${syncResult.label}! +1 MOVE`
      : syncResult.locked
        ? `${syncResult.label} LOCK`
        : `${syncResult.label} ${sign}${syncResult.signedMs}ms`,
    color,
  };
}

export function formatThermalBadge(thermalSnap) {
  const heat = Math.round(thermalSnap?.maxCurrentHeat ?? 0);
  const level = thermalSnap?.overallLevel ?? THERMAL_LEVELS.NORMAL;

  if (level === THERMAL_LEVELS.MELTDOWN) {
    return { label: "MELTDOWN", value: `${heat}°`, color: PALETTE.heatDanger, ratio: 1, alert: true };
  }
  if (level === THERMAL_LEVELS.CRITICAL) {
    return { label: "CRIT HEAT", value: `${heat}°`, color: PALETTE.heatDanger, ratio: Math.min(1, heat / 100), alert: true };
  }
  if (level === THERMAL_LEVELS.WARNING) {
    return { label: "HEAT WARN", value: `${heat}°`, color: PALETTE.heatWarm, ratio: Math.min(1, heat / 100), alert: true };
  }
  return { label: "ANODE TEMP", value: `${heat}°`, color: PALETTE.syncOk, ratio: Math.min(1, heat / 100), alert: false };
}

export function createFeedbackEffects() {
  const callouts = [];
  const rings = [];

  return {
    spawnCallout(x, y, text, color = PALETTE.amberGlow, duration = 1.25) {
      if (callouts.length >= MAX_CALLOUTS) callouts.shift();
      callouts.push({
        x,
        y,
        text,
        color,
        age: 0,
        duration: Math.max(0.2, duration),
      });
    },

    spawnRing(x, y, color = PALETTE.syncOk, startRadius = 32, endRadius = 86, duration = 0.55) {
      if (rings.length >= MAX_RINGS) rings.shift();
      rings.push({
        x,
        y,
        color,
        startRadius,
        endRadius,
        age: 0,
        duration: Math.max(0.15, duration),
      });
    },

    update(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return;

      for (let i = callouts.length - 1; i >= 0; i -= 1) {
        const c = callouts[i];
        c.age += dt;
        c.y -= 28 * dt;
        if (c.age >= c.duration) callouts.splice(i, 1);
      }

      for (let i = rings.length - 1; i >= 0; i -= 1) {
        const r = rings[i];
        r.age += dt;
        if (r.age >= r.duration) rings.splice(i, 1);
      }
    },

    render(ctx) {
      ctx.save();
      for (const r of rings) {
        const p = Math.min(1, r.age / r.duration);
        const eased = 1 - Math.pow(1 - p, 2);
        const radius = r.startRadius + (r.endRadius - r.startRadius) * eased;
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = Math.max(0, 1 - p) * 0.78;
        ctx.lineWidth = 3 * (1 - p * 0.5);
        ctx.stroke();
      }

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '700 13px "Cascadia Mono", "Consolas", monospace';
      for (const c of callouts) {
        const p = Math.min(1, c.age / c.duration);
        ctx.globalAlpha = p < 0.7 ? 1 : Math.max(0, (1 - p) / 0.3);
        ctx.fillStyle = "rgba(6, 10, 15, 0.72)";
        ctx.fillText(c.text, c.x + 1, c.y + 1);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
      }
      ctx.restore();
    },

    clear() {
      callouts.length = 0;
      rings.length = 0;
    },

    getCounts: () => ({ callouts: callouts.length, rings: rings.length }),
  };
}

export function renderSportsHud(ctx, { syncSnap, thermalSnap, stateMode, clockElapsed, notice, selectedNode, bpm, time }) {
  const thermal = formatThermalBadge(thermalSnap);
  const pulse = 0.5 + 0.5 * Math.sin((time ?? 0) * 8);

  const items = [
    {
      label: "MOVES",
      value: `${syncSnap.movesLeft}/${syncSnap.moveBudget}`,
      color: syncSnap.movesLeft <= 1 ? PALETTE.heatDanger : PALETTE.amberCore,
    },
    {
      label: "SYNCED",
      value: `${syncSnap.syncedCount}/${syncSnap.totalNodes}`,
      color: syncSnap.syncedCount === syncSnap.totalNodes ? PALETTE.syncOk : PALETTE.cyanGlow,
    },
    {
      label: "SCORE",
      value: String(syncSnap.score),
      color: PALETTE.textPrimary,
    },
    {
      label: "STREAK",
      value: `×${syncSnap.streak}`,
      color: syncSnap.streak > 0 ? PALETTE.amberGlow : PALETTE.textSecondary,
    },
    {
      label: syncSnap.maxRepositions !== null ? "DRAGS" : "REFUNDS",
      value:
        syncSnap.maxRepositions !== null
          ? `${syncSnap.repositionsLeft}/${syncSnap.maxRepositions}`
          : `+${syncSnap.refundsEarned}`,
      color:
        syncSnap.maxRepositions !== null && syncSnap.repositionsLeft === 0
          ? PALETTE.heatWarm
          : PALETTE.syncOk,
    },
  ];

  ctx.save();
  const boxY = 34;
  const pillW = 104;
  const thermW = 148;
  const gap = 8;
  const totalW = items.length * pillW + thermW + items.length * gap;
  let x = (VIRTUAL_WIDTH - totalW) * 0.5;

  ctx.textBaseline = "middle";
  for (const item of items) {
    ctx.fillStyle = "rgba(8, 13, 20, 0.86)";
    ctx.strokeStyle = "rgba(207, 165, 91, 0.34)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, boxY, pillW, 44, 6);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = '600 9px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(item.label, x + pillW * 0.5, boxY + 13);

    ctx.font = '700 16px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = item.color;
    ctx.fillText(item.value, x + pillW * 0.5, boxY + 30);
    x += pillW + gap;
  }

  // Dedicated thermal gauge pill
  ctx.fillStyle = "rgba(8, 13, 20, 0.86)";
  ctx.strokeStyle = thermal.alert
    ? `rgba(255, 59, 71, ${(0.55 + pulse * 0.4).toFixed(2)})`
    : "rgba(207, 165, 91, 0.34)";
  ctx.lineWidth = thermal.alert ? 1.6 : 1;
  ctx.beginPath();
  ctx.roundRect(x, boxY, thermW, 44, 6);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.font = '600 9px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = thermal.alert ? thermal.color : PALETTE.textMuted;
  ctx.fillText(thermal.label, x + 10, boxY + 13);

  ctx.textAlign = "right";
  ctx.font = '700 12px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = thermal.color;
  ctx.fillText(thermal.value, x + thermW - 10, boxY + 13);

  // Heat bar track
  const barX = x + 10;
  const barY = boxY + 27;
  const barW = thermW - 20;
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, 8, 4);
  ctx.fill();
  if (thermal.ratio > 0) {
    ctx.fillStyle = thermal.color;
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(6, barW * thermal.ratio), 8, 4);
    ctx.fill();
  }

  // Bottom timing / thermal feedback banner (single clear channel)
  ctx.textAlign = "center";
  const banner = formatFeedbackBanner(syncSnap.lastResult);
  const age = syncSnap.lastResult ? Math.max(0, clockElapsed - syncSnap.lastResult.timestamp) : 99;

  if (notice && clockElapsed < notice.expiresAt) {
    ctx.font = '700 15px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = notice.color;
    ctx.fillText(notice.text, VIRTUAL_WIDTH * 0.5, 582);
  } else if (banner && age < 2.8) {
    ctx.font = '700 15px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = banner.color;
    ctx.fillText(banner.text, VIRTUAL_WIDTH * 0.5, 582);
  } else if (thermal.alert && stateMode === GAME_STATES.PLAYING) {
    ctx.font = '700 14px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = thermal.color;
    ctx.fillText(
      `⚠ ${thermal.label}: ${thermal.value} — SYNC BEFORE MELTDOWN`,
      VIRTUAL_WIDTH * 0.5,
      582
    );
  } else {
    ctx.font = '500 13px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.amberGlow;
    ctx.fillText(
      `SELECTED: ${selectedNode ? selectedNode.id : "NONE"}  •  OFFSET: ${selectedNode ? `${Math.round(selectedNode.phaseOffset * 100)}%` : "-"}  •  ${bpm} BPM`,
      VIRTUAL_WIDTH * 0.5,
      582
    );
  }

  // Clear WIN / LOSE / PAUSED modal card inside canvas
  if (stateMode === GAME_STATES.WIN || stateMode === GAME_STATES.LOSE || stateMode === GAME_STATES.PAUSED) {
    const isWin = stateMode === GAME_STATES.WIN;
    const isLose = stateMode === GAME_STATES.LOSE;
    const accent = isWin ? PALETTE.syncOk : isLose ? PALETTE.heatDanger : PALETTE.amberGlow;
    const title = isWin
      ? "SYNCHRONIZATION COMPLETE"
      : isLose
        ? syncSnap.loseReason === "THERMAL_MELTDOWN" || thermalSnap.meltdown
          ? "THERMAL MELTDOWN"
          : "MOVE BUDGET EXHAUSTED"
        : "CHRONOGRAPH PAUSED";
    const sub = isWin
      ? `SCORE ${syncSnap.score}  •  PERFECT ${syncSnap.exactCount}  •  REFUNDS +${syncSnap.refundsEarned}  •  PEAK ${Math.round(thermalSnap.peakHeat)}°`
      : isLose
        ? `SYNCED ${syncSnap.syncedCount}/${syncSnap.totalNodes}  •  SCORE ${syncSnap.score}  •  PEAK ${Math.round(thermalSnap.peakHeat)}°`
        : "PRESS P OR ESC TO RESUME";
    const cta = isWin || isLose ? "PRESS R TO RESTART" : "PRESS R TO RESTART ROUND";

    const cardW = 540;
    const cardH = 124;
    const cardX = (VIRTUAL_WIDTH - cardW) * 0.5;
    const cardY = VIRTUAL_HEIGHT * 0.5 - cardH * 0.5 - 6;

    ctx.fillStyle = "rgba(6, 10, 15, 0.91)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = '700 22px "Bahnschrift", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = accent;
    ctx.fillText(title, VIRTUAL_WIDTH * 0.5, cardY + 38);

    ctx.font = '600 12px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.fillText(sub, VIRTUAL_WIDTH * 0.5, cardY + 68);

    ctx.font = '600 11px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.amberGlow;
    ctx.fillText(cta, VIRTUAL_WIDTH * 0.5, cardY + 98);
  }

  ctx.restore();
}

export function renderGuideBanner(ctx, level, syncedCount, totalNodes, showGuides = true) {
  if (!showGuides || !level?.guides?.length) return;
  const stepIndex = Math.min(level.guides.length - 1, syncedCount);
  const text =
    syncedCount >= totalNodes
      ? `${level.code} COMPLETE — ALL RELAYS LOCKED`
      : level.guides[stepIndex];

  ctx.save();
  const w = 780;
  const h = 28;
  const x = (VIRTUAL_WIDTH - w) * 0.5;
  const y = 86;

  ctx.fillStyle = "rgba(10, 18, 28, 0.8)";
  ctx.strokeStyle = "rgba(56, 232, 255, 0.34)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '600 11px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.cyanCore;
  ctx.fillText(text, VIRTUAL_WIDTH * 0.5, y + h * 0.5);
  ctx.restore();
}
