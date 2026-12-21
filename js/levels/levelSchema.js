/**
 * Filament Chronograph (G0724)
 * Declarative level schema, validation helpers, and master dial/playfield bounds.
 */

import { DEFAULT_TIMING_WINDOWS, THERMAL_LIMITS } from "../core/constants.js";

export const PLAYFIELD_BOUNDS = Object.freeze({
  x: 146,
  y: 122,
  width: 988,
  height: 414,
});

export const MASTER_EXCLUSION = Object.freeze({
  x: 640,
  y: 347,
  radius: 176,
});

export function validateLevel(level) {
  const errors = [];
  if (!level || typeof level !== "object") {
    return { valid: false, errors: ["Level definition must be an object."] };
  }

  if (!Number.isInteger(level.id) || level.id < 1) {
    errors.push("level.id must be a positive integer.");
  }
  if (typeof level.name !== "string" || level.name.trim().length === 0) {
    errors.push("level.name must be a non-empty string.");
  }
  if (typeof level.description !== "string" || level.description.trim().length === 0) {
    errors.push("level.description must be a non-empty string.");
  }
  if (!Number.isFinite(level.bpm) || level.bpm <= 0) {
    errors.push("level.bpm must be a positive finite number.");
  }
  if (!Number.isInteger(level.moveBudget) || level.moveBudget < 1) {
    errors.push("level.moveBudget must be an integer >= 1.");
  }

  const timing = level.timingWindows ?? DEFAULT_TIMING_WINDOWS;
  if (!(timing.exact > 0 && timing.good > timing.exact && timing.good < 0.5)) {
    errors.push("timingWindows must satisfy 0 < exact < good < 0.5.");
  }

  if (!Array.isArray(level.nodes) || level.nodes.length === 0) {
    errors.push("level.nodes must be a non-empty array.");
  } else {
    const ids = new Set();
    for (const node of level.nodes) {
      if (!node.id || typeof node.id !== "string") {
        errors.push("Each node must have a string id.");
        continue;
      }
      if (ids.has(node.id)) {
        errors.push(`Duplicate node id: ${node.id}`);
      }
      ids.add(node.id);
      if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
        errors.push(`Node ${node.id} must have numeric x, y.`);
      }
      if (!Number.isFinite(node.radius) || node.radius < 12 || node.radius > 120) {
        errors.push(`Node ${node.id} has invalid radius.`);
      }
    }

    const validIds = new Set([...ids, "MASTER"]);
    for (const conn of level.connections ?? []) {
      if (!validIds.has(conn.from) || !validIds.has(conn.to)) {
        errors.push(`Invalid connection ${conn.from}->${conn.to}`);
      }
    }

    // Solvability check: move budget must at least allow syncing all nodes with PERFECT refunds
    // (1 move minimum is technically solvable with refunds, recommend >= 2 for safety)
    if (level.moveBudget < 1) {
      errors.push("Level is unsolvable: moveBudget < 1.");
    }
  }

  if (level.thermal) {
    const warning = level.thermal.warning ?? THERMAL_LIMITS.warning;
    const critical = level.thermal.critical ?? THERMAL_LIMITS.critical;
    const meltdown = level.thermal.meltdown ?? THERMAL_LIMITS.meltdown;
    if (!(warning < critical && critical < meltdown)) {
      errors.push("thermal thresholds must satisfy warning < critical < meltdown.");
    }
  }

  return { valid: errors.length === 0, errors };
}

export function normalizeLevel(level) {
  const result = validateLevel(level);
  if (!result.valid) {
    throw new Error(`Invalid level configuration: ${result.errors.join("; ")}`);
  }

  return {
    id: level.id,
    code: level.code ?? `LVL-${String(level.id).padStart(2, "0")}`,
    name: level.name,
    subtitle: level.subtitle ?? "",
    description: level.description,
    difficulty: level.difficulty ?? "Standard",
    bpm: level.bpm,
    beatsPerMeasure: level.beatsPerMeasure ?? 4,
    moveBudget: level.moveBudget,
    timingWindows: {
      exact: level.timingWindows?.exact ?? DEFAULT_TIMING_WINDOWS.exact,
      good: level.timingWindows?.good ?? DEFAULT_TIMING_WINDOWS.good,
    },
    thermal: {
      heatRate: level.thermal?.heatRate ?? 1.4,
      selectedHeatBonus: level.thermal?.selectedHeatBonus ?? 1.1,
      coolRate: level.thermal?.coolRate ?? 8.5,
      idleCoolRate: level.thermal?.idleCoolRate ?? 0.6,
      missHeatSpike: level.thermal?.missHeatSpike ?? 20,
      exactCoolBonus: level.thermal?.exactCoolBonus ?? 24,
      goodCoolBonus: level.thermal?.goodCoolBonus ?? 10,
      warning: level.thermal?.warning ?? THERMAL_LIMITS.warning,
      critical: level.thermal?.critical ?? THERMAL_LIMITS.critical,
      meltdown: level.thermal?.meltdown ?? THERMAL_LIMITS.meltdown,
    },
    repositioning: {
      enabled: level.repositioning?.enabled ?? true,
      maxMoves: level.repositioning?.maxMoves ?? null, // null = unlimited
      moveCost: level.repositioning?.moveCost ?? 0,
    },
    zones: Array.isArray(level.zones) ? level.zones.map((z) => ({ ...z })) : [],
    nodes: level.nodes.map((n) => ({ ...n })),
    connections: (level.connections ?? []).map((c) => ({ ...c })),
    guides: Array.isArray(level.guides) ? level.guides.map((g) => ({ ...g })) : [],
    medalThresholds: {
      silver: level.medalThresholds?.silver ?? 500,
      gold: level.medalThresholds?.gold ?? 850,
    },
  };
}
