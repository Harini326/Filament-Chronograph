/**
 * Filament Chronograph (G0724)
 * Pure geometry, coordinate conversion, hit-testing, and collision helpers.
 */

import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from "./constants.js";

export function screenToVirtual(
  clientX,
  clientY,
  rect,
  virtualWidth = VIRTUAL_WIDTH,
  virtualHeight = VIRTUAL_HEIGHT
) {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0, inside: false };
  }
  const rawX = ((clientX - rect.left) / rect.width) * virtualWidth;
  const rawY = ((clientY - rect.top) / rect.height) * virtualHeight;
  const inside = rawX >= 0 && rawX <= virtualWidth && rawY >= 0 && rawY <= virtualHeight;
  return {
    x: Math.max(0, Math.min(virtualWidth, rawX)),
    y: Math.max(0, Math.min(virtualHeight, rawY)),
    inside,
  };
}

export function distanceSq(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function isPointInCircle(px, py, cx, cy, radius) {
  if (radius < 0) return false;
  return distanceSq(px, py, cx, cy) <= radius * radius;
}

export function isPointInRect(px, py, rect) {
  if (!rect || rect.width < 0 || rect.height < 0) return false;
  return (
    px >= rect.x &&
    px <= rect.x + rect.width &&
    py >= rect.y &&
    py <= rect.y + rect.height
  );
}

export function circlesOverlap(a, b, padding = 0) {
  const minDist = a.radius + b.radius + padding;
  return distanceSq(a.x, a.y, b.x, b.y) < minDist * minDist;
}

export function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function clampToBounds(x, y, bounds, radius = 0) {
  const minX = bounds.x + radius;
  const maxX = bounds.x + bounds.width - radius;
  const minY = bounds.y + radius;
  const maxY = bounds.y + bounds.height - radius;
  return {
    x: maxX >= minX ? Math.max(minX, Math.min(maxX, x)) : (minX + maxX) * 0.5,
    y: maxY >= minY ? Math.max(minY, Math.min(maxY, y)) : (minY + maxY) * 0.5,
  };
}

export function separateCircles(a, b, minGap = 0) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = a.radius + b.radius + minGap;

  if (dist >= minDist) {
    return { ax: a.x, ay: a.y, bx: b.x, by: b.y, collided: false };
  }

  const nx = dist > 1e-6 ? dx / dist : 1;
  const ny = dist > 1e-6 ? dy / dist : 0;
  const overlap = (minDist - dist) * 0.5;

  return {
    ax: a.x - nx * overlap,
    ay: a.y - ny * overlap,
    bx: b.x + nx * overlap,
    by: b.y + ny * overlap,
    collided: true,
  };
}

export function pickTopCircle(px, py, items) {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (isPointInCircle(px, py, item.x, item.y, item.hitRadius ?? item.radius)) {
      return item;
    }
  }
  return null;
}

export function pointToSegmentDistance(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-9) return distance(px, py, ax, ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}
