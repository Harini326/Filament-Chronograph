/**
 * Filament Chronograph (G0724)
 * Reusable relay node entities, conduit link graph, deterministic beat pulses,
 * hit-testing selection, and canvas rendering (cleanly separated).
 */

import { PALETTE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from "../core/constants.js";
import {
  circlesOverlap,
  clampToBounds,
  pickTopCircle,
} from "../core/geometry.js";
import { wrapPhase } from "../engine/beatClock.js";
import { MASTER_EXCLUSION, PLAYFIELD_BOUNDS } from "../levels/levelSchema.js";
import { computeWindowArc, phaseToAngle } from "./chronograph.js";

export const NODE_STATES = Object.freeze({
  IDLE: "idle",
  HOVER: "hover",
  SELECTED: "selected",
  SYNCED: "synced",
  OVERHEAT: "overheat",
});

export const DEFAULT_RELAY_LAYOUT = Object.freeze({
  nodes: Object.freeze([
    Object.freeze({
      id: "RELAY-A",
      label: "A1",
      x: 290,
      y: 264,
      radius: 38,
      targetPhase: 0.0,
      phaseOffset: 0.0,
      draggable: false,
    }),
    Object.freeze({
      id: "RELAY-B",
      label: "B2",
      x: 290,
      y: 454,
      radius: 38,
      targetPhase: 0.25,
      phaseOffset: 0.12,
      draggable: false,
    }),
    Object.freeze({
      id: "RELAY-C",
      label: "C3",
      x: 990,
      y: 356,
      radius: 38,
      targetPhase: 0.5,
      phaseOffset: 0.25,
      draggable: false,
    }),
  ]),
  connections: Object.freeze([
    Object.freeze({ from: "RELAY-A", to: "RELAY-B" }),
    Object.freeze({ from: "RELAY-A", to: "MASTER" }),
    Object.freeze({ from: "RELAY-B", to: "MASTER" }),
    Object.freeze({ from: "MASTER", to: "RELAY-C" }),
  ]),
});

export function createRelayNode(config = {}, index = 0) {
  const x = Number(config.x);
  const y = Number(config.y);
  const radius = Number(config.radius ?? 36);

  if (!Number.isFinite(x) || x < 0 || x > VIRTUAL_WIDTH) {
    throw new RangeError(`Invalid relay node x position: ${config.x}`);
  }
  if (!Number.isFinite(y) || y < 0 || y > VIRTUAL_HEIGHT) {
    throw new RangeError(`Invalid relay node y position: ${config.y}`);
  }
  if (!Number.isFinite(radius) || radius < 12 || radius > 120) {
    throw new RangeError(`Invalid relay node radius: ${config.radius}`);
  }

  const id = typeof config.id === "string" && config.id.trim().length > 0
    ? config.id.trim()
    : `RELAY-${index + 1}`;

  return {
    id,
    label: config.label ?? id,
    x,
    y,
    radius,
    hitRadius: config.hitRadius ?? radius + 10,
    targetPhase: wrapPhase(config.targetPhase ?? 0),
    phaseOffset: wrapPhase(config.phaseOffset ?? 0),
    currentPhase: wrapPhase(config.currentPhase ?? 0),
    synced: Boolean(config.synced),
    heat: Math.max(0, Math.min(100, Number(config.heat ?? 0))),
    draggable: Boolean(config.draggable),
    state: config.synced ? NODE_STATES.SYNCED : NODE_STATES.IDLE,
  };
}

export function buildConnections(rawConnections, nodes) {
  const validIds = new Set(nodes.map((n) => n.id));
  validIds.add("MASTER");

  const seen = new Set();
  const list = [];

  for (const conn of rawConnections ?? []) {
    const from = conn.from;
    const to = conn.to;
    if (!from || !to || from === to) continue;
    if (!validIds.has(from) || !validIds.has(to)) continue;
    const key = from < to ? `${from}::${to}` : `${to}::${from}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({
      id: `${from}->${to}`,
      from,
      to,
      pulseOffset: Number(conn.pulseOffset ?? list.length * 0.23) % 1,
    });
  }

  return list;
}

export function computeConduitPulse(ax, ay, bx, by, beatPhase, offset = 0) {
  const t = wrapPhase(beatPhase + offset);
  return {
    t,
    x: ax + (bx - ax) * t,
    y: ay + (by - ay) * t,
  };
}

export function createRelaySystem(layout = DEFAULT_RELAY_LAYOUT, masterAnchor = { x: 640, y: 347 }) {
  const nodes = (layout.nodes ?? []).map((cfg, idx) => createRelayNode(cfg, idx));
  const seenIds = new Set();
  for (const node of nodes) {
    if (seenIds.has(node.id)) {
      throw new Error(`Duplicate relay node id: ${node.id}`);
    }
    seenIds.add(node.id);
  }

  const connections = buildConnections(layout.connections, nodes);
  const initialState = new Map(
    nodes.map((n) => [n.id, { x: n.x, y: n.y, phaseOffset: n.phaseOffset }])
  );
  let selectedId = nodes[0]?.id ?? null;
  let hoveredId = null;
  let draggingId = null;
  let dragStartPos = null;
  let dragOffset = { x: 0, y: 0 };
  let dragBlocked = false;

  function canPlaceNode(node, x, y, bounds = PLAYFIELD_BOUNDS) {
    const clamped = clampToBounds(x, y, bounds, node.radius);
    const candidate = { x: clamped.x, y: clamped.y, radius: node.radius };

    // Prevent overlapping the master chronograph dial
    if (circlesOverlap(candidate, MASTER_EXCLUSION, 14)) {
      return { ok: false, reason: "MASTER_COLLISION", x: clamped.x, y: clamped.y };
    }

    // Prevent overlapping any other relay node
    for (const other of nodes) {
      if (other.id === node.id) continue;
      if (circlesOverlap(candidate, other, 18)) {
        return { ok: false, reason: "NODE_OVERLAP", x: clamped.x, y: clamped.y };
      }
    }

    return { ok: true, reason: null, x: clamped.x, y: clamped.y };
  }

  function resolveEndpoint(id) {
    if (id === "MASTER") return masterAnchor;
    return nodes.find((n) => n.id === id) ?? null;
  }

  function refreshStates() {
    for (const node of nodes) {
      if (node.heat >= 85) {
        node.state = NODE_STATES.OVERHEAT;
      } else if (node.synced) {
        node.state = NODE_STATES.SYNCED;
      } else if (node.id === selectedId) {
        node.state = NODE_STATES.SELECTED;
      } else if (node.id === hoveredId) {
        node.state = NODE_STATES.HOVER;
      } else {
        node.state = NODE_STATES.IDLE;
      }
    }
  }

  refreshStates();

  return {
    nodes,
    connections,
    resolveEndpoint,

    update(clockSnapshot) {
      const masterPhase = clockSnapshot?.phase ?? 0;
      for (const node of nodes) {
        node.currentPhase = node.synced
          ? node.targetPhase
          : wrapPhase(masterPhase + node.phaseOffset);
      }
      refreshStates();
    },

    hitTest(px, py) {
      return pickTopCircle(px, py, nodes);
    },

    updateHover(px, py) {
      const hit = pickTopCircle(px, py, nodes);
      hoveredId = hit?.id ?? null;
      refreshStates();
      return hit;
    },

    selectAt(px, py) {
      const hit = pickTopCircle(px, py, nodes);
      if (hit) {
        selectedId = hit.id;
        refreshStates();
      }
      return hit;
    },

    selectById(id) {
      const exists = nodes.some((n) => n.id === id);
      if (!exists) return false;
      selectedId = id;
      refreshStates();
      return true;
    },

    selectByIndex(index) {
      if (index < 0 || index >= nodes.length) return false;
      selectedId = nodes[index].id;
      refreshStates();
      return true;
    },

    cycleSelection(direction = 1) {
      if (nodes.length === 0) return null;
      const cur = Math.max(0, nodes.findIndex((n) => n.id === selectedId));
      const next = (cur + direction + nodes.length) % nodes.length;
      selectedId = nodes[next].id;
      refreshStates();
      return nodes[next];
    },

    getNode(id) {
      return nodes.find((n) => n.id === id) ?? null;
    },

    getSelectedNode() {
      return nodes.find((n) => n.id === selectedId) ?? null;
    },

    getHoveredId: () => hoveredId,
    getSelectedId: () => selectedId,
    getDraggingId: () => draggingId,
    isDragBlocked: () => dragBlocked,

    repositionNode(id, targetX, targetY, bounds = PLAYFIELD_BOUNDS) {
      const node = nodes.find((n) => n.id === id);
      if (!node) return { ok: false, reason: "NO_NODE" };
      if (!node.draggable) return { ok: false, reason: "FIXED_NODE" };
      if (node.synced) return { ok: false, reason: "NODE_LOCKED" };

      const check = canPlaceNode(node, targetX, targetY, bounds);
      if (!check.ok) {
        dragBlocked = true;
        return check;
      }
      dragBlocked = false;
      node.x = check.x;
      node.y = check.y;
      return { ok: true, reason: null, x: node.x, y: node.y, nodeId: node.id };
    },

    startDrag(px, py) {
      const hit = pickTopCircle(px, py, nodes);
      if (!hit) return { ok: false, reason: "NO_HIT" };
      selectedId = hit.id;
      refreshStates();
      if (!hit.draggable) return { ok: false, reason: "FIXED_NODE", nodeId: hit.id };
      if (hit.synced) return { ok: false, reason: "NODE_LOCKED", nodeId: hit.id };

      draggingId = hit.id;
      dragStartPos = { x: hit.x, y: hit.y };
      dragOffset = { x: hit.x - px, y: hit.y - py };
      dragBlocked = false;
      return { ok: true, nodeId: hit.id };
    },

    dragTo(px, py, bounds = PLAYFIELD_BOUNDS) {
      if (!draggingId) return { ok: false, reason: "NOT_DRAGGING" };
      return this.repositionNode(draggingId, px + dragOffset.x, py + dragOffset.y, bounds);
    },

    endDrag() {
      if (!draggingId) return { ok: false, moved: false };
      const node = nodes.find((n) => n.id === draggingId);
      const id = draggingId;
      const start = dragStartPos;
      const moved = Boolean(
        node && start && Math.hypot(node.x - start.x, node.y - start.y) >= 8
      );
      draggingId = null;
      dragStartPos = null;
      dragBlocked = false;
      return { ok: true, nodeId: id, moved, x: node?.x ?? 0, y: node?.y ?? 0 };
    },

    resetNodes() {
      for (const node of nodes) {
        const init = initialState.get(node.id);
        node.synced = false;
        node.heat = 0;
        node.zoneStatus = "neutral";
        if (init) {
          node.x = init.x;
          node.y = init.y;
          node.phaseOffset = init.phaseOffset;
        }
        node.currentPhase = node.phaseOffset;
      }
      draggingId = null;
      dragStartPos = null;
      dragBlocked = false;
      selectedId = nodes[0]?.id ?? null;
      refreshStates();
    },

    selectNextUnsynced() {
      const next = nodes.find((n) => !n.synced);
      if (!next) return null;
      selectedId = next.id;
      refreshStates();
      return next;
    },

    getSnapshot() {
      return {
        selectedId,
        hoveredId,
        nodes: nodes.map((n) => ({ ...n })),
        connections: connections.map((c) => ({ ...c })),
      };
    },
  };
}

export function renderConduits(ctx, system, clockSnapshot) {
  const beatPhase = clockSnapshot?.phase ?? 0;
  const selectedId = system.getSelectedId();
  const hoveredId = system.getHoveredId();

  ctx.save();
  for (const conn of system.connections) {
    const a = system.resolveEndpoint(conn.from);
    const b = system.resolveEndpoint(conn.to);
    if (!a || !b) continue;

    const highlighted =
      conn.from === selectedId ||
      conn.to === selectedId ||
      conn.from === hoveredId ||
      conn.to === hoveredId;

    const bothSynced =
      (conn.from === "MASTER" || a.synced) && (conn.to === "MASTER" || b.synced);

    // Metallic conduit outer casing
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = "rgba(18, 26, 36, 0.9)";
    ctx.lineWidth = highlighted ? 10 : 8;
    ctx.lineCap = "round";
    ctx.stroke();

    // Brass edge guide
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = highlighted
      ? "rgba(207, 165, 91, 0.52)"
      : "rgba(142, 108, 50, 0.28)";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Inner glowing signal line
    const lineColor = bothSynced
      ? PALETTE.syncOk
      : highlighted
        ? PALETTE.amberGlow
        : "rgba(56, 232, 255, 0.42)";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = highlighted ? 2.2 : 1.5;
    ctx.stroke();

    // Deterministic energy pulse beads traveling along the conduit
    for (let p = 0; p < 2; p += 1) {
      const pulse = computeConduitPulse(
        a.x,
        a.y,
        b.x,
        b.y,
        beatPhase,
        conn.pulseOffset + p * 0.5
      );
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, highlighted ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = bothSynced
        ? PALETTE.syncOk
        : highlighted
          ? PALETTE.amberCore
          : PALETTE.cyanGlow;
      ctx.shadowColor = bothSynced
        ? PALETTE.syncOk
        : highlighted
          ? PALETTE.amberGlow
          : PALETTE.cyanGlow;
      ctx.shadowBlur = highlighted ? 12 : 7;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  ctx.restore();
}

export function renderLabZones(ctx, zones = [], time = 0) {
  if (!Array.isArray(zones) || zones.length === 0) return;
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.1);

  ctx.save();
  for (const z of zones) {
    const isCooling = z.type === "cooling";
    const rgb = isCooling ? "56, 232, 255" : "255, 84, 56";
    const color = isCooling ? PALETTE.cyanGlow : PALETTE.heatDanger;
    const r = Number(z.radius ?? 60);

    const grad = ctx.createRadialGradient(z.x, z.y, 8, z.x, z.y, r);
    grad.addColorStop(0, `rgba(${rgb}, ${(0.18 + pulse * 0.08).toFixed(3)})`);
    grad.addColorStop(0.75, `rgba(${rgb}, 0.07)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(z.x, z.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(z.x, z.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${rgb}, ${(0.42 + pulse * 0.25).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '700 9px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = color;
    ctx.fillText(z.label ?? (isCooling ? "CRYO VENT" : "HEAT ZONE"), z.x, z.y - r + 13);
    ctx.font = '600 8px "Cascadia Mono", "Consolas", monospace';
    ctx.fillStyle = "rgba(220, 240, 255, 0.72)";
    ctx.fillText(isCooling ? "COOLING PAD" : "THERMAL HAZARD", z.x, z.y + r - 12);
  }
  ctx.restore();
}

export function renderRelayNodes(ctx, system, clockSnapshot) {
  const pulse = clockSnapshot?.pulse ?? 0;
  const selectedId = system.getSelectedId();
  const hoveredId = system.getHoveredId();
  const draggingId = system.getDraggingId?.() ?? null;
  const dragBlocked = system.isDragBlocked?.() ?? false;

  ctx.save();
  for (const node of system.nodes) {
    const isSelected = node.id === selectedId;
    const isHovered = node.id === hoveredId;
    const isDragging = node.id === draggingId;
    const r = node.radius;

    // Selection / hover / drag outer halo ring
    if (isSelected || isHovered || isDragging) {
      const ringColor = isDragging && dragBlocked
        ? PALETTE.heatDanger
        : isDragging
          ? PALETTE.cyanCore
          : isSelected
            ? PALETTE.amberGlow
            : "rgba(56, 232, 255, 0.72)";
      ctx.beginPath();
      ctx.arc(node.x, node.y, r + (isDragging ? 14 : 11), 0, Math.PI * 2);
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = isDragging ? 2.8 : isSelected ? 2.2 : 1.6;
      ctx.setLineDash(isSelected || isDragging ? [] : [5, 5]);
      ctx.shadowColor = ringColor;
      ctx.shadowBlur = isDragging ? 18 : 12;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
    }

    // Visual distinction: movable rail grip ticks vs fixed brass anchor bolts
    if (node.draggable && !node.synced) {
      ctx.fillStyle = node.zoneStatus === "cooling" ? PALETTE.cyanGlow : "rgba(56, 232, 255, 0.75)";
      const d = r + 7;
      for (const [dx, dy] of [[0, -d], [d, 0], [0, d], [-d, 0]]) {
        ctx.beginPath();
        ctx.moveTo(node.x + dx, node.y + dy - 4);
        ctx.lineTo(node.x + dx + 4, node.y + dy);
        ctx.lineTo(node.x + dx, node.y + dy + 4);
        ctx.lineTo(node.x + dx - 4, node.y + dy);
        ctx.closePath();
        ctx.fill();
      }
    } else if (!node.draggable) {
      const d = (r + 4) * 0.72;
      ctx.fillStyle = PALETTE.brassBright;
      for (const [bx, by] of [[-d, -d], [d, -d], [d, d], [-d, d]]) {
        ctx.beginPath();
        ctx.arc(node.x + bx, node.y + by, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Brass mounting socket base
    const baseGrad = ctx.createRadialGradient(node.x - 6, node.y - 6, 4, node.x, node.y, r + 2);
    baseGrad.addColorStop(0, "#755829");
    baseGrad.addColorStop(0.65, "#4c3b20");
    baseGrad.addColorStop(1, "#1f180c");
    ctx.beginPath();
    ctx.arc(node.x, node.y, r + 2, 0, Math.PI * 2);
    ctx.fillStyle = baseGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(0, 0, 0, 0.72)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Recessed vacuum tube glass chamber
    const chamberGrad = ctx.createRadialGradient(node.x, node.y - 4, 2, node.x, node.y, r - 4);
    chamberGrad.addColorStop(0, "#1c2838");
    chamberGrad.addColorStop(0.7, "#0d141d");
    chamberGrad.addColorStop(1, "#06090d");
    ctx.beginPath();
    ctx.arc(node.x, node.y, r - 5, 0, Math.PI * 2);
    ctx.fillStyle = chamberGrad;
    ctx.fill();

    // Target phase arc (amber window indicator) + live alignment highlight
    const rawDiff = Math.abs(node.currentPhase - node.targetPhase);
    const wrappedDiff = rawDiff > 0.5 ? 1 - rawDiff : rawDiff;
    const inExactWindow = !node.synced && wrappedDiff <= 0.065;
    const arc = computeWindowArc(node.targetPhase, 0.065);
    ctx.beginPath();
    ctx.arc(node.x, node.y, r - 2, arc.startAngle, arc.endAngle);
    ctx.strokeStyle = node.synced
      ? PALETTE.syncOk
      : inExactWindow
        ? PALETTE.amberCore
        : PALETTE.amberGlow;
    ctx.lineWidth = inExactWindow ? 5 : 3.5;
    ctx.lineCap = "round";
    if (inExactWindow) {
      ctx.shadowColor = PALETTE.amberGlow;
      ctx.shadowBlur = 12;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Current node sweep dot locked to beat clock + offset
    const needleAngle = phaseToAngle(node.currentPhase);
    const dotX = node.x + Math.cos(needleAngle) * (r - 11);
    const dotY = node.y + Math.sin(needleAngle) * (r - 11);
    ctx.beginPath();
    ctx.arc(dotX, dotY, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = node.synced ? PALETTE.syncOk : PALETTE.cyanCore;
    ctx.shadowColor = node.synced ? PALETTE.syncOk : PALETTE.cyanGlow;
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Glowing filament core (shifts amber/cyan -> warm orange -> crimson with heat)
    const heat = Math.max(0, Math.min(100, Number(node.heat ?? 0)));
    const isCritical = heat >= 85;
    const isWarm = heat >= 65;
    const filamentColor =
      isCritical || node.state === NODE_STATES.OVERHEAT
        ? PALETTE.heatDanger
        : isWarm
          ? PALETTE.heatWarm
          : node.synced
            ? PALETTE.syncOk
            : isSelected
              ? PALETTE.amberGlow
              : PALETTE.cyanGlow;
    const coreRadius = 6.5 + pulse * 1.6 + (isCritical ? 1.8 : 0);
    ctx.beginPath();
    ctx.arc(node.x, node.y, coreRadius, 0, Math.PI * 2);
    ctx.fillStyle = filamentColor;
    ctx.shadowColor = filamentColor;
    ctx.shadowBlur = isCritical ? 20 : isSelected ? 16 : 10;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Outer glass anode thermal gauge arc when heated
    if (heat > 2 && !node.synced) {
      const heatRatio = heat / 100;
      const start = Math.PI * 0.5 - heatRatio * Math.PI;
      const end = Math.PI * 0.5 + heatRatio * Math.PI;
      ctx.beginPath();
      ctx.arc(node.x, node.y, r + 6, start, end);
      ctx.strokeStyle = isCritical
        ? PALETTE.heatDanger
        : isWarm
          ? PALETTE.heatWarm
          : "rgba(255, 179, 71, 0.55)";
      ctx.lineWidth = isCritical ? 3.2 : 2.2;
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // Subtle glass specular arc
    ctx.beginPath();
    ctx.arc(node.x, node.y, r - 8, Math.PI * 1.15, Math.PI * 1.78);
    ctx.strokeStyle = "rgba(225, 245, 255, 0.18)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.stroke();

    // Stable ID label plate beneath node (+ compact status & thermal indicator)
    ctx.font = '600 11px "Cascadia Mono", "Consolas", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const labelText = node.synced
      ? `${node.id} ✓`
      : isCritical
        ? `${node.id} CRIT`
        : node.draggable
          ? `${node.id} ✥`
          : `${node.id}`;
    ctx.fillStyle = node.synced
      ? PALETTE.syncOk
      : isCritical
        ? PALETTE.heatDanger
        : isWarm
          ? PALETTE.heatWarm
          : isSelected
            ? PALETTE.amberCore
            : PALETTE.textSecondary;
    ctx.fillText(labelText, node.x, node.y + r + 24);
    if (!node.synced && heat >= 15) {
      ctx.font = '600 9px "Cascadia Mono", "Consolas", monospace';
      ctx.fillStyle = isCritical ? PALETTE.heatDanger : isWarm ? PALETTE.heatWarm : PALETTE.textMuted;
      ctx.fillText(`${Math.round(heat)}°`, node.x, node.y + r + 38);
    }
  }
  ctx.restore();
}
