/**
 * Filament Chronograph (G0724)
 * Core puzzle synchronization mechanics, move budget, exact-match refunds,
 * streak/score tracking, and round win/loss detection.
 * Pure simulation module — zero DOM or rendering dependencies.
 */

import { DEFAULT_TIMING_WINDOWS, SYNC_GRADES } from "../core/constants.js";
import {
  TIMING_ACCURACY,
  classifyTiming,
  measurePhaseDeviation,
  wrapPhase,
} from "./beatClock.js";

export const SYNC_LABELS = Object.freeze({
  PERFECT: "PERFECT",
  GOOD: "GOOD",
  EARLY: "EARLY",
  LATE: "LATE",
});

export const ROUND_STATUS = Object.freeze({
  ACTIVE: "active",
  WON: "won",
  LOST: "lost",
});

export function getTimingLabel(timingResult) {
  if (!timingResult) return SYNC_LABELS.LATE;
  if (timingResult.grade === SYNC_GRADES.EXACT) return SYNC_LABELS.PERFECT;
  if (timingResult.grade === SYNC_GRADES.GOOD) return SYNC_LABELS.GOOD;
  return timingResult.accuracy === TIMING_ACCURACY.EARLY
    ? SYNC_LABELS.EARLY
    : SYNC_LABELS.LATE;
}

export function evaluateNodeTiming(
  node,
  masterPhase,
  beatInterval,
  windows = DEFAULT_TIMING_WINDOWS
) {
  const effectivePhase = wrapPhase(masterPhase + (node.phaseOffset ?? 0));
  const deviation = measurePhaseDeviation(effectivePhase, node.targetPhase ?? 0);
  const result = classifyTiming(deviation, beatInterval, windows);
  return {
    ...result,
    effectivePhase,
    targetPhase: wrapPhase(node.targetPhase ?? 0),
    label: getTimingLabel(result),
  };
}

export function createSyncEngine(options = {}) {
  const initialBudget = Math.max(1, Math.floor(Number(options.moveBudget ?? 5)));
  const exactScore = Number(options.exactScore ?? 250);
  const goodScore = Number(options.goodScore ?? 125);
  const streakBonus = Number(options.streakBonus ?? 50);
  const maxRefundsPerNode = Math.max(0, Math.floor(Number(options.maxRefundsPerNode ?? 1)));
  const windows = {
    exact: options.exactWindow ?? DEFAULT_TIMING_WINDOWS.exact,
    good: options.goodWindow ?? DEFAULT_TIMING_WINDOWS.good,
  };
  const maxRepositions =
    options.maxRepositions === null || options.maxRepositions === undefined
      ? null
      : Math.max(0, Math.floor(Number(options.maxRepositions)));
  const repositionMoveCost = Math.max(0, Math.floor(Number(options.repositionMoveCost ?? 0)));

  let moveBudget = initialBudget;
  let movesLeft = initialBudget;
  let movesSpent = 0;
  let repositionsUsed = 0;
  let attempts = 0;
  let exactCount = 0;
  let goodCount = 0;
  let missCount = 0;
  let refundsEarned = 0;
  let score = 0;
  let streak = 0;
  let bestStreak = 0;
  let status = ROUND_STATUS.ACTIVE;
  let loseReason = null;
  let lastResult = null;
  const refundCountByNode = new Map();

  function evaluateEndState(nodes) {
    if (Array.isArray(nodes) && nodes.length > 0 && nodes.every((n) => n.synced)) {
      status = ROUND_STATUS.WON;
      loseReason = null;
      return;
    }
    if (movesLeft <= 0) {
      status = ROUND_STATUS.LOST;
      loseReason = "OUT_OF_MOVES";
    }
  }

  return {
    nudgeNodePhase(node, delta) {
      if (status !== ROUND_STATUS.ACTIVE || !node || node.synced) {
        return { ok: false, reason: "CANNOT_ADJUST" };
      }
      if (!Number.isFinite(delta) || delta === 0) {
        return { ok: false, reason: "INVALID_DELTA" };
      }
      node.phaseOffset = wrapPhase((node.phaseOffset ?? 0) + delta);
      return { ok: true, phaseOffset: node.phaseOffset, nodeId: node.id };
    },

    attemptSync(node, clockSnapshot, allNodes = []) {
      if (status !== ROUND_STATUS.ACTIVE) {
        return { ok: false, reason: "ROUND_ENDED", status };
      }
      if (!node) {
        return { ok: false, reason: "NO_NODE" };
      }
      if (node.synced) {
        return { ok: false, reason: "ALREADY_SYNCED", nodeId: node.id };
      }
      if (options.enforceThermal && Number(node.heat ?? 0) >= Number(options.criticalHeat ?? 85)) {
        return { ok: false, reason: "CRITICAL_HEAT", nodeId: node.id, heat: node.heat };
      }
      if (movesLeft <= 0) {
        status = ROUND_STATUS.LOST;
        loseReason = "OUT_OF_MOVES";
        return { ok: false, reason: "OUT_OF_MOVES", status };
      }

      const masterPhase = clockSnapshot?.phase ?? 0;
      const beatInterval = clockSnapshot?.beatInterval ?? 60 / 84;
      const evalTime = clockSnapshot?.elapsed ?? 0;

      // Deduct 1 move for every synchronization attempt
      movesLeft -= 1;
      movesSpent += 1;
      attempts += 1;

      const timing = evaluateNodeTiming(node, masterPhase, beatInterval, windows);
      let refunded = false;
      let scoreDelta = 0;
      let locked = false;

      if (timing.grade === SYNC_GRADES.EXACT) {
        exactCount += 1;
        locked = true;
        node.synced = true;
        node.currentPhase = node.targetPhase;
        streak += 1;
        bestStreak = Math.max(bestStreak, streak);
        scoreDelta = exactScore + (streak - 1) * streakBonus;
        score += scoreDelta;

        // Anti-exploit refund rule: EXACT refunds 1 spent move, capped per node and by initial budget
        const nodeRefunds = refundCountByNode.get(node.id) ?? 0;
        if (nodeRefunds < maxRefundsPerNode && movesLeft < moveBudget) {
          refunded = true;
          movesLeft += 1;
          refundsEarned += 1;
          refundCountByNode.set(node.id, nodeRefunds + 1);
        }
      } else if (timing.grade === SYNC_GRADES.GOOD) {
        goodCount += 1;
        locked = true;
        node.synced = true;
        node.currentPhase = node.targetPhase;
        streak = 0;
        scoreDelta = goodScore;
        score += scoreDelta;
      } else {
        missCount += 1;
        streak = 0;
      }

      evaluateEndState(allNodes);

      const syncedCount = Array.isArray(allNodes)
        ? allNodes.filter((n) => n.synced).length
        : locked ? 1 : 0;
      const totalNodes = Array.isArray(allNodes) ? allNodes.length : 1;

      lastResult = {
        ok: true,
        nodeId: node.id,
        label: timing.label,
        grade: timing.grade,
        accuracy: timing.accuracy,
        signedMs: timing.signedMs,
        deviationMs: timing.deviationMs,
        locked,
        refunded,
        scoreDelta,
        movesLeft,
        syncedCount,
        totalNodes,
        status,
        loseReason,
        timestamp: evalTime,
      };

      return { ...lastResult };
    },

    canReposition() {
      if (status !== ROUND_STATUS.ACTIVE) {
        return { allowed: false, reason: "ROUND_ENDED" };
      }
      if (maxRepositions !== null && repositionsUsed >= maxRepositions) {
        return { allowed: false, reason: "REPOSITION_LIMIT" };
      }
      if (repositionMoveCost > 0 && movesLeft < repositionMoveCost) {
        return { allowed: false, reason: "INSUFFICIENT_MOVES" };
      }
      return {
        allowed: true,
        reason: null,
        remaining: maxRepositions === null ? null : maxRepositions - repositionsUsed,
        cost: repositionMoveCost,
      };
    },

    consumeReposition(allNodes = []) {
      const gate = this.canReposition();
      if (!gate.allowed) return { ok: false, reason: gate.reason };

      repositionsUsed += 1;
      if (repositionMoveCost > 0) {
        movesLeft = Math.max(0, movesLeft - repositionMoveCost);
        movesSpent += repositionMoveCost;
        evaluateEndState(allNodes);
      }

      return {
        ok: true,
        repositionsUsed,
        repositionsLeft: maxRepositions === null ? null : Math.max(0, maxRepositions - repositionsUsed),
        costPaid: repositionMoveCost,
        movesLeft,
        status,
        loseReason,
      };
    },

    reset(nextOptions = {}) {
      moveBudget = Math.max(1, Math.floor(Number(nextOptions.moveBudget ?? moveBudget)));
      movesLeft = moveBudget;
      movesSpent = 0;
      repositionsUsed = 0;
      attempts = 0;
      exactCount = 0;
      goodCount = 0;
      missCount = 0;
      refundsEarned = 0;
      score = 0;
      streak = 0;
      bestStreak = 0;
      status = ROUND_STATUS.ACTIVE;
      loseReason = null;
      lastResult = null;
      refundCountByNode.clear();
    },

    getWindows() {
      return { ...windows };
    },

    getSnapshot(allNodes = []) {
      const syncedCount = Array.isArray(allNodes)
        ? allNodes.filter((n) => n.synced).length
        : 0;
      const totalNodes = Array.isArray(allNodes) ? allNodes.length : 0;
      return {
        moveBudget,
        movesLeft,
        movesSpent,
        maxRepositions,
        repositionsUsed,
        repositionsLeft: maxRepositions === null ? null : Math.max(0, maxRepositions - repositionsUsed),
        repositionMoveCost,
        attempts,
        exactCount,
        goodCount,
        missCount,
        refundsEarned,
        score,
        streak,
        bestStreak,
        status,
        loseReason,
        syncedCount,
        totalNodes,
        lastResult: lastResult ? { ...lastResult } : null,
      };
    },
  };
}
