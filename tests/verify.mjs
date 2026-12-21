/**
 * Filament Chronograph (G0724)
 * Automated unit test suite for core simulation modules.
 * Run with: node tests/verify.mjs
 */

import assert from "node:assert/strict";
import { createAudioEngine } from "../js/audio/audioEngine.js";
import {
  APP_META,
  DEFAULT_TIMING_WINDOWS,
  FIXED_DT,
  GAME_STATES,
  MAX_DELTA,
  MAX_DPR,
  STATE_TRANSITIONS,
  SYNC_GRADES,
  THERMAL_LIMITS,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from "../js/core/constants.js";
import {
  clampDelta,
  computeDprMetrics,
  createStepAccumulator,
} from "../js/core/loop.js";
import {
  circlesOverlap,
  clampToBounds,
  isPointInCircle,
  isPointInRect,
  pickTopCircle,
  pointToSegmentDistance,
  rectsOverlap,
  screenToVirtual,
  separateCircles,
} from "../js/core/geometry.js";
import { createInputManager, mapKeyToAction } from "../js/core/input.js";
import { canTransition, createGameState } from "../js/core/state.js";
import { computeMedal, createProgressStore } from "../js/core/progress.js";
import {
  TIMING_ACCURACY,
  bpmToBeatInterval,
  classifyTiming,
  createBeatClock,
  measurePhaseDeviation,
} from "../js/engine/beatClock.js";
import {
  ROUND_STATUS,
  SYNC_LABELS,
  createSyncEngine,
  evaluateNodeTiming,
} from "../js/engine/syncEngine.js";
import {
  THERMAL_LEVELS,
  classifyHeatLevel,
  computeNodeZoneEffect,
  createThermalSystem,
} from "../js/engine/thermalSystem.js";
import { LEVELS, getLevelById, getNextLevel } from "../js/levels/index.js";
import { LEVEL_1 } from "../js/levels/level1.js";
import { LEVEL_2 } from "../js/levels/level2.js";
import { normalizeLevel, validateLevel } from "../js/levels/levelSchema.js";
import {
  createFeedbackEffects,
  formatFeedbackBanner,
  formatThermalBadge,
} from "../js/render/hudRenderer.js";
import {
  computeDialTickPositions,
  computeNeedleTip,
  computeWindowArc,
  phaseToAngle,
} from "../js/entities/chronograph.js";
import { createParticleSystem } from "../js/entities/particleSystem.js";
import {
  NODE_STATES,
  buildConnections,
  computeConduitPulse,
  createRelayNode,
  createRelaySystem,
} from "../js/entities/relayNodes.js";
import { createDustMotes, updateDustMotes } from "../js/render/labBackdrop.js";

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS  ${name}`);
}

// 1. Core constants
test("core constants define expected virtual space, grades, and limits", () => {
  assert.equal(APP_META.id, "G0724");
  assert.equal(VIRTUAL_WIDTH, 1280);
  assert.equal(VIRTUAL_HEIGHT, 720);
  assert.deepEqual(Object.keys(GAME_STATES), [
    "MENU",
    "LEVEL_SELECT",
    "PLAYING",
    "PAUSED",
    "WIN",
    "LOSE",
  ]);
  assert.deepEqual(Object.keys(SYNC_GRADES), ["EXACT", "GOOD", "MISS"]);
  assert.ok(DEFAULT_TIMING_WINDOWS.exact > 0);
  assert.ok(DEFAULT_TIMING_WINDOWS.good > DEFAULT_TIMING_WINDOWS.exact);
  assert.ok(THERMAL_LIMITS.warning < THERMAL_LIMITS.critical);
  assert.ok(THERMAL_LIMITS.critical < THERMAL_LIMITS.meltdown);
  for (const state of Object.values(GAME_STATES)) {
    assert.ok(Array.isArray(STATE_TRANSITIONS[state]), `Missing transitions for ${state}`);
  }
});

// 2. State machine transitions
test("state machine initializes and transitions across all valid game states", () => {
  const store = createGameState();
  assert.equal(store.mode, GAME_STATES.MENU);

  const events = [];
  const unsubscribe = store.subscribe((ev) => events.push(`${ev.from}->${ev.to}`));

  assert.equal(store.transition(GAME_STATES.LEVEL_SELECT), true);
  assert.equal(store.transition(GAME_STATES.PLAYING, { levelId: 1, resetSession: true }), true);
  assert.equal(store.session.levelId, 1);

  assert.equal(store.transition(GAME_STATES.PAUSED), true);
  assert.equal(store.transition(GAME_STATES.PLAYING), true);
  assert.equal(store.transition(GAME_STATES.WIN), true);
  assert.equal(store.transition(GAME_STATES.PLAYING, { levelId: 2, resetSession: true }), true);
  assert.equal(store.session.levelId, 2);

  assert.equal(store.transition(GAME_STATES.LOSE, { loseReason: "OUT_OF_MOVES" }), true);
  assert.equal(store.session.loseReason, "OUT_OF_MOVES");
  assert.equal(store.transition(GAME_STATES.MENU), true);

  assert.deepEqual(events, [
    "MENU->LEVEL_SELECT",
    "LEVEL_SELECT->PLAYING",
    "PLAYING->PAUSED",
    "PAUSED->PLAYING",
    "PLAYING->WIN",
    "WIN->PLAYING",
    "PLAYING->LOSE",
    "LOSE->MENU",
  ]);

  unsubscribe();
  assert.equal(store.transition(GAME_STATES.PLAYING), true);
  assert.equal(events.length, 8, "Unsubscribed listener should not receive events");
});

test("state machine rejects invalid transitions and invalid initial state", () => {
  assert.throws(() => createGameState("UNKNOWN_STATE"));

  const store = createGameState(GAME_STATES.MENU);
  assert.equal(canTransition(GAME_STATES.MENU, GAME_STATES.PAUSED), false);
  assert.equal(canTransition(GAME_STATES.MENU, GAME_STATES.WIN), false);
  assert.equal(store.transition(GAME_STATES.LOSE), false);
  assert.equal(store.mode, GAME_STATES.MENU);
  assert.equal(store.toggleDebug(), true);
  assert.equal(store.toggleDebug(), false);
});

// 3. Loop utilities
test("clampDelta bounds negative, NaN, and runaway frame times", () => {
  assert.equal(clampDelta(-0.5), 0);
  assert.equal(clampDelta(Number.NaN), 0);
  assert.equal(clampDelta(Number.POSITIVE_INFINITY), 0);
  assert.equal(clampDelta(0.016), 0.016);
  assert.equal(clampDelta(2.5), MAX_DELTA);
});

test("computeDprMetrics scales 1280×720 virtual space and caps DPR", () => {
  const m1 = computeDprMetrics(1);
  assert.equal(m1.dpr, 1);
  assert.equal(m1.backingWidth, 1280);
  assert.equal(m1.backingHeight, 720);

  const m2 = computeDprMetrics(1.25);
  assert.equal(m2.dpr, 1.25);
  assert.equal(m2.backingWidth, 1600);
  assert.equal(m2.backingHeight, 900);

  const m3 = computeDprMetrics(4);
  assert.equal(m3.dpr, MAX_DPR);
  assert.equal(m3.backingWidth, 1280 * MAX_DPR);
  assert.equal(m3.backingHeight, 720 * MAX_DPR);

  const mBad = computeDprMetrics(0);
  assert.equal(mBad.dpr, 1);
});

test("createStepAccumulator performs deterministic fixed-timestep steps", () => {
  const stepper = createStepAccumulator(FIXED_DT);
  let totalSteps = 0;
  let totalSimTime = 0;

  const r1 = stepper.advance(FIXED_DT * 2.5, (dt) => {
    totalSteps += 1;
    totalSimTime += dt;
  });

  assert.equal(r1.steps, 2);
  assert.equal(totalSteps, 2);
  assert.ok(Math.abs(r1.alpha - 0.5) < 1e-6);

  const r2 = stepper.advance(FIXED_DT * 0.6, (dt) => {
    totalSteps += 1;
    totalSimTime += dt;
  });

  assert.equal(r2.steps, 1);
  assert.equal(totalSteps, 3);
  assert.ok(Math.abs(totalSimTime - FIXED_DT * 3) < 1e-6);

  stepper.reset();
  const r3 = stepper.advance(FIXED_DT * 0.2, () => {
    totalSteps += 1;
  });
  assert.equal(r3.steps, 0);
  assert.equal(totalSteps, 3);
});

// 4. Backdrop dust motes simulation
test("lab backdrop dust motes are deterministic and stay within stage bounds", () => {
  const m1 = createDustMotes(12);
  const m2 = createDustMotes(12);
  assert.equal(m1.length, 12);
  assert.deepEqual(m1, m2);

  for (let step = 0; step < 300; step += 1) {
    updateDustMotes(m1, 0.05, step * 0.05);
  }
  for (const mote of m1) {
    assert.ok(mote.x >= 96 && mote.x <= VIRTUAL_WIDTH - 96);
    assert.ok(mote.y >= 36 && mote.y <= VIRTUAL_HEIGHT - 68);
  }
});

// 5. Geometry & hit-testing
test("screenToVirtual converts pointer coordinates across viewport sizes", () => {
  const desktop = screenToVirtual(690, 410, { left: 50, top: 50, width: 1280, height: 720 });
  assert.deepEqual(desktop, { x: 640, y: 360, inside: true });

  const scaled = screenToVirtual(340, 200, { left: 20, top: 20, width: 640, height: 360 });
  assert.deepEqual(scaled, { x: 640, y: 360, inside: true });

  const outside = screenToVirtual(5, 50, { left: 20, top: 20, width: 640, height: 360 });
  assert.equal(outside.x, 0);
  assert.equal(outside.inside, false);

  const zero = screenToVirtual(10, 10, { left: 0, top: 0, width: 0, height: 0 });
  assert.deepEqual(zero, { x: 0, y: 0, inside: false });
});

test("circle, rect, bounds, segment, and separation helpers behave accurately", () => {
  assert.equal(isPointInCircle(110, 100, 100, 100, 10), true);
  assert.equal(isPointInCircle(111, 100, 100, 100, 10), false);
  assert.equal(isPointInRect(50, 50, { x: 40, y: 40, width: 20, height: 20 }), true);
  assert.equal(isPointInRect(65, 50, { x: 40, y: 40, width: 20, height: 20 }), false);

  assert.equal(circlesOverlap({ x: 0, y: 0, radius: 10 }, { x: 15, y: 0, radius: 10 }), true);
  assert.equal(circlesOverlap({ x: 0, y: 0, radius: 10 }, { x: 25, y: 0, radius: 10 }), false);
  assert.equal(rectsOverlap({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 }), true);
  assert.equal(rectsOverlap({ x: 0, y: 0, width: 10, height: 10 }, { x: 12, y: 0, width: 10, height: 10 }), false);

  assert.deepEqual(clampToBounds(10, 900, { x: 120, y: 40, width: 1040, height: 620 }, 24), { x: 144, y: 636 });

  const sep = separateCircles({ x: 100, y: 100, radius: 20 }, { x: 110, y: 100, radius: 20 }, 4);
  assert.equal(sep.collided, true);
  assert.ok(Math.abs(sep.bx - sep.ax - 44) < 1e-6);

  const top = pickTopCircle(10, 10, [
    { id: "a", x: 10, y: 10, radius: 15 },
    { id: "b", x: 12, y: 12, radius: 10 },
  ]);
  assert.equal(top.id, "b");
  assert.ok(Math.abs(pointToSegmentDistance(5, 3, 0, 0, 10, 0) - 3) < 1e-6);
});

// 6. Input manager action mapping & duplicate suppression
test("input manager maps actions, suppresses repeat duplicates, and cleans up", () => {
  assert.equal(mapKeyToAction(" "), "sync");
  assert.equal(mapKeyToAction("Enter"), "sync");
  assert.equal(mapKeyToAction("r"), "restart");
  assert.equal(mapKeyToAction("Tab", true), "prevNode");
  assert.equal(mapKeyToAction("3"), "select3");

  const makeEmitter = () => {
    const map = new Map();
    return {
      addEventListener(type, fn) {
        if (!map.has(type)) map.set(type, new Set());
        map.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        map.get(type)?.delete(fn);
      },
      emit(type, event) {
        for (const fn of map.get(type) ?? []) fn(event);
      },
      listenerCount(type) {
        return map.get(type)?.size ?? 0;
      },
    };
  };

  const prevWindow = globalThis.window;
  const mockWin = makeEmitter();
  const mockTarget = {
    ...makeEmitter(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 640, height: 360 }),
  };
  globalThis.window = mockWin;

  try {
    const actions = [];
    const clicks = [];
    const input = createInputManager(mockTarget, {
      onAction: (action) => actions.push(action),
      onClick: (ev) => clicks.push({ x: ev.x, y: ev.y }),
    });

    mockWin.emit("keydown", { key: " ", repeat: false, shiftKey: false, preventDefault() {} });
    mockWin.emit("keydown", { key: " ", repeat: true, shiftKey: false, preventDefault() {} });
    mockWin.emit("keydown", { key: " ", repeat: false, shiftKey: false, preventDefault() {} });
    mockWin.emit("keyup", { key: " ", shiftKey: false });
    mockWin.emit("keydown", { key: "r", repeat: false, shiftKey: false, preventDefault() {} });
    assert.deepEqual(actions, ["sync", "restart"]);

    mockTarget.emit("pointerdown", { clientX: 320, clientY: 180, pointerId: 1, pointerType: "mouse", button: 0, timeStamp: 100 });
    mockTarget.emit("pointerup", { clientX: 320, clientY: 180, pointerId: 1, pointerType: "mouse", button: 0, timeStamp: 150 });
    assert.deepEqual(clicks, [{ x: 640, y: 360 }]);

    input.destroy();
    assert.equal(mockTarget.listenerCount("pointerdown"), 0);
    assert.equal(mockWin.listenerCount("keydown"), 0);
  } finally {
    globalThis.window = prevWindow;
  }
});

// 7. Master Beat Clock & split timing
test("beat clock converts BPM, wraps phase deviation, and classifies early/perfect/late", () => {
  assert.equal(bpmToBeatInterval(120), 0.5);
  assert.throws(() => bpmToBeatInterval(0));
  assert.throws(() => bpmToBeatInterval(-60));

  assert.ok(Math.abs(measurePhaseDeviation(0.95, 0) - -0.05) < 1e-6);
  assert.ok(Math.abs(measurePhaseDeviation(0.05, 0) - 0.05) < 1e-6);
  assert.ok(Math.abs(measurePhaseDeviation(0.22, 0.25) - -0.03) < 1e-6);

  const exact = classifyTiming(0.02, 0.5, { exact: 0.05, good: 0.12 });
  assert.equal(exact.accuracy, TIMING_ACCURACY.PERFECT);
  assert.equal(exact.grade, SYNC_GRADES.EXACT);
  assert.equal(exact.signedMs, 10);

  const earlyGood = classifyTiming(-0.08, 0.5, { exact: 0.05, good: 0.12 });
  assert.equal(earlyGood.accuracy, TIMING_ACCURACY.EARLY);
  assert.equal(earlyGood.grade, SYNC_GRADES.GOOD);
  assert.equal(earlyGood.signedMs, -40);

  const lateMiss = classifyTiming(0.2, 0.5, { exact: 0.05, good: 0.12 });
  assert.equal(lateMiss.accuracy, TIMING_ACCURACY.LATE);
  assert.equal(lateMiss.grade, SYNC_GRADES.MISS);
  assert.equal(lateMiss.signedMs, 100);
});

test("beat clock advances deterministically, handles pause/resume without jumps, and records splits", () => {
  const c1 = createBeatClock({ bpm: 120, beatsPerMeasure: 4 });
  const c2 = createBeatClock({ bpm: 120, beatsPerMeasure: 4 });

  // 30 ticks at 1/60s = 0.5s = exactly 1 beat at 120 BPM
  let beatCrossings = 0;
  for (let i = 0; i < 30; i += 1) {
    const res1 = c1.update(FIXED_DT);
    c2.update(FIXED_DT);
    if (res1.crossedBeat) beatCrossings += 1;
  }

  assert.equal(beatCrossings, 1);
  assert.deepEqual(c1.getSnapshot(), c2.getSnapshot());
  assert.equal(c1.getSnapshot().beatIndex, 1);
  assert.ok(Math.abs(c1.getSnapshot().elapsed - 0.5) < 1e-6);
  assert.ok(Math.abs(c1.getNextBeatTime() - 1.0) < 1e-4);

  // Pause must freeze elapsed, beatIndex, and phase with zero jump on resume
  const beforePause = c1.getSnapshot();
  c1.pause();
  for (let i = 0; i < 60; i += 1) c1.update(FIXED_DT);
  assert.equal(c1.getSnapshot().elapsed, beforePause.elapsed);
  assert.equal(c1.getSnapshot().beatIndex, beforePause.beatIndex);
  c1.resume();
  c1.update(0.25);
  assert.ok(Math.abs(c1.getSnapshot().phase - 0.5) < 1e-6);

  const split = c1.recordSplit("NODE A", 0.5);
  assert.equal(split.accuracy, TIMING_ACCURACY.PERFECT);
  assert.equal(split.grade, SYNC_GRADES.EXACT);
  assert.equal(c1.getSplits().length, 1);

  c1.reset(60);
  assert.equal(c1.getSnapshot().elapsed, 0);
  assert.equal(c1.getSnapshot().bpm, 60);
  assert.equal(c1.getSplits().length, 0);
});

// 8. Chronograph dial math helpers
test("chronograph dial helpers map phase to angles, arcs, needle tips, and ticks", () => {
  assert.ok(Math.abs(phaseToAngle(0) - -Math.PI * 0.5) < 1e-6);
  assert.ok(Math.abs(phaseToAngle(0.25) - 0) < 1e-6);
  assert.ok(Math.abs(phaseToAngle(0.5) - Math.PI * 0.5) < 1e-6);

  const arc = computeWindowArc(0, 0.05);
  assert.ok(Math.abs(arc.endAngle - arc.startAngle - 0.1 * Math.PI * 2) < 1e-6);

  const tip = computeNeedleTip(100, 200, 50, 0.25);
  assert.ok(Math.abs(tip.x - 150) < 1e-6);
  assert.ok(Math.abs(tip.y - 200) < 1e-6);

  const ticks = computeDialTickPositions(0, 0, 100, 24, 6);
  assert.equal(ticks.length, 24);
  assert.equal(ticks.filter((t) => t.isMajor).length, 4);
  assert.ok(Math.abs(ticks[0].x2) < 1e-6);
  assert.ok(Math.abs(ticks[0].y2 + 100) < 1e-6);
});

// 9. Relay nodes & conduit pulses
test("relay node creation validates positions, stable IDs, and connection deduplication", () => {
  const n = createRelayNode({ id: "N-ALPHA", x: 300, y: 200, radius: 34, targetPhase: 1.25 });
  assert.equal(n.id, "N-ALPHA");
  assert.equal(n.targetPhase, 0.25);
  assert.equal(n.state, NODE_STATES.IDLE);

  assert.throws(() => createRelayNode({ x: -10, y: 200 }));
  assert.throws(() => createRelayNode({ x: 200, y: 900 }));
  assert.throws(() => createRelayNode({ x: 200, y: 200, radius: 4 }));

  const nodes = [
    createRelayNode({ id: "A", x: 200, y: 200 }),
    createRelayNode({ id: "B", x: 400, y: 200 }),
  ];
  const conns = buildConnections(
    [
      { from: "A", to: "B" },
      { from: "B", to: "A" },
      { from: "A", to: "MISSING" },
      { from: "A", to: "A" },
      { from: "B", to: "MASTER" },
    ],
    nodes
  );
  assert.equal(conns.length, 2);
});

test("relay system handles deterministic pulses, hover, and pointer selection", () => {
  const sys = createRelaySystem();
  assert.equal(sys.nodes.length, 3);
  assert.equal(sys.getSelectedId(), "RELAY-A");

  const p1 = computeConduitPulse(0, 0, 100, 200, 0.25, 0);
  assert.deepEqual(p1, { t: 0.25, x: 25, y: 50 });
  assert.deepEqual(p1, computeConduitPulse(0, 0, 100, 200, 0.25, 0));

  sys.update({ phase: 0.5 });
  assert.ok(Math.abs(sys.getNode("RELAY-B").currentPhase - 0.62) < 1e-6);

  const hit = sys.updateHover(990, 356);
  assert.equal(hit?.id, "RELAY-C");
  assert.equal(sys.getNode("RELAY-C").state, NODE_STATES.HOVER);

  const picked = sys.selectAt(990, 356);
  assert.equal(picked?.id, "RELAY-C");
  assert.equal(sys.getSelectedId(), "RELAY-C");
  assert.equal(sys.getNode("RELAY-C").state, NODE_STATES.SELECTED);

  sys.cycleSelection(1);
  assert.equal(sys.getSelectedId(), "RELAY-A");
});

// 10. Synchronization engine, move budget & exact-match refunds
test("sync engine classifies PERFECT, GOOD, EARLY, and LATE deterministically", () => {
  const node = createRelayNode({ id: "T1", x: 300, y: 300, targetPhase: 0.25, phaseOffset: 0.0 });
  const interval = 0.5;

  const p1 = evaluateNodeTiming(node, 0.25, interval);
  const p2 = evaluateNodeTiming(node, 0.25, interval);
  assert.deepEqual(p1, p2);
  assert.equal(p1.label, SYNC_LABELS.PERFECT);

  assert.equal(evaluateNodeTiming(node, 0.35, interval).label, SYNC_LABELS.GOOD);
  assert.equal(evaluateNodeTiming(node, 0.02, interval).label, SYNC_LABELS.EARLY);
  assert.equal(evaluateNodeTiming(node, 0.55, interval).label, SYNC_LABELS.LATE);
});

test("sync engine handles phase adjustment, move deduction, anti-exploit refund, and win", () => {
  const sys = createRelaySystem();
  const engine = createSyncEngine({ moveBudget: 4 });
  const nodeA = sys.getNode("RELAY-A");
  const nodeB = sys.getNode("RELAY-B");
  const nodeC = sys.getNode("RELAY-C");

  // Nudge phase offset wraps cleanly
  const nudged = engine.nudgeNodePhase(nodeB, -0.05);
  assert.equal(nudged.ok, true);
  assert.ok(Math.abs(nodeB.phaseOffset - 0.07) < 1e-6);

  // PERFECT on RELAY-A: deducts 1, refunds 1 (net 0), locks node, increments streak
  const rA = engine.attemptSync(nodeA, { phase: 0.0, beatInterval: 0.5, elapsed: 1 }, sys.nodes);
  assert.equal(rA.ok, true);
  assert.equal(rA.label, SYNC_LABELS.PERFECT);
  assert.equal(rA.locked, true);
  assert.equal(rA.refunded, true);
  assert.equal(rA.movesLeft, 4);
  assert.equal(nodeA.synced, true);

  // Anti-exploit: attempting already-synced node fails with zero refund/move change
  const repeat = engine.attemptSync(nodeA, { phase: 0.0, beatInterval: 0.5, elapsed: 1.5 }, sys.nodes);
  assert.equal(repeat.ok, false);
  assert.equal(repeat.reason, "ALREADY_SYNCED");
  assert.equal(engine.getSnapshot(sys.nodes).movesLeft, 4);

  // GOOD on RELAY-B: locks node, resets streak, NO refund (move deducted)
  const rB = engine.attemptSync(nodeB, { phase: 0.28, beatInterval: 0.5, elapsed: 2 }, sys.nodes);
  assert.equal(rB.label, SYNC_LABELS.GOOD);
  assert.equal(rB.locked, true);
  assert.equal(rB.refunded, false);
  assert.equal(rB.movesLeft, 3);

  // PERFECT on RELAY-C completes round -> WON
  const rC = engine.attemptSync(nodeC, { phase: 0.25, beatInterval: 0.5, elapsed: 2.5 }, sys.nodes);
  assert.equal(rC.label, SYNC_LABELS.PERFECT);
  assert.equal(rC.refunded, true);
  assert.equal(rC.status, ROUND_STATUS.WON);
  assert.equal(engine.getSnapshot(sys.nodes).refundsEarned, 2);
  assert.equal(engine.getSnapshot(sys.nodes).movesLeft, 3);
});

test("sync engine detects move budget exhaustion and prevents extra moves", () => {
  const sys = createRelaySystem();
  const engine = createSyncEngine({ moveBudget: 2 });
  const nodeA = sys.getNode("RELAY-A");

  const miss1 = engine.attemptSync(nodeA, { phase: 0.5, beatInterval: 0.5, elapsed: 1 }, sys.nodes);
  assert.equal(miss1.label, SYNC_LABELS.LATE);
  assert.equal(miss1.locked, false);
  assert.equal(miss1.movesLeft, 1);
  assert.equal(miss1.status, ROUND_STATUS.ACTIVE);

  const miss2 = engine.attemptSync(nodeA, { phase: 0.5, beatInterval: 0.5, elapsed: 2 }, sys.nodes);
  assert.equal(miss2.movesLeft, 0);
  assert.equal(miss2.status, ROUND_STATUS.LOST);
  assert.equal(miss2.loseReason, "OUT_OF_MOVES");

  const blocked = engine.attemptSync(nodeA, { phase: 0.0, beatInterval: 0.5, elapsed: 3 }, sys.nodes);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "ROUND_ENDED");

  engine.reset();
  assert.equal(engine.getSnapshot(sys.nodes).status, ROUND_STATUS.ACTIVE);
  assert.equal(engine.getSnapshot(sys.nodes).movesLeft, 2);
});

// 11. Thermal hazard system (Phase 9)
test("thermal system accumulates heat, cools synced nodes, pauses cleanly, and enforces critical lock", () => {
  const sys = createRelaySystem();
  const thermal = createThermalSystem({ heatRate: 5, selectedHeatBonus: 5, coolRate: 10, missHeatSpike: 25, exactCoolBonus: 20 });
  const nodeA = sys.getNode("RELAY-A");
  const nodeB = sys.getNode("RELAY-B");

  assert.equal(classifyHeatLevel(0), THERMAL_LEVELS.NORMAL);
  assert.equal(classifyHeatLevel(70), THERMAL_LEVELS.WARNING);
  assert.equal(classifyHeatLevel(90), THERMAL_LEVELS.CRITICAL);
  assert.equal(classifyHeatLevel(100), THERMAL_LEVELS.MELTDOWN);

  // Selected node A heats at 10/s, background node B heats at (5 - 0.6) = 4.4/s
  thermal.update(sys.nodes, 2, { active: true, selectedId: "RELAY-A" });
  assert.ok(Math.abs(nodeA.heat - 20) < 1e-5);
  assert.ok(nodeB.heat > 0 && nodeB.heat < nodeA.heat);

  // Pause must freeze thermal simulation
  const frozenHeat = nodeA.heat;
  thermal.setPaused(true);
  thermal.update(sys.nodes, 5, { active: true, selectedId: "RELAY-A" });
  assert.equal(nodeA.heat, frozenHeat);
  thermal.setPaused(false);

  // PERFECT sync cools, MISS spikes
  thermal.applySyncOutcome(nodeA, { ok: true, grade: SYNC_GRADES.EXACT });
  assert.equal(nodeA.heat, 0);
  thermal.applySyncOutcome(nodeB, { ok: true, grade: SYNC_GRADES.MISS });
  assert.ok(nodeB.heat >= 30);

  // Critical temperature blocks synchronization in both thermalSystem and syncEngine
  nodeA.heat = 90;
  assert.equal(thermal.canSyncNode(nodeA).allowed, false);
  assert.equal(thermal.canSyncNode(nodeA).reason, "CRITICAL_HEAT");
  const strictEngine = createSyncEngine({ moveBudget: 4, enforceThermal: true });
  const blocked = strictEngine.attemptSync(nodeA, { phase: 0, beatInterval: 0.5, elapsed: 1 }, sys.nodes);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "CRITICAL_HEAT");
  assert.equal(strictEngine.getSnapshot(sys.nodes).movesLeft, 4);

  // Meltdown triggers loss snapshot
  nodeA.heat = 95;
  const snap = thermal.update(sys.nodes, 2, { active: true, selectedId: "RELAY-A" });
  assert.equal(snap.meltdown, true);
  assert.equal(snap.meltedNodeId, "RELAY-A");
});

// 12. Sports HUD & feedback helpers (Phase 10)
test("HUD formatters and animated feedback effects behave deterministically", () => {
  const perfect = formatFeedbackBanner({
    ok: true,
    nodeId: "RELAY-A",
    label: "PERFECT",
    signedMs: -8,
    refunded: true,
    locked: true,
  });
  assert.ok(perfect.text.includes("PERFECT"));
  assert.ok(perfect.text.includes("+1 MOVE REFUND"));

  const miss = formatFeedbackBanner({
    ok: true,
    nodeId: "RELAY-B",
    label: "LATE",
    signedMs: 140,
    refunded: false,
    locked: false,
  });
  assert.ok(miss.text.includes("-1 MOVE"));

  assert.equal(formatThermalBadge({ maxCurrentHeat: 20, overallLevel: THERMAL_LEVELS.NORMAL }).alert, false);
  assert.ok(formatThermalBadge({ maxCurrentHeat: 72, overallLevel: THERMAL_LEVELS.WARNING }).label.includes("HEAT WARN"));
  assert.ok(formatThermalBadge({ maxCurrentHeat: 90, overallLevel: THERMAL_LEVELS.CRITICAL }).label.includes("CRIT HEAT"));

  const fx = createFeedbackEffects();
  fx.spawnCallout(100, 200, "PERFECT!", "#5cffb0", 1.0);
  fx.spawnRing(100, 200, "#5cffb0", 30, 80, 0.5);
  assert.deepEqual(fx.getCounts(), { callouts: 1, rings: 1 });
  fx.update(0.6);
  assert.deepEqual(fx.getCounts(), { callouts: 1, rings: 0 });
  fx.update(0.6);
  assert.deepEqual(fx.getCounts(), { callouts: 0, rings: 0 });
});

// 13. Level schema & Level 1 starter (Phase 11)
test("level schema validates configurations and Level 1 is solvable and resettable", () => {
  const valid = validateLevel(LEVEL_1);
  assert.equal(valid.valid, true, valid.errors.join(", "));
  const norm = normalizeLevel(LEVEL_1);
  assert.equal(norm.id, 1);
  assert.equal(norm.nodes.length, 3);
  assert.ok(norm.guides.length >= 3);
  assert.equal(typeof norm.guides[0], "string");
  assert.ok(norm.guides[0].includes("STEP 1/3"));
  assert.ok(norm.nodes.some((n) => n.draggable));

  const bad = validateLevel({ id: -1, name: "", bpm: 0, moveBudget: 0, nodes: [] });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 4);

  // Confirm Level 1 can be won cleanly via syncEngine
  const sys = createRelaySystem(norm);
  const engine = createSyncEngine({
    moveBudget: norm.moveBudget,
    exactWindow: norm.timingWindows.exact,
    goodWindow: norm.timingWindows.good,
  });
  for (const node of sys.nodes) {
    const res = engine.attemptSync(
      node,
      { phase: node.targetPhase - node.phaseOffset, beatInterval: 60 / norm.bpm, elapsed: 1 },
      sys.nodes
    );
    assert.equal(res.label, SYNC_LABELS.PERFECT);
  }
  assert.equal(engine.getSnapshot(sys.nodes).status, ROUND_STATUS.WON);
  sys.resetNodes();
  assert.equal(sys.nodes.every((n) => !n.synced), true);
});

// 14. Strategic relay repositioning (Phase 12)
test("repositioning enforces draggable flag, bounds, overlap rejection, cooling zones, and conduit updates", () => {
  const sys = createRelaySystem(LEVEL_1);
  const nodeC = sys.getNode("RELAY-C");
  const startX = nodeC.x;
  const startY = nodeC.y;

  // Fixed node cannot be dragged
  const fixedRes = sys.repositionNode("RELAY-A", 400, 300);
  assert.equal(fixedRes.ok, false);
  assert.equal(fixedRes.reason, "FIXED_NODE");

  // Moving draggable RELAY-C onto master chronograph is rejected
  const masterHit = sys.repositionNode("RELAY-C", 640, 347);
  assert.equal(masterHit.ok, false);
  assert.equal(masterHit.reason, "MASTER_COLLISION");

  // Moving draggable RELAY-C onto RELAY-A is rejected
  const overlap = sys.repositionNode("RELAY-C", 286, 266);
  assert.equal(overlap.ok, false);
  assert.equal(overlap.reason, "NODE_OVERLAP");

  // Moving RELAY-C far past bounds clamps safely inside playfield and updates conduit endpoint
  const moved = sys.repositionNode("RELAY-C", 992, 232);
  assert.equal(moved.ok, true);
  assert.equal(sys.resolveEndpoint("RELAY-C").y, 232);

  // Cooling zone provides negative heat rate delta when node is inside CRYO VENT
  const zoneFx = computeNodeZoneEffect(nodeC, LEVEL_1.zones);
  assert.equal(zoneFx.zoneType, "cooling");
  assert.ok(zoneFx.rateDelta < 0);

  // Reset restores original position
  sys.resetNodes();
  assert.equal(nodeC.x, startX);
  assert.equal(nodeC.y, startY);
});

// 15. Level 2 & configurable repositioning limits/costs (Phase 13)
test("Level 2 is valid, harder, solvable, and enforces reposition limits and costs", () => {
  assert.equal(LEVELS.length, 2);
  assert.equal(getLevelById(2).code, "LAB-02");
  assert.equal(getNextLevel(1).id, 2);
  assert.equal(getNextLevel(2), null);

  const valid = validateLevel(LEVEL_2);
  assert.equal(valid.valid, true, valid.errors.join(", "));
  const norm = normalizeLevel(LEVEL_2);
  assert.equal(norm.nodes.length, 5);
  assert.ok(norm.bpm > LEVEL_1.bpm);
  assert.ok(norm.moveBudget < LEVEL_1.moveBudget);
  assert.equal(norm.repositioning.maxMoves, 4);

  // Solvability check with PERFECT matches
  const sys = createRelaySystem(norm);
  const engine = createSyncEngine({
    moveBudget: norm.moveBudget,
    exactWindow: norm.timingWindows.exact,
    goodWindow: norm.timingWindows.good,
    maxRepositions: norm.repositioning.maxMoves,
    repositionMoveCost: norm.repositioning.moveCost,
  });
  for (const node of sys.nodes) {
    const res = engine.attemptSync(
      node,
      { phase: node.targetPhase - node.phaseOffset, beatInterval: 60 / norm.bpm, elapsed: 1 },
      sys.nodes
    );
    assert.equal(res.label, SYNC_LABELS.PERFECT);
  }
  assert.equal(engine.getSnapshot(sys.nodes).status, ROUND_STATUS.WON);

  // Enforce finite maxRepositions and moveCost
  const capped = createSyncEngine({ moveBudget: 4, maxRepositions: 2, repositionMoveCost: 1 });
  const r1 = capped.consumeReposition([]);
  assert.equal(r1.movesLeft, 3);
  assert.equal(r1.repositionsLeft, 1);
  const r2 = capped.consumeReposition([]);
  assert.equal(r2.movesLeft, 2);
  assert.equal(r2.repositionsLeft, 0);
  assert.equal(capped.canReposition().allowed, false);
  assert.equal(capped.canReposition().reason, "REPOSITION_LIMIT");
});

// 16. Progression & medals (Phase 14)
test("progress store calculates medals and persists best results safely", () => {
  assert.equal(computeMedal(900, LEVEL_1.medalThresholds), "GOLD");
  assert.equal(computeMedal(600, LEVEL_1.medalThresholds), "SILVER");
  assert.equal(computeMedal(200, LEVEL_1.medalThresholds), "BRONZE");

  const mem = new Map();
  const mockStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  };
  const store = createProgressStore(mockStorage);
  store.recordWin(LEVEL_1, { score: 650, exactCount: 2 }, { peakHeat: 35 }, 18.4);
  assert.equal(store.getLevelProgress(1).medal, "SILVER");
  store.recordWin(LEVEL_1, { score: 900, exactCount: 3 }, { peakHeat: 22 }, 14.2);
  assert.equal(store.getLevelProgress(1).medal, "GOLD");
  assert.equal(store.getLevelProgress(1).bestScore, 900);
  assert.equal(store.getLevelProgress(1).bestTime, 14.2);
  store.clear();
  assert.equal(store.getLevelProgress(1).completed, false);
});

// 17. Procedural audio engine fallback & mute control (Phase 16)
test("audio engine degrades safely without AudioContext and toggles mute cleanly", () => {
  const audio = createAudioEngine({ muted: false, volume: 0.4 });
  assert.equal(audio.isMuted(), false);
  assert.equal(audio.toggleMute(), true);
  assert.equal(audio.playSync("PERFECT"), false);
  assert.equal(audio.toggleMute(), false);
  assert.equal(audio.setVolume(2), 1);
  assert.doesNotThrow(() => audio.playWin());
  assert.doesNotThrow(() => audio.playLose());
  assert.doesNotThrow(() => audio.destroy());
});

// 18. Particle system bounds & lifetime (Phase 17)
test("particle system spawns bursts, caps count, and decays cleanly", () => {
  const ps = createParticleSystem();
  ps.spawnBurst(100, 100, "#ffb347", 40, 100);
  ps.spawnBurst(100, 100, "#38e8ff", 40, 100);
  assert.ok(ps.getCount() <= 64);
  ps.update(1.5);
  assert.equal(ps.getCount(), 0);
});

console.log(`\nALL ${passed} PHASE 17 TESTS PASSED`);
