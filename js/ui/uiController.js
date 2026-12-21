/**
 * Filament Chronograph (G0724)
 * Accessible DOM overlay controller for gameplay results (WIN/LOSE),
 * pause menu, and quick in-game toolbar controls.
 */

import { GAME_STATES } from "../core/constants.js";
import { computeMedal } from "../core/progress.js";
import { getNextLevel } from "../levels/index.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function makeButton(label, className, onClick, ariaLabel) {
  const btn = el("button", `ui-btn ${className || ""}`.trim(), label);
  btn.type = "button";
  if (ariaLabel) btn.setAttribute("aria-label", ariaLabel);
  btn.addEventListener("click", onClick);
  return btn;
}

function makeStat(label, value) {
  const wrap = el("div", "ui-stat");
  wrap.appendChild(el("span", "ui-stat__label", label));
  wrap.appendChild(el("span", "ui-stat__value", value));
  return wrap;
}

export function createUiController(overlayRoot, handlers = {}) {
  if (!overlayRoot) return { render() {}, destroy() {} };

  let lastSignature = "";

  function clear() {
    overlayRoot.innerHTML = "";
  }

  function renderResultsCard(mode, ctx) {
    const { level, syncSnap, thermalSnap, elapsed } = ctx;
    const isWin = mode === GAME_STATES.WIN;
    const nextLevel = getNextLevel(level.id);
    const medal = isWin ? computeMedal(syncSnap.score, level.medalThresholds) : null;
    const card = el("div", `ui-card ${isWin ? "ui-card--win" : "ui-card--lose"}`);
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");

    card.appendChild(el("p", "ui-eyebrow", `${level.code} • ${level.name}`));
    if (isWin) {
      card.appendChild(el("h2", "ui-title ui-title--win", "SYNCHRONIZATION COMPLETE"));
      card.appendChild(el("span", `ui-medal ui-medal--${medal}`, `${medal} MEDAL`));
      card.appendChild(
        el("p", "ui-subtitle", "All chronograph relays locked to the master beat.")
      );
    } else {
      const reasonText =
        syncSnap.loseReason === "THERMAL_MELTDOWN" || thermalSnap.meltdown
          ? "A glass anode exceeded critical temperature and melted down."
          : "The move budget ran out before all relays were synchronized.";
      card.appendChild(
        el(
          "h2",
          "ui-title ui-title--lose",
          syncSnap.loseReason === "THERMAL_MELTDOWN" || thermalSnap.meltdown
            ? "THERMAL MELTDOWN"
            : "OUT OF MOVES"
        )
      );
      card.appendChild(el("p", "ui-subtitle", reasonText));
    }

    const stats = el("div", "ui-stats-grid");
    stats.appendChild(makeStat("SCORE", syncSnap.score));
    stats.appendChild(makeStat("SYNCED", `${syncSnap.syncedCount}/${syncSnap.totalNodes}`));
    stats.appendChild(makeStat("PERFECT", syncSnap.exactCount));
    stats.appendChild(makeStat("REFUNDS", `+${syncSnap.refundsEarned}`));
    stats.appendChild(makeStat("PEAK TEMP", `${Math.round(thermalSnap.peakHeat)}°`));
    stats.appendChild(makeStat("TIME", `${elapsed.toFixed(1)}s`));
    card.appendChild(stats);

    const actions = el("div", "ui-actions");
    if (isWin && nextLevel) {
      actions.appendChild(
        makeButton(
          `Next: ${nextLevel.code}`,
          "ui-btn--primary",
          () => handlers.onNextLevel?.(nextLevel),
          `Play next level ${nextLevel.name}`
        )
      );
    }
    actions.appendChild(
      makeButton(
        isWin ? "Replay" : "Retry Level",
        isWin && nextLevel ? "ui-btn--cyan" : "ui-btn--primary",
        () => handlers.onRestart?.(),
        "Restart current level"
      )
    );
    actions.appendChild(
      makeButton(
        "Levels",
        "",
        () => handlers.onOpenLevelSelect?.(),
        "Return to level selection"
      )
    );
    actions.appendChild(
      makeButton(
        "Menu",
        "",
        () => handlers.onOpenMenu?.(),
        "Return to main menu"
      )
    );
    card.appendChild(actions);
    overlayRoot.appendChild(card);
  }

  function renderPauseCard(ctx) {
    const card = el("div", "ui-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.appendChild(el("p", "ui-eyebrow", `${ctx.level.code} • ${ctx.level.name}`));
    card.appendChild(el("h2", "ui-title ui-title--amber", "CHRONOGRAPH PAUSED"));
    card.appendChild(
      el("p", "ui-subtitle", "Master beat clock and thermal simulation are safely frozen.")
    );

    const actions = el("div", "ui-actions");
    actions.appendChild(makeButton("Resume", "ui-btn--primary", () => handlers.onResume?.(), "Resume game"));
    actions.appendChild(makeButton("Restart", "ui-btn--cyan", () => handlers.onRestart?.(), "Restart level"));
    actions.appendChild(makeButton("Levels", "", () => handlers.onOpenLevelSelect?.(), "Level select"));
    actions.appendChild(makeButton("Main Menu", "", () => handlers.onOpenMenu?.(), "Return to main menu"));
    card.appendChild(actions);
    overlayRoot.appendChild(card);
  }

  function renderCornerBar(ctx) {
    const bar = el("div", "ui-corner-bar");
    const muteBtn = el("button", "ui-chip", ctx.muted ? "SOUND OFF" : "SOUND ON");
    muteBtn.type = "button";
    muteBtn.setAttribute("aria-label", ctx.muted ? "Unmute sound" : "Mute sound");
    muteBtn.addEventListener("click", () => handlers.onToggleMute?.());
    bar.appendChild(muteBtn);

    const pauseBtn = el("button", "ui-chip", "PAUSE");
    pauseBtn.type = "button";
    pauseBtn.setAttribute("aria-label", "Pause game");
    pauseBtn.addEventListener("click", () => handlers.onPause?.());
    bar.appendChild(pauseBtn);

    const restartBtn = el("button", "ui-chip", "R");
    restartBtn.type = "button";
    restartBtn.title = "Restart level (R)";
    restartBtn.setAttribute("aria-label", "Restart level");
    restartBtn.addEventListener("click", () => handlers.onRestart?.());
    bar.appendChild(restartBtn);

    overlayRoot.appendChild(bar);
  }

  return {
    render(ctx) {
      const sig = `${ctx.mode}|${ctx.level.id}|${ctx.syncSnap.score}|${ctx.syncSnap.movesLeft}|${ctx.muted}|${ctx.showHelp ? 1 : 0}`;
      if (sig === lastSignature) return;
      lastSignature = sig;

      clear();
      const hasModal =
        ctx.mode === GAME_STATES.WIN ||
        ctx.mode === GAME_STATES.LOSE ||
        ctx.mode === GAME_STATES.PAUSED ||
        ctx.mode === GAME_STATES.MENU ||
        ctx.mode === GAME_STATES.LEVEL_SELECT;

      overlayRoot.classList.toggle("is-active", hasModal);

      if (ctx.mode === GAME_STATES.PLAYING) {
        renderCornerBar(ctx);
      } else if (ctx.mode === GAME_STATES.PAUSED) {
        renderPauseCard(ctx);
      } else if (ctx.mode === GAME_STATES.WIN || ctx.mode === GAME_STATES.LOSE) {
        renderResultsCard(ctx.mode, ctx);
      }
    },
    invalidate() {
      lastSignature = "";
    },
    destroy() {
      clear();
      overlayRoot.classList.remove("is-active");
    },
  };
}
