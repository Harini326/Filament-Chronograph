/**
 * Filament Chronograph (G0724)
 * Automated unit test suite for core simulation modules.
 * Run with: node tests/verify.mjs
 */

import assert from "node:assert/strict";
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
import { canTransition, createGameState } from "../js/core/state.js";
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

console.log(`\nALL ${passed} PHASE 3 TESTS PASSED`);
