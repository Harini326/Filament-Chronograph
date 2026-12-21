/**
 * Filament Chronograph (G0724)
 * Level 1 — Guided Starter ("Calm Calibration").
 * Introduces relay selection, phase alignment, master beat sync, and gentle cooling.
 */

export const LEVEL_1 = Object.freeze({
  id: 1,
  code: "LAB-01",
  name: "Calm Calibration",
  subtitle: "Guided Starter",
  description:
    "Synchronize three staggered chronograph relays with the master beat. Match the amber arc for a PERFECT move refund.",
  difficulty: "Beginner",
  bpm: 72,
  beatsPerMeasure: 4,
  moveBudget: 7,
  timingWindows: Object.freeze({
    exact: 0.08,
    good: 0.17,
  }),
  thermal: Object.freeze({
    heatRate: 0.9,
    selectedHeatBonus: 0.85,
    coolRate: 9.0,
    idleCoolRate: 0.65,
    missHeatSpike: 16,
    exactCoolBonus: 24,
    goodCoolBonus: 12,
    warning: 65,
    critical: 85,
    meltdown: 100,
  }),
  repositioning: Object.freeze({
    enabled: true,
    maxMoves: null,
    moveCost: 0,
  }),
  zones: Object.freeze([
    Object.freeze({
      id: "COOL-PAD-1",
      type: "cooling",
      label: "CRYO VENT",
      x: 992,
      y: 232,
      radius: 62,
      rateDelta: -7.5,
    }),
  ]),
  nodes: Object.freeze([
    Object.freeze({
      id: "RELAY-A",
      label: "A1",
      x: 286,
      y: 266,
      radius: 38,
      targetPhase: 0.0,
      phaseOffset: 0.0,
      draggable: false,
    }),
    Object.freeze({
      id: "RELAY-B",
      label: "B2",
      x: 286,
      y: 448,
      radius: 38,
      targetPhase: 0.25,
      phaseOffset: 0.15,
      draggable: false,
    }),
    Object.freeze({
      id: "RELAY-C",
      label: "C3",
      x: 992,
      y: 416,
      radius: 38,
      targetPhase: 0.5,
      phaseOffset: 0.25,
      draggable: true,
    }),
  ]),
  connections: Object.freeze([
    Object.freeze({ from: "RELAY-A", to: "RELAY-B" }),
    Object.freeze({ from: "RELAY-A", to: "MASTER" }),
    Object.freeze({ from: "RELAY-B", to: "MASTER" }),
    Object.freeze({ from: "MASTER", to: "RELAY-C" }),
  ]),
  guides: Object.freeze([
    "STEP 1/3: Press SPACE (or click the selected relay) when the sweep needle hits the glowing AMBER arc.",
    "STEP 2/3: Use ←/→ (or mouse wheel) to align phase offset; PERFECT locks refund +1 move.",
    "STEP 3/3: Drag movable RELAY-C into the cyan CRYO VENT to cool its glass anode and finish.",
  ]),
  medalThresholds: Object.freeze({
    silver: 525,
    gold: 800,
  }),
});
