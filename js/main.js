/**
 * Filament Chronograph (G0724)
 * Phase 2 bootstrap: connects the centralized state machine, fixed-timestep
 * rAF loop, and DPR-aware 1280×720 responsive canvas scaling.
 */

import {
  APP_META,
  GAME_STATES,
  PALETTE,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from "./core/constants.js";
import { isPointInCircle } from "./core/geometry.js";
import { createInputManager } from "./core/input.js";
import { computeDprMetrics, createGameLoop } from "./core/loop.js";
import { createGameState } from "./core/state.js";
import { createBeatClock } from "./engine/beatClock.js";
import { ROUND_STATUS, createSyncEngine } from "./engine/syncEngine.js";
import { createThermalSystem } from "./engine/thermalSystem.js";
import { renderChronograph } from "./entities/chronograph.js";
import {
  createRelaySystem,
  renderConduits,
  renderRelayNodes,
} from "./entities/relayNodes.js";
import { createLabBackdrop } from "./render/labBackdrop.js";

const PHASE_NUDGE_STEP = 0.05;
const DEFAULT_MOVE_BUDGET = 5;

function configureCanvas(canvas, ctx, state) {
  const metrics = computeDprMetrics(window.devicePixelRatio || 1);
  if (canvas.width !== metrics.backingWidth || canvas.height !== metrics.backingHeight) {
    canvas.width = metrics.backingWidth;
    canvas.height = metrics.backingHeight;
  }
  ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
  state.runtime.dpr = metrics.dpr;
  return metrics;
}

function syncSessionToState(state, syncSnap) {
  state.session.score = syncSnap.score;
  state.session.movesLeft = syncSnap.movesLeft;
  state.session.streak = syncSnap.streak;
  state.session.loseReason = syncSnap.loseReason;
}

function renderStatusHud(ctx, syncSnap, stateMode) {
  const boxY = 38;
  const items = [
    { label: "MOVES", value: `${syncSnap.movesLeft}/${syncSnap.moveBudget}`, color: syncSnap.movesLeft <= 1 ? PALETTE.heatDanger : PALETTE.amberCore },
    { label: "SYNCED", value: `${syncSnap.syncedCount}/${syncSnap.totalNodes}`, color: syncSnap.syncedCount === syncSnap.totalNodes ? PALETTE.syncOk : PALETTE.cyanGlow },
    { label: "SCORE", value: String(syncSnap.score), color: PALETTE.textPrimary },
    { label: "STREAK", value: `×${syncSnap.streak}`, color: syncSnap.streak > 0 ? PALETTE.amberGlow : PALETTE.textSecondary },
    { label: "REFUNDS", value: `+${syncSnap.refundsEarned}`, color: PALETTE.syncOk },
  ];

  ctx.save();
  ctx.textBaseline = "middle";
  const pillW = 110;
  const gap = 10;
  const totalW = items.length * pillW + (items.length - 1) * gap;
  let x = (VIRTUAL_WIDTH - totalW) * 0.5;

  for (const item of items) {
    ctx.fillStyle = "rgba(8, 13, 20, 0.84)";
    ctx.strokeStyle = "rgba(207, 165, 91, 0.34)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, boxY, pillW, 42, 6);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = '600 9px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(item.label, x + pillW * 0.5, boxY + 13);

    ctx.font = '700 15px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = item.color;
    ctx.fillText(item.value, x + pillW * 0.5, boxY + 29);
    x += pillW + gap;
  }

  // Compact state badge if paused / won / lost
  if (stateMode === GAME_STATES.WIN || stateMode === GAME_STATES.LOSE || stateMode === GAME_STATES.PAUSED) {
    const label =
      stateMode === GAME_STATES.WIN
        ? "SYNCHRONIZATION COMPLETE  •  PRESS R TO RESTART"
        : stateMode === GAME_STATES.LOSE
          ? "MOVE BUDGET EXHAUSTED  •  PRESS R TO RETRY"
          : "PAUSED  •  PRESS P / ESC TO RESUME";
    const color =
      stateMode === GAME_STATES.WIN
        ? PALETTE.syncOk
        : stateMode === GAME_STATES.LOSE
          ? PALETTE.heatDanger
          : PALETTE.amberGlow;

    ctx.fillStyle = "rgba(6, 10, 15, 0.88)";
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(VIRTUAL_WIDTH * 0.5 - 260, 520, 520, 34, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = '700 13px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = color;
    ctx.fillText(label, VIRTUAL_WIDTH * 0.5, 537);
  }
  ctx.restore();
}

function renderEngineFrame(ctx, state, backdrop, input, beatClock, relaySystem, syncEngine, thermalSystem, lastNotice) {
  const w = VIRTUAL_WIDTH;
  const h = VIRTUAL_HEIGHT;
  const cx = w * 0.5;
  const cy = h * 0.46;
  const t = state.runtime.elapsedTotal;
  const clock = beatClock.getSnapshot();
  const selectedNode = relaySystem.getSelectedNode();
  const syncSnap = syncEngine.getSnapshot(relaySystem.nodes);
  const thermSnap = thermalSystem.getSnapshot(relaySystem.nodes);
  const pointerOnDial = input.pointer.inside && isPointInCircle(input.pointer.x, input.pointer.y, cx, cy + 16, 176);

  // Phase 3 offscreen-cached vacuum tube laboratory backdrop + beat-synced atmosphere & heat tint
  backdrop.render(ctx, t, {
    pulse: clock.pulse,
    heat: thermSnap.maxCurrentHeat / 100,
  });

  // Phase 7 animated conduits linking relay nodes to the master chronograph
  renderConduits(ctx, relaySystem, clock);

  // Phase 6 reusable tungsten-glow chronograph dial (matches selected node's target when active)
  renderChronograph(ctx, clock, {
    cx,
    cy: cy + 16,
    radius: 170,
    targetPhase: selectedNode ? selectedNode.targetPhase : 0,
    label: selectedNode ? `TARGET: ${selectedNode.id}` : "MASTER CHRONOGRAPH",
  });

  // Phase 7 selectable vacuum-tube relay nodes
  renderRelayNodes(ctx, relaySystem, clock);

  // Phase 8 top HUD counters
  renderStatusHud(ctx, syncSnap, state.mode);

  // Header typography
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = '600 11px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.cyanGlow;
  ctx.fillText(`${APP_META.id}  •  ${APP_META.title.toUpperCase()}  •  v${APP_META.version}`, cx, 114);

  // Feedback readout for last sync attempt or thermal lock notice
  const last = syncSnap.lastResult;
  const feedbackAge = last ? Math.max(0, clock.elapsed - last.timestamp) : 99;
  if (lastNotice && clock.elapsed < lastNotice.expiresAt) {
    ctx.font = '700 15px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = lastNotice.color;
    ctx.fillText(lastNotice.text, cx, 582);
  } else if (last && feedbackAge < 2.8) {
    const sign = last.signedMs >= 0 ? "+" : "";
    const color =
      last.label === "PERFECT"
        ? PALETTE.syncOk
        : last.label === "GOOD"
          ? PALETTE.amberGlow
          : PALETTE.heatDanger;
    const refundNote = last.refunded ? "  •  +1 MOVE REFUND" : last.locked ? "  •  LOCKED" : "  •  -1 MOVE";
    ctx.font = '700 15px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = color;
    ctx.fillText(
      `${last.nodeId}: ${last.label} (${sign}${last.signedMs}ms)${refundNote}`,
      cx,
      582
    );
  } else {
    ctx.font = '500 14px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.amberGlow;
    ctx.fillText(
      `SELECTED: ${selectedNode ? selectedNode.id : "NONE"}  •  OFFSET: ${selectedNode ? `${Math.round(selectedNode.phaseOffset * 100)}%` : "-"}  •  ${clock.bpm} BPM`,
      cx,
      582
    );
  }

  ctx.font = '400 12px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(
    "Click / 1–3 / Tab: select  •  ←/→ or Wheel: adjust phase  •  Space / Enter / Click selected: SYNC  •  R: restart",
    cx,
    h - 27
  );
  ctx.restore();

  // Subtle interactive dial reticle confirming virtual coordinate mapping
  if (input.pointer.inside) {
    ctx.save();
    const px = input.pointer.x;
    const py = input.pointer.y;
    const color =
      relaySystem.getHoveredId() || pointerOnDial
        ? PALETTE.amberGlow
        : "rgba(56, 232, 255, 0.55)";
    ctx.beginPath();
    ctx.arc(px, py, input.pointer.down ? 11 : 8, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // Optional lightweight debug telemetry overlay (F3)
  if (state.debugOverlay) {
    ctx.save();
    ctx.fillStyle = "rgba(7, 10, 15, 0.78)";
    ctx.strokeStyle = "rgba(56, 232, 255, 0.4)";
    ctx.lineWidth = 1;
    ctx.fillRect(136, 92, 252, 154);
    ctx.strokeRect(136, 92, 252, 154);
    ctx.font = '500 12px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = PALETTE.cyanGlow;
    ctx.fillText(`STATE : ${state.mode}`, 150, 112);
    ctx.fillText(`FPS   : ${state.runtime.fps}`, 150, 130);
    ctx.fillText(`DPR   : ${state.runtime.dpr.toFixed(2)}`, 150, 148);
    ctx.fillText(`TIME  : ${state.runtime.elapsedTotal.toFixed(1)}s`, 150, 166);
    ctx.fillText(
      `PTR   : ${Math.round(input.pointer.x)},${Math.round(input.pointer.y)}${pointerOnDial ? " [DIAL]" : ""}`,
      150,
      184
    );
    ctx.fillText(
      `BEAT  : ${clock.beatIndex + 1} (${Math.round(clock.phase * 100)}%) ${clock.bpm}BPM`,
      150,
      202
    );
    ctx.fillText(`MOVES : ${syncSnap.movesLeft}/${syncSnap.moveBudget} (R:${syncSnap.refundsEarned})`, 150, 220);
    ctx.fillText(
      `NODE  : ${selectedNode ? selectedNode.id : "NONE"} (S:${syncSnap.syncedCount}/${syncSnap.totalNodes})`,
      150,
      238
    );
    ctx.restore();
  }
}

function bootstrap() {
  const canvas = document.getElementById("game-canvas");
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("Filament Chronograph failed to mount: #game-canvas element not found.");
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Filament Chronograph failed to initialize 2D canvas context.");
  }

  const state = createGameState(GAME_STATES.PLAYING);
  const backdrop = createLabBackdrop();
  const beatClock = createBeatClock({ bpm: 84, beatsPerMeasure: 4 });
  const relaySystem = createRelaySystem();
  const syncEngine = createSyncEngine({ moveBudget: DEFAULT_MOVE_BUDGET, enforceThermal: true });
  const thermalSystem = createThermalSystem({ heatRate: 1.6, selectedHeatBonus: 1.4, missHeatSpike: 24 });
  let lastNotice = null;
  let metrics = configureCanvas(canvas, ctx, state);

  syncSessionToState(state, syncEngine.getSnapshot(relaySystem.nodes));

  state.subscribe(({ to }) => {
    const paused = to === GAME_STATES.PAUSED;
    beatClock.setPaused(paused);
    thermalSystem.setPaused(paused);
  });

  function restartRound() {
    relaySystem.resetNodes();
    syncEngine.reset({ moveBudget: DEFAULT_MOVE_BUDGET });
    thermalSystem.reset(relaySystem.nodes);
    beatClock.reset(84);
    lastNotice = null;
    state.resetSession(state.session.levelId);
    syncSessionToState(state, syncEngine.getSnapshot(relaySystem.nodes));
    state.transition(GAME_STATES.PLAYING);
  }

  function triggerSync() {
    if (state.mode !== GAME_STATES.PLAYING) return;
    const node = relaySystem.getSelectedNode();
    const thermalGate = thermalSystem.canSyncNode(node);
    if (!thermalGate.allowed) {
      if (thermalGate.reason === "CRITICAL_HEAT") {
        lastNotice = {
          text: `${node.id}: CRITICAL HEAT (${Math.round(node.heat)}°) — SYNC LOCKED`,
          color: PALETTE.heatDanger,
          expiresAt: beatClock.getSnapshot().elapsed + 2.4,
        };
      }
      return;
    }

    const result = syncEngine.attemptSync(node, beatClock.getSnapshot(), relaySystem.nodes);
    if (!result.ok) return;

    thermalSystem.applySyncOutcome(node, result);
    const snap = syncEngine.getSnapshot(relaySystem.nodes);
    const thermSnap = thermalSystem.getSnapshot(relaySystem.nodes);
    syncSessionToState(state, snap);
    state.session.peakHeat = thermSnap.peakHeat;
    relaySystem.update(beatClock.getSnapshot());

    if (thermSnap.meltdown) {
      state.transition(GAME_STATES.LOSE, { loseReason: "THERMAL_MELTDOWN" });
    } else if (result.status === ROUND_STATUS.WON) {
      state.transition(GAME_STATES.WIN);
    } else if (result.status === ROUND_STATUS.LOST) {
      state.transition(GAME_STATES.LOSE, { loseReason: result.loseReason });
    } else if (result.locked) {
      relaySystem.selectNextUnsynced();
    }
  }

  function adjustSelectedPhase(delta) {
    if (state.mode !== GAME_STATES.PLAYING) return;
    const node = relaySystem.getSelectedNode();
    syncEngine.nudgeNodePhase(node, delta);
    relaySystem.update(beatClock.getSnapshot());
  }

  const input = createInputManager(canvas, {
    onPointerMove(ev) {
      relaySystem.updateHover(ev.x, ev.y);
    },
    onClick(ev) {
      if (state.mode !== GAME_STATES.PLAYING) return;
      const hit = relaySystem.hitTest(ev.x, ev.y);
      if (!hit) return;
      if (hit.id === relaySystem.getSelectedId() && !hit.synced) {
        triggerSync();
      } else {
        relaySystem.selectById(hit.id);
      }
    },
    onAction(action) {
      if (action === "debug") {
        state.toggleDebug();
      } else if (action === "restart") {
        restartRound();
      } else if (action === "sync") {
        triggerSync();
      } else if (action === "moveLeft") {
        adjustSelectedPhase(-PHASE_NUDGE_STEP);
      } else if (action === "moveRight") {
        adjustSelectedPhase(PHASE_NUDGE_STEP);
      } else if (action === "nextNode") {
        relaySystem.cycleSelection(1);
      } else if (action === "prevNode") {
        relaySystem.cycleSelection(-1);
      } else if (action.startsWith("select")) {
        const idx = Number(action.slice(6)) - 1;
        relaySystem.selectByIndex(idx);
      } else if (action === "pause") {
        if (state.mode === GAME_STATES.PLAYING) {
          state.transition(GAME_STATES.PAUSED);
        } else if (state.mode === GAME_STATES.PAUSED) {
          state.transition(GAME_STATES.PLAYING);
        }
      }
    },
  });

  const handleWheel = (event) => {
    if (state.mode !== GAME_STATES.PLAYING) return;
    event.preventDefault();
    const dir = event.deltaY < 0 ? 1 : -1;
    adjustSelectedPhase(dir * PHASE_NUDGE_STEP);
  };

  const loop = createGameLoop({
    onUpdate(dt) {
      if (state.mode !== GAME_STATES.PAUSED) {
        state.runtime.elapsedTotal += dt;
        state.runtime.frameCount += 1;
        beatClock.update(dt);
        const thermSnap = thermalSystem.update(relaySystem.nodes, dt, {
          active: state.mode === GAME_STATES.PLAYING,
          selectedId: relaySystem.getSelectedId(),
        });
        state.session.peakHeat = thermSnap.peakHeat;
        if (state.mode === GAME_STATES.PLAYING && thermSnap.meltdown) {
          state.transition(GAME_STATES.LOSE, { loseReason: "THERMAL_MELTDOWN" });
        }
        relaySystem.update(beatClock.getSnapshot());
        backdrop.update(dt, state.runtime.elapsedTotal);
      }
      if (state.mode === GAME_STATES.PLAYING) {
        state.session.elapsed += dt;
      }
    },
    onRender() {
      renderEngineFrame(ctx, state, backdrop, input, beatClock, relaySystem, syncEngine, thermalSystem, lastNotice);
    },
    onFpsUpdate(fps) {
      state.runtime.fps = fps;
    },
  });

  const handleResize = () => {
    metrics = configureCanvas(canvas, ctx, state);
    renderEngineFrame(ctx, state, backdrop, input, beatClock, relaySystem, syncEngine, thermalSystem, lastNotice);
  };

  canvas.addEventListener("wheel", handleWheel, { passive: false });
  window.addEventListener("resize", handleResize, { passive: true });
  window.addEventListener("beforeunload", () => {
    canvas.removeEventListener("wheel", handleWheel);
    input.destroy();
  }, { once: true });

  renderEngineFrame(ctx, state, backdrop, input, beatClock, relaySystem, syncEngine, thermalSystem, lastNotice);
  loop.start();

  window.__FILAMENT_BOOT__ = Object.freeze({
    id: APP_META.id,
    version: APP_META.version,
    phase: APP_META.phase,
    state: state.mode,
    logicalSize: { width: metrics.logicalWidth, height: metrics.logicalHeight },
    backingSize: { width: metrics.backingWidth, height: metrics.backingHeight },
    dpr: metrics.dpr,
  });

  window.__FILAMENT_APP__ = Object.freeze({
    state,
    loop,
    input,
    beatClock,
    relaySystem,
    syncEngine,
    thermalSystem,
    triggerSync,
    restartRound,
    getSnapshot: () => ({
      ...state.getSnapshot(),
      clock: beatClock.getSnapshot(),
      relays: relaySystem.getSnapshot(),
      sync: syncEngine.getSnapshot(relaySystem.nodes),
      thermal: thermalSystem.getSnapshot(relaySystem.nodes),
    }),
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
