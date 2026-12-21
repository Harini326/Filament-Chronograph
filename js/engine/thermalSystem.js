/**
 * Filament Chronograph (G0724)
 * Pure thermal hazard simulation for glass anode overheating and cooling.
 * Zero DOM or rendering dependencies.
 */

import { SYNC_GRADES, THERMAL_LIMITS } from "../core/constants.js";

export const THERMAL_LEVELS = Object.freeze({
  NORMAL: "normal",
  WARNING: "warning",
  CRITICAL: "critical",
  MELTDOWN: "meltdown",
});

export function clampHeat(value, min = THERMAL_LIMITS.min, max = THERMAL_LIMITS.meltdown) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function classifyHeatLevel(heat, thresholds = THERMAL_LIMITS) {
  if (heat >= thresholds.meltdown) return THERMAL_LEVELS.MELTDOWN;
  if (heat >= thresholds.critical) return THERMAL_LEVELS.CRITICAL;
  if (heat >= thresholds.warning) return THERMAL_LEVELS.WARNING;
  return THERMAL_LEVELS.NORMAL;
}

export function computeNodeZoneEffect(node, zones = []) {
  if (!node || !Array.isArray(zones) || zones.length === 0) {
    return { rateDelta: 0, zoneId: null, zoneType: "neutral", zoneLabel: null };
  }
  let rateDelta = 0;
  let zoneId = null;
  let zoneType = "neutral";
  let zoneLabel = null;

  for (const z of zones) {
    const dx = node.x - z.x;
    const dy = node.y - z.y;
    const r = Number(z.radius ?? 56);
    if (dx * dx + dy * dy <= r * r) {
      rateDelta += Number(z.rateDelta ?? 0);
      zoneId = z.id ?? null;
      zoneType = z.type ?? "neutral";
      zoneLabel = z.label ?? null;
    }
  }
  return { rateDelta, zoneId, zoneType, zoneLabel };
}

export function createThermalSystem(options = {}) {
  const thresholds = {
    min: options.min ?? THERMAL_LIMITS.min,
    warning: options.warning ?? THERMAL_LIMITS.warning,
    critical: options.critical ?? THERMAL_LIMITS.critical,
    meltdown: options.meltdown ?? THERMAL_LIMITS.meltdown,
  };

  let heatRate = Number(options.heatRate ?? 1.8);          // °/s for active unsynced node
  let selectedHeatBonus = Number(options.selectedHeatBonus ?? 1.4); // extra °/s for selected unsynced node
  let coolRate = Number(options.coolRate ?? 7.5);          // °/s passive cooling for synced/vented nodes
  let idleCoolRate = Number(options.idleCoolRate ?? 0.6);  // °/s gentle dissipation when not overheating
  let missHeatSpike = Number(options.missHeatSpike ?? 24);
  let exactCoolBonus = Number(options.exactCoolBonus ?? 22);
  let goodCoolBonus = Number(options.goodCoolBonus ?? 10);

  let paused = false;
  let meltdown = false;
  let meltedNodeId = null;
  let peakHeat = 0;

  return {
    thresholds,

    setPaused(value) {
      paused = Boolean(value);
    },

    isPaused() {
      return paused;
    },

    configure(next = {}) {
      if (Number.isFinite(next.heatRate)) heatRate = next.heatRate;
      if (Number.isFinite(next.selectedHeatBonus)) selectedHeatBonus = next.selectedHeatBonus;
      if (Number.isFinite(next.coolRate)) coolRate = next.coolRate;
      if (Number.isFinite(next.missHeatSpike)) missHeatSpike = next.missHeatSpike;
      if (Number.isFinite(next.exactCoolBonus)) exactCoolBonus = next.exactCoolBonus;
      if (Number.isFinite(next.goodCoolBonus)) goodCoolBonus = next.goodCoolBonus;
    },

    canSyncNode(node) {
      if (!node) return { allowed: false, reason: "NO_NODE" };
      const heat = Number(node.heat ?? 0);
      if (meltdown || heat >= thresholds.meltdown) {
        return { allowed: false, reason: "THERMAL_MELTDOWN", heat };
      }
      if (heat >= thresholds.critical) {
        return { allowed: false, reason: "CRITICAL_HEAT", heat };
      }
      return { allowed: true, reason: null, heat };
    },

    applySyncOutcome(node, syncResult) {
      if (!node || !syncResult?.ok) return 0;
      const before = Number(node.heat ?? 0);
      let delta = 0;

      if (syncResult.grade === SYNC_GRADES.EXACT) {
        delta = -exactCoolBonus;
      } else if (syncResult.grade === SYNC_GRADES.GOOD) {
        delta = -goodCoolBonus;
      } else {
        delta = missHeatSpike;
      }

      node.heat = clampHeat(before + delta, thresholds.min, thresholds.meltdown);
      peakHeat = Math.max(peakHeat, node.heat);

      if (node.heat >= thresholds.meltdown && !meltdown) {
        meltdown = true;
        meltedNodeId = node.id;
      }
      return node.heat - before;
    },

    update(nodes, dt, context = {}) {
      if (paused || context.paused || !Number.isFinite(dt) || dt <= 0) {
        return this.getSnapshot(nodes);
      }

      const selectedId = context.selectedId ?? null;
      const active = context.active !== false;
      const heatMultiplier = Number.isFinite(context.heatMultiplier) ? context.heatMultiplier : 1;

      for (const node of nodes ?? []) {
        let rate = 0;
        if (!active || node.synced) {
          rate = -coolRate;
        } else if (node.id === selectedId) {
          // Selected unsynced anode draws active filament current
          rate = (heatRate + selectedHeatBonus) * heatMultiplier;
        } else if (node.heat >= thresholds.critical) {
          // Critical anodes continue drifting slowly toward meltdown until cooled/vented
          rate = heatRate * 0.45 * heatMultiplier;
        } else {
          // Background unsynced nodes warm gently minus minor ambient dissipation
          rate = Math.max(0, heatRate - idleCoolRate) * heatMultiplier;
        }

        // Optional strategic zone effect (cooling vents / heat emitters)
        const zoneFx = computeNodeZoneEffect(node, context.zones);
        node.zoneStatus = zoneFx.zoneType;
        if (active && !node.synced && zoneFx.rateDelta !== 0) {
          rate += zoneFx.rateDelta;
        }

        // Optional proximity heat bonus passed by callers for Level 2 hazards
        if (active && !node.synced && Number.isFinite(node.extraHeatRate)) {
          rate += node.extraHeatRate;
        }

        node.heat = clampHeat((node.heat ?? 0) + rate * dt, thresholds.min, thresholds.meltdown);
        peakHeat = Math.max(peakHeat, node.heat);

        if (active && node.heat >= thresholds.meltdown && !meltdown) {
          meltdown = true;
          meltedNodeId = node.id;
        }
      }

      return this.getSnapshot(nodes);
    },

    ventNode(node, amount = 28) {
      if (!node || !Number.isFinite(amount) || amount <= 0) return 0;
      const before = Number(node.heat ?? 0);
      node.heat = clampHeat(before - amount, thresholds.min, thresholds.meltdown);
      return node.heat - before;
    },

    reset(nodes = []) {
      paused = false;
      meltdown = false;
      meltedNodeId = null;
      peakHeat = 0;
      for (const node of nodes) {
        node.heat = 0;
      }
    },

    getSnapshot(nodes = []) {
      let maxCurrentHeat = 0;
      const warningIds = [];
      const criticalIds = [];

      for (const node of nodes) {
        const h = Number(node.heat ?? 0);
        if (h > maxCurrentHeat) maxCurrentHeat = h;
        const level = classifyHeatLevel(h, thresholds);
        if (level === THERMAL_LEVELS.CRITICAL || level === THERMAL_LEVELS.MELTDOWN) {
          criticalIds.push(node.id);
        } else if (level === THERMAL_LEVELS.WARNING) {
          warningIds.push(node.id);
        }
      }

      return {
        paused,
        meltdown,
        meltedNodeId,
        maxCurrentHeat: Math.round(maxCurrentHeat * 10) / 10,
        peakHeat: Math.round(peakHeat * 10) / 10,
        overallLevel: meltdown ? THERMAL_LEVELS.MELTDOWN : classifyHeatLevel(maxCurrentHeat, thresholds),
        warningIds,
        criticalIds,
        thresholds: { ...thresholds },
      };
    },
  };
}
