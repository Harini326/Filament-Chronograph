/**
 * Filament Chronograph (G0724)
 * Centralized game state management and finite state machine.
 */

import { GAME_STATES, STATE_TRANSITIONS } from "./constants.js";

export function canTransition(fromState, toState) {
  const allowed = STATE_TRANSITIONS[fromState];
  return Array.isArray(allowed) && allowed.includes(toState);
}

export function createInitialSession() {
  return {
    levelId: null,
    score: 0,
    movesLeft: 0,
    streak: 0,
    elapsed: 0,
    peakHeat: 0,
    loseReason: null,
  };
}

export function createGameState(initialState = GAME_STATES.MENU) {
  if (!Object.prototype.hasOwnProperty.call(STATE_TRANSITIONS, initialState)) {
    throw new Error(`Invalid initial game state: ${initialState}`);
  }

  const listeners = new Set();

  const store = {
    mode: initialState,
    previousMode: null,
    debugOverlay: false,
    muted: false,
    session: createInitialSession(),
    runtime: {
      elapsedTotal: 0,
      frameCount: 0,
      fps: 0,
      dpr: 1,
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot() {
      return {
        mode: store.mode,
        previousMode: store.previousMode,
        debugOverlay: store.debugOverlay,
        muted: store.muted,
        session: { ...store.session },
        runtime: { ...store.runtime },
      };
    },
    transition(nextMode, payload = null) {
      if (!canTransition(store.mode, nextMode)) {
        return false;
      }
      const prev = store.mode;
      store.previousMode = prev;
      store.mode = nextMode;

      if (payload && typeof payload === "object") {
        if (Object.prototype.hasOwnProperty.call(payload, "resetSession") && payload.resetSession) {
          store.session = createInitialSession();
        }
        if (Object.prototype.hasOwnProperty.call(payload, "levelId")) {
          store.session.levelId = payload.levelId;
        }
        if (Object.prototype.hasOwnProperty.call(payload, "loseReason")) {
          store.session.loseReason = payload.loseReason;
        }
      }

      const event = { from: prev, to: nextMode, state: store.getSnapshot() };
      for (const listener of listeners) {
        listener(event);
      }
      return true;
    },
    resetSession(levelId = store.session.levelId) {
      store.session = { ...createInitialSession(), levelId };
    },
    toggleDebug() {
      store.debugOverlay = !store.debugOverlay;
      return store.debugOverlay;
    },
  };

  return store;
}
