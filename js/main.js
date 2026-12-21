/**
 * Filament Chronograph (G0724)
 * Phase 2 bootstrap: connects the centralized state machine, fixed-timestep
 * rAF loop, and DPR-aware 1280×720 responsive canvas scaling.
 */

import { createAudioEngine } from "./audio/audioEngine.js";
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
import { createProgressStore } from "./core/progress.js";
import { createGameState } from "./core/state.js";
import { createBeatClock } from "./engine/beatClock.js";
import { ROUND_STATUS, createSyncEngine } from "./engine/syncEngine.js";
import { createThermalSystem } from "./engine/thermalSystem.js";
import { renderChronograph } from "./entities/chronograph.js";
import { createParticleSystem } from "./entities/particleSystem.js";
import {
  createRelaySystem,
  renderConduits,
  renderLabZones,
  renderRelayNodes,
} from "./entities/relayNodes.js";
import { LEVELS, getLevelById } from "./levels/index.js";
import { LEVEL_1 } from "./levels/level1.js";
import { normalizeLevel } from "./levels/levelSchema.js";
import {
  createFeedbackEffects,
  renderGuideBanner,
  renderSportsHud,
} from "./render/hudRenderer.js";
import { createLabBackdrop } from "./render/labBackdrop.js";
import { createUiController } from "./ui/uiController.js";

const PHASE_NUDGE_STEP = 0.05;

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

function renderEngineFrame(
  ctx,
  state,
  backdrop,
  input,
  beatClock,
  relaySystem,
  syncEngine,
  thermalSystem,
  feedbackEffects,
  particles,
  lastNotice,
  currentLevel,
  fxState
) {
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

  ctx.save();
  if (fxState && fxState.shake > 0.2) {
    const sx = Math.sin(t * 70) * fxState.shake;
    const sy = Math.cos(t * 62) * fxState.shake;
    ctx.translate(sx, sy);
  }

  // Phase 3 offscreen-cached vacuum tube laboratory backdrop + beat-synced atmosphere & heat tint
  backdrop.render(ctx, t, {
    pulse: clock.pulse,
    heat: thermSnap.maxCurrentHeat / 100,
  });

  // Phase 12 strategic thermal/cooling lab zones
  renderLabZones(ctx, currentLevel.zones, t);

  // Phase 7 animated conduits linking relay nodes to the master chronograph
  renderConduits(ctx, relaySystem, clock);

  // Phase 6 reusable tungsten-glow chronograph dial (matches selected node's target when active)
  renderChronograph(ctx, clock, {
    cx,
    cy: cy + 16,
    radius: 170,
    targetPhase: selectedNode ? selectedNode.targetPhase : 0,
    exactWindow: currentLevel.timingWindows.exact,
    goodWindow: currentLevel.timingWindows.good,
    label: selectedNode ? `TARGET: ${selectedNode.id}` : "MASTER CHRONOGRAPH",
  });

  // Phase 7 selectable vacuum-tube relay nodes with Phase 9 thermal glow
  renderRelayNodes(ctx, relaySystem, clock);

  // Phase 17 tungsten sparks & anode steam particles
  particles.render(ctx);

  // Phase 10 lightweight animated callouts and pulse rings
  feedbackEffects.render(ctx);

  // Level 1 guided instruction banner
  renderGuideBanner(ctx, currentLevel, syncSnap.syncedCount, syncSnap.totalNodes, state.mode === GAME_STATES.PLAYING);

  // Compact footer controls legend
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '400 12px "Cascadia Mono", "Consolas", monospace';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText(
    `${currentLevel.code} ${currentLevel.name.toUpperCase()}  •  Click / 1–${currentLevel.nodes.length} / Tab: select  •  ←/→: phase  •  Space / Click selected: SYNC  •  R: restart`,
    cx,
    h - 27
  );
  ctx.restore();

  // Phase 10 sports HUD, thermal warning gauge, feedback banner & WIN/LOSE overlay
  renderSportsHud(ctx, {
    syncSnap,
    thermalSnap: thermSnap,
    stateMode: state.mode,
    clockElapsed: clock.elapsed,
    notice: lastNotice,
    selectedNode,
    bpm: clock.bpm,
    time: t,
  });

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

  // Subtle level-load transition flash
  if (fxState && fxState.flash > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(255, 224, 150, ${(fxState.flash * 0.22).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  ctx.restore();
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

  const state = createGameState(GAME_STATES.MENU);
  const audio = createAudioEngine({ muted: state.muted });
  const progress = createProgressStore();
  const backdrop = createLabBackdrop();
  let currentLevel = normalizeLevel(LEVEL_1);
  const beatClock = createBeatClock({
    bpm: currentLevel.bpm,
    beatsPerMeasure: currentLevel.beatsPerMeasure,
    exactWindow: currentLevel.timingWindows.exact,
    goodWindow: currentLevel.timingWindows.good,
  });
  let relaySystem = createRelaySystem(currentLevel);
  let syncEngine = createSyncEngine({
    moveBudget: currentLevel.moveBudget,
    exactWindow: currentLevel.timingWindows.exact,
    goodWindow: currentLevel.timingWindows.good,
    enforceThermal: true,
    criticalHeat: currentLevel.thermal.critical,
    maxRepositions: currentLevel.repositioning.maxMoves,
    repositionMoveCost: currentLevel.repositioning.moveCost,
  });
  let thermalSystem = createThermalSystem(currentLevel.thermal);
  const feedbackEffects = createFeedbackEffects();
  const particles = createParticleSystem();
  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const fxState = { shake: 0, flash: 0, steamTimer: 0 };
  const overlayEl = document.getElementById("ui-overlay");
  const srAnnouncer = document.getElementById("sr-announcer");
  const announce = (msg) => {
    if (srAnnouncer && msg) srAnnouncer.textContent = msg;
  };
  let lastNotice = null;
  let metrics = configureCanvas(canvas, ctx, state);

  state.session.levelId = currentLevel.id;
  syncSessionToState(state, syncEngine.getSnapshot(relaySystem.nodes));

  function syncUi() {
    ui.render({
      mode: state.mode,
      level: currentLevel,
      levels: LEVELS,
      syncSnap: syncEngine.getSnapshot(relaySystem.nodes),
      thermalSnap: thermalSystem.getSnapshot(relaySystem.nodes),
      elapsed: state.session.elapsed,
      muted: state.muted,
      progress,
    });
  }

  state.subscribe(({ to }) => {
    const paused = to === GAME_STATES.PAUSED || to === GAME_STATES.MENU || to === GAME_STATES.LEVEL_SELECT;
    beatClock.setPaused(paused);
    thermalSystem.setPaused(paused);
    if (to === GAME_STATES.WIN) {
      audio.playWin();
      announce(`Level ${currentLevel.id} complete. Score ${syncEngine.getSnapshot(relaySystem.nodes).score}.`);
      progress.recordWin(
        currentLevel,
        syncEngine.getSnapshot(relaySystem.nodes),
        thermalSystem.getSnapshot(relaySystem.nodes),
        state.session.elapsed
      );
    } else if (to === GAME_STATES.LOSE) {
      audio.playLose();
      announce(`Level ${currentLevel.id} failed. ${state.session.loseReason === "THERMAL_MELTDOWN" ? "Thermal meltdown." : "Out of moves."}`);
    } else if (to === GAME_STATES.PAUSED) {
      announce("Game paused.");
    }
    syncUi();
  });

  function loadLevel(rawLevel) {
    currentLevel = normalizeLevel(rawLevel);
    relaySystem = createRelaySystem(currentLevel);
    syncEngine = createSyncEngine({
      moveBudget: currentLevel.moveBudget,
      exactWindow: currentLevel.timingWindows.exact,
      goodWindow: currentLevel.timingWindows.good,
      enforceThermal: true,
      criticalHeat: currentLevel.thermal.critical,
      maxRepositions: currentLevel.repositioning.maxMoves,
      repositionMoveCost: currentLevel.repositioning.moveCost,
    });
    thermalSystem = createThermalSystem(currentLevel.thermal);
    feedbackEffects.clear();
    particles.clear();
    fxState.shake = 0;
    fxState.flash = reducedMotion ? 0 : 0.85;
    beatClock.reset(currentLevel.bpm);
    lastNotice = null;
    state.resetSession(currentLevel.id);
    syncSessionToState(state, syncEngine.getSnapshot(relaySystem.nodes));
    state.transition(GAME_STATES.PLAYING);
    ui.invalidate();
    syncUi();
    announce(`Loaded ${currentLevel.code} ${currentLevel.name}. ${currentLevel.moveBudget} moves, ${currentLevel.bpm} BPM.`);
    canvas.focus({ preventScroll: true });
  }

  function restartRound() {
    loadLevel(currentLevel);
  }

  const ui = createUiController(overlayEl, {
    onPlay: () => loadLevel(LEVEL_1),
    onRestart: () => restartRound(),
    onResume: () => state.transition(GAME_STATES.PLAYING),
    onPause: () => {
      if (state.mode === GAME_STATES.PLAYING) state.transition(GAME_STATES.PAUSED);
    },
    onNextLevel: (next) => loadLevel(next),
    onSelectLevel: (lvl) => loadLevel(lvl),
    onOpenLevelSelect: () => state.transition(GAME_STATES.LEVEL_SELECT),
    onOpenMenu: () => state.transition(GAME_STATES.MENU),
    onRefresh: () => syncUi(),
    onToggleMute: () => {
      state.muted = audio.toggleMute();
      syncUi();
    },
  });
  syncUi();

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
        audio.playOverheat();
        feedbackEffects.spawnCallout(node.x, node.y - node.radius - 14, "OVERHEAT LOCK", PALETTE.heatDanger);
        feedbackEffects.spawnRing(node.x, node.y, PALETTE.heatDanger, node.radius, node.radius + 36, 0.45);
      }
      return;
    }

    const result = syncEngine.attemptSync(node, beatClock.getSnapshot(), relaySystem.nodes);
    if (!result.ok) return;
    audio.playSync(result.label);
    announce(`${node.id} ${result.label}${result.refunded ? ", move refunded" : ""}. ${result.movesLeft} moves remaining.`);

    thermalSystem.applySyncOutcome(node, result);
    const snap = syncEngine.getSnapshot(relaySystem.nodes);
    const thermSnap = thermalSystem.getSnapshot(relaySystem.nodes);
    syncSessionToState(state, snap);
    state.session.peakHeat = thermSnap.peakHeat;
    relaySystem.update(beatClock.getSnapshot());

    const fxColor =
      result.label === "PERFECT"
        ? PALETTE.syncOk
        : result.label === "GOOD"
          ? PALETTE.amberGlow
          : PALETTE.heatDanger;
    const fxText = result.refunded
      ? `${result.label}! +1 MOVE`
      : result.locked
        ? `${result.label} LOCK`
        : `${result.label} +HEAT`;
    feedbackEffects.spawnCallout(node.x, node.y - node.radius - 16, fxText, fxColor);
    feedbackEffects.spawnRing(node.x, node.y, fxColor, node.radius * 0.85, node.radius + 48, 0.55);
    if (!reducedMotion) {
      particles.spawnBurst(node.x, node.y, fxColor, result.label === "PERFECT" ? 16 : 9, result.label === "PERFECT" ? 135 : 95);
      if (result.grade === "MISS") fxState.shake = 5.5;
      else if (result.label === "PERFECT") fxState.shake = 2.0;
    }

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
    onPointerDown(ev) {
      audio.unlock();
      if (state.mode !== GAME_STATES.PLAYING) return;
      if (currentLevel.repositioning.enabled) {
        const repoGate = syncEngine.canReposition();
        const hit = relaySystem.hitTest(ev.x, ev.y);
        if (hit && hit.draggable && !hit.synced && !repoGate.allowed) {
          relaySystem.selectById(hit.id);
          lastNotice = {
            text:
              repoGate.reason === "REPOSITION_LIMIT"
                ? "REPOSITION LIMIT REACHED — SYNC REMAINING RELAYS"
                : "NOT ENOUGH MOVES TO REPOSITION",
            color: PALETTE.heatWarm,
            expiresAt: beatClock.getSnapshot().elapsed + 2.0,
          };
          return;
        }
        const res = relaySystem.startDrag(ev.x, ev.y);
        if (!res.ok && res.reason === "FIXED_NODE" && res.nodeId) {
          lastNotice = {
            text: `${res.nodeId}: ANCHORED RELAY — DRAG MOVABLE ✥ NODES`,
            color: PALETTE.brassBright,
            expiresAt: beatClock.getSnapshot().elapsed + 1.8,
          };
        }
      }
    },
    onPointerMove(ev) {
      if (relaySystem.getDraggingId()) {
        relaySystem.dragTo(ev.x, ev.y);
      } else {
        relaySystem.updateHover(ev.x, ev.y);
      }
    },
    onPointerUp() {
      const done = relaySystem.endDrag();
      if (done.ok && done.moved) {
        const repoRes = syncEngine.consumeReposition(relaySystem.nodes);
        if (repoRes.ok) {
          syncSessionToState(state, syncEngine.getSnapshot(relaySystem.nodes));
        }
        const movedNode = relaySystem.getNode(done.nodeId);
        if (movedNode) {
          const inCool = currentLevel.zones.some(
            (z) => z.type === "cooling" && Math.hypot(movedNode.x - z.x, movedNode.y - z.y) <= z.radius
          );
          const inHeat = currentLevel.zones.some(
            (z) => z.type === "heat" && Math.hypot(movedNode.x - z.x, movedNode.y - z.y) <= z.radius
          );
          audio.playPlace(inCool);
          const repoTag =
            repoRes.ok && repoRes.repositionsLeft !== null
              ? ` (${repoRes.repositionsLeft} LEFT)`
              : "";
          feedbackEffects.spawnCallout(
            movedNode.x,
            movedNode.y - movedNode.radius - 14,
            inCool
              ? `COOLING ACTIVE${repoTag}`
              : inHeat
                ? `HEAT HAZARD!${repoTag}`
                : `REPOSITIONED${repoTag}`,
            inCool ? PALETTE.cyanGlow : inHeat ? PALETTE.heatDanger : PALETTE.amberGlow,
            1.2
          );
        }
        if (repoRes.status === ROUND_STATUS.LOST) {
          state.transition(GAME_STATES.LOSE, { loseReason: repoRes.loseReason });
        }
      }
    },
    onClick(ev) {
      if (state.mode !== GAME_STATES.PLAYING) return;
      const hit = relaySystem.hitTest(ev.x, ev.y);
      if (!hit) return;
      if (hit.id === relaySystem.getSelectedId() && !hit.synced) {
        triggerSync();
      } else {
        relaySystem.selectById(hit.id);
        audio.playSelect();
      }
    },
    onAction(action) {
      audio.unlock();
      if (action === "debug") {
        state.toggleDebug();
      } else if (action === "mute") {
        state.muted = audio.toggleMute();
        syncUi();
      } else if (action === "restart") {
        if (state.mode === GAME_STATES.PLAYING || state.mode === GAME_STATES.PAUSED || state.mode === GAME_STATES.WIN || state.mode === GAME_STATES.LOSE) {
          restartRound();
        }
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
        if (ui.closeHelp()) {
          syncUi();
        } else if (state.mode === GAME_STATES.PLAYING) {
          state.transition(GAME_STATES.PAUSED);
        } else if (state.mode === GAME_STATES.PAUSED) {
          state.transition(GAME_STATES.PLAYING);
        } else if (state.mode === GAME_STATES.LEVEL_SELECT) {
          state.transition(GAME_STATES.MENU);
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
        const beatRes = beatClock.update(dt);
        if (state.mode === GAME_STATES.PLAYING && beatRes.crossedBeat) {
          audio.playBeatTick(beatRes.beatIndex % currentLevel.beatsPerMeasure === 0);
        }
        const thermSnap = thermalSystem.update(relaySystem.nodes, dt, {
          active: state.mode === GAME_STATES.PLAYING,
          selectedId: relaySystem.getSelectedId(),
          zones: currentLevel.zones,
        });
        state.session.peakHeat = thermSnap.peakHeat;
        if (state.mode === GAME_STATES.PLAYING && thermSnap.meltdown) {
          state.transition(GAME_STATES.LOSE, { loseReason: "THERMAL_MELTDOWN" });
        }
        relaySystem.update(beatClock.getSnapshot());
        feedbackEffects.update(dt);
        particles.update(dt);
        fxState.shake = Math.max(0, fxState.shake - dt * 20);
        fxState.flash = Math.max(0, fxState.flash - dt * 2.4);
        if (state.mode === GAME_STATES.PLAYING && !reducedMotion) {
          fxState.steamTimer += dt;
          if (fxState.steamTimer >= 0.22) {
            fxState.steamTimer = 0;
            for (const n of relaySystem.nodes) {
              if (!n.synced && n.heat >= 60) {
                particles.spawnSteam(n.x, n.y, n.heat / 100);
              }
            }
          }
        }
        backdrop.update(dt, state.runtime.elapsedTotal);
      }
      if (state.mode === GAME_STATES.PLAYING) {
        state.session.elapsed += dt;
      }
    },
    onRender() {
      renderEngineFrame(ctx, state, backdrop, input, beatClock, relaySystem, syncEngine, thermalSystem, feedbackEffects, particles, lastNotice, currentLevel, fxState);
    },
    onFpsUpdate(fps) {
      state.runtime.fps = fps;
    },
  });

  const handleResize = () => {
    metrics = configureCanvas(canvas, ctx, state);
    renderEngineFrame(ctx, state, backdrop, input, beatClock, relaySystem, syncEngine, thermalSystem, feedbackEffects, particles, lastNotice, currentLevel, fxState);
  };

  canvas.addEventListener("wheel", handleWheel, { passive: false });
  window.addEventListener("resize", handleResize, { passive: true });
  window.addEventListener("beforeunload", () => {
    canvas.removeEventListener("wheel", handleWheel);
    input.destroy();
    audio.destroy();
  }, { once: true });

  renderEngineFrame(ctx, state, backdrop, input, beatClock, relaySystem, syncEngine, thermalSystem, feedbackEffects, particles, lastNotice, currentLevel, fxState);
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
    get relaySystem() { return relaySystem; },
    get syncEngine() { return syncEngine; },
    get thermalSystem() { return thermalSystem; },
    get currentLevel() { return currentLevel; },
    loadLevel,
    loadLevelById: (id) => loadLevel(getLevelById(id)),
    levels: LEVELS,
    progress,
    ui,
    audio,
    triggerSync,
    restartRound,
    getSnapshot: () => ({
      ...state.getSnapshot(),
      level: { id: currentLevel.id, code: currentLevel.code, name: currentLevel.name, bpm: currentLevel.bpm },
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
