/**
 * Filament Chronograph (G0724)
 * Pure progression, medal calculation, and safe localStorage persistence.
 */

const STORAGE_KEY = "filament_chronograph_progress_v1";

export function computeMedal(score, thresholds = { silver: 500, gold: 850 }) {
  if (score >= (thresholds?.gold ?? 850)) return "GOLD";
  if (score >= (thresholds?.silver ?? 500)) return "SILVER";
  return "BRONZE";
}

function getDefaultStorage() {
  try {
    if (typeof globalThis.localStorage !== "undefined") {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return null;
}

export function createProgressStore(storage = getDefaultStorage()) {
  let records = {};

  function load() {
    if (!storage) return records;
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") records = parsed;
      }
    } catch {
      records = {};
    }
    return records;
  }

  function save() {
    if (!storage) return;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      // Ignore quota / privacy errors
    }
  }

  load();

  return {
    recordWin(level, syncSnap, thermalSnap, elapsedSeconds) {
      const id = String(level.id);
      const medal = computeMedal(syncSnap.score, level.medalThresholds);
      const prev = records[id] ?? null;
      const medalRank = { BRONZE: 1, SILVER: 2, GOLD: 3 };

      const nextBestScore = Math.max(prev?.bestScore ?? 0, syncSnap.score);
      const nextMedal =
        !prev || medalRank[medal] > (medalRank[prev.medal] ?? 0)
          ? medal
          : prev.medal;
      const nextBestTime =
        prev?.bestTime && prev.bestTime > 0
          ? Math.min(prev.bestTime, elapsedSeconds)
          : elapsedSeconds;

      records[id] = {
        completed: true,
        bestScore: nextBestScore,
        medal: nextMedal,
        bestTime: Math.round(nextBestTime * 10) / 10,
        exactCount: Math.max(prev?.exactCount ?? 0, syncSnap.exactCount),
        peakHeat: Math.round(thermalSnap.peakHeat),
      };
      save();
      return { ...records[id], latestMedal: medal };
    },

    getLevelProgress(levelId) {
      const entry = records[String(levelId)];
      return entry
        ? { ...entry }
        : { completed: false, bestScore: 0, medal: null, bestTime: null, exactCount: 0 };
    },

    getAll() {
      return { ...records };
    },

    clear() {
      records = {};
      if (storage) {
        try {
          storage.removeItem(STORAGE_KEY);
        } catch {
          // Ignore
        }
      }
    },
  };
}
