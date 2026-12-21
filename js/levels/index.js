/**
 * Filament Chronograph (G0724)
 * Centralized level catalog.
 */

import { LEVEL_1 } from "./level1.js";
import { LEVEL_2 } from "./level2.js";

export const LEVELS = Object.freeze([LEVEL_1, LEVEL_2]);

export function getLevelById(id) {
  return LEVELS.find((lvl) => lvl.id === Number(id)) ?? LEVEL_1;
}

export function getNextLevel(currentId) {
  const idx = LEVELS.findIndex((lvl) => lvl.id === Number(currentId));
  if (idx < 0 || idx >= LEVELS.length - 1) return null;
  return LEVELS[idx + 1];
}
