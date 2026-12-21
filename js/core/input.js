/**
 * Filament Chronograph (G0724)
 * Unified keyboard & pointer input manager with virtual coordinate conversion,
 * duplicate-event suppression, drag tracking, and clean listener teardown.
 */

import { screenToVirtual } from "./geometry.js";

const KEY_ACTION_MAP = Object.freeze({
  " ": "sync",
  Enter: "sync",
  Escape: "pause",
  p: "pause",
  P: "pause",
  r: "restart",
  R: "restart",
  m: "mute",
  M: "mute",
  F3: "debug",
  Tab: "nextNode",
  ArrowLeft: "moveLeft",
  ArrowRight: "moveRight",
  ArrowUp: "moveUp",
  ArrowDown: "moveDown",
  a: "moveLeft",
  A: "moveLeft",
  d: "moveRight",
  D: "moveRight",
  w: "moveUp",
  W: "moveUp",
  s: "moveDown",
  S: "moveDown",
});

export function mapKeyToAction(key, shiftKey = false) {
  if (key === "Tab" && shiftKey) return "prevNode";
  if (key >= "1" && key <= "6") return `select${key}`;
  return KEY_ACTION_MAP[key] ?? null;
}

export function createInputManager(target, callbacks = {}) {
  const dragThreshold = callbacks.dragThreshold ?? 6;
  const keysDown = new Set();
  const pointer = {
    x: 0,
    y: 0,
    inside: false,
    down: false,
    activeId: null,
    isDragging: false,
    startX: 0,
    startY: 0,
    lastClickTime: 0,
  };

  let destroyed = false;

  const getVirtualPoint = (event) => {
    const rect = target.getBoundingClientRect();
    return screenToVirtual(event.clientX, event.clientY, rect);
  };

  const emitPointer = (event, handler, extra = {}) => {
    if (typeof handler !== "function") return;
    handler({
      x: pointer.x,
      y: pointer.y,
      inside: pointer.inside,
      pointerId: event.pointerId,
      pointerType: event.pointerType || "mouse",
      button: event.button ?? 0,
      isDragging: pointer.isDragging,
      originalEvent: event,
      ...extra,
    });
  };

  const onPointerDown = (event) => {
    if (destroyed) return;
    // Ignore secondary mouse buttons and duplicate active pointers
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pointer.activeId !== null && pointer.activeId !== event.pointerId) return;

    const pt = getVirtualPoint(event);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.inside = pt.inside;
    pointer.down = true;
    pointer.activeId = event.pointerId;
    pointer.isDragging = false;
    pointer.startX = pt.x;
    pointer.startY = pt.y;

    if (typeof target.setPointerCapture === "function") {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failures on synthetic events
      }
    }
    if (typeof target.focus === "function") {
      target.focus({ preventScroll: true });
    }

    emitPointer(event, callbacks.onPointerDown);
  };

  const onPointerMove = (event) => {
    if (destroyed) return;
    const pt = getVirtualPoint(event);
    const dx = pt.x - pointer.x;
    const dy = pt.y - pointer.y;
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.inside = pt.inside;

    if (pointer.down && pointer.activeId === event.pointerId && !pointer.isDragging) {
      const dragDist = Math.hypot(pt.x - pointer.startX, pt.y - pointer.startY);
      if (dragDist >= dragThreshold) {
        pointer.isDragging = true;
      }
    }

    emitPointer(event, callbacks.onPointerMove, { dx, dy });
  };

  const finishPointer = (event, cancelled = false) => {
    if (destroyed) return;
    if (pointer.activeId !== null && pointer.activeId !== event.pointerId) return;

    const pt = getVirtualPoint(event);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.inside = pt.inside;
    const wasDragging = pointer.isDragging;
    const wasDown = pointer.down;

    pointer.down = false;
    pointer.isDragging = false;
    pointer.activeId = null;

    if (typeof target.releasePointerCapture === "function") {
      try {
        target.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore if not captured
      }
    }

    emitPointer(event, callbacks.onPointerUp, { wasDragging, cancelled });

    // Trigger clean click only for non-drag release inside canvas
    if (!cancelled && wasDown && !wasDragging && pt.inside) {
      const now = event.timeStamp || Date.now();
      if (now - pointer.lastClickTime > 40) {
        pointer.lastClickTime = now;
        emitPointer(event, callbacks.onClick);
      }
    }
  };

  const onPointerUp = (event) => finishPointer(event, false);
  const onPointerCancel = (event) => finishPointer(event, true);
  const onPointerLeave = () => {
    if (!pointer.down) pointer.inside = false;
  };

  const onKeyDown = (event) => {
    if (destroyed) return;
    const tag = event.target?.tagName;
    if (tag === "BUTTON" || tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
      if (event.key === " " || event.key === "Enter") return;
    }
    const action = mapKeyToAction(event.key, event.shiftKey);
    if (action === "debug" || action === "nextNode" || action === "prevNode" || event.key === " " || event.key.startsWith("Arrow")) {
      event.preventDefault();
    }

    const isRepeat = Boolean(event.repeat) || keysDown.has(event.key);
    keysDown.add(event.key);

    if (typeof callbacks.onKeyDown === "function") {
      callbacks.onKeyDown({ key: event.key, action, repeat: isRepeat, originalEvent: event });
    }
    if (!isRepeat && action && typeof callbacks.onAction === "function") {
      callbacks.onAction(action, { key: event.key, originalEvent: event });
    }
  };

  const onKeyUp = (event) => {
    if (destroyed) return;
    keysDown.delete(event.key);
    const action = mapKeyToAction(event.key, event.shiftKey);
    if (typeof callbacks.onKeyUp === "function") {
      callbacks.onKeyUp({ key: event.key, action, originalEvent: event });
    }
  };

  const onBlur = () => {
    keysDown.clear();
    pointer.down = false;
    pointer.isDragging = false;
    pointer.activeId = null;
  };

  target.addEventListener("pointerdown", onPointerDown);
  target.addEventListener("pointermove", onPointerMove);
  target.addEventListener("pointerup", onPointerUp);
  target.addEventListener("pointercancel", onPointerCancel);
  target.addEventListener("pointerleave", onPointerLeave);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  return {
    pointer,
    isKeyDown: (key) => keysDown.has(key),
    getMovementVector() {
      let x = 0;
      let y = 0;
      if (keysDown.has("ArrowLeft") || keysDown.has("a") || keysDown.has("A")) x -= 1;
      if (keysDown.has("ArrowRight") || keysDown.has("d") || keysDown.has("D")) x += 1;
      if (keysDown.has("ArrowUp") || keysDown.has("w") || keysDown.has("W")) y -= 1;
      if (keysDown.has("ArrowDown") || keysDown.has("s") || keysDown.has("S")) y += 1;
      const len = Math.hypot(x, y);
      return len > 1 ? { x: x / len, y: y / len } : { x, y };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      keysDown.clear();
      target.removeEventListener("pointerdown", onPointerDown);
      target.removeEventListener("pointermove", onPointerMove);
      target.removeEventListener("pointerup", onPointerUp);
      target.removeEventListener("pointercancel", onPointerCancel);
      target.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    },
  };
}
