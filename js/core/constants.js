/**
 * Filament Chronograph (G0724)
 * Core constants shared across simulation, rendering, input, and UI layers.
 */

export const APP_META = Object.freeze({
  id: "G0724",
  title: "Filament Chronograph",
  subtitle: "Vacuum Tube Synchronization Lab",
  version: "0.1.0",
  phase: 1,
});

export const VIRTUAL_WIDTH = 1280;
export const VIRTUAL_HEIGHT = 720;

export const GAME_STATES = Object.freeze({
  MENU: "MENU",
  LEVEL_SELECT: "LEVEL_SELECT",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  WIN: "WIN",
  LOSE: "LOSE",
});

export const SYNC_GRADES = Object.freeze({
  EXACT: "EXACT",
  GOOD: "GOOD",
  MISS: "MISS",
});

export const PALETTE = Object.freeze({
  bgVoid: "#070a0f",
  bgLabDeep: "#0b1017",
  bgLabPanel: "#121a24",
  bgLabElevated: "#1a2432",
  brassDark: "#4c3b20",
  brassMid: "#8e6c32",
  brassBright: "#cfa55b",
  steelLine: "rgba(130, 158, 186, 0.22)",
  amberCore: "#fff0c2",
  amberGlow: "#ffb347",
  amberDeep: "#ff7a18",
  cyanCore: "#d4fbff",
  cyanGlow: "#38e8ff",
  cyanDeep: "#0099bd",
  heatWarm: "#ff8c3a",
  heatDanger: "#ff3b47",
  syncOk: "#5cffb0",
  textPrimary: "#eef4fa",
  textSecondary: "#9cb0c4",
  textMuted: "#667b90",
});

export const DEFAULT_TIMING_WINDOWS = Object.freeze({
  exact: 0.065, // ±6.5% of beat cycle
  good: 0.145,  // ±14.5% of beat cycle
});

export const THERMAL_LIMITS = Object.freeze({
  min: 0,
  warning: 65,
  critical: 85,
  meltdown: 100,
});
