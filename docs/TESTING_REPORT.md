# Filament Chronograph (G0724) — Final Testing Report

- **Release Version:** `v0.20.0`
- **Repository:** `https://github.com/Harini326/Filament-Chronograph`
- **Branch:** `main`
- **Date:** 2026-12-21

## 1. Automated Unit Tests (`node tests/verify.mjs`)

**Result:** **26 / 26 PASSED** (exit code `0`)

| Area | Tests Covered | Status |
| :--- | :--- | :---: |
| Core Constants & FSM | Virtual dimensions, valid/invalid state transitions, subscribe/unsubscribe | PASS |
| Loop & DPR Scaling | `clampDelta`, `computeDprMetrics` (capped `2×`), deterministic step accumulator | PASS |
| Lab Backdrop | Deterministic dust mote seeding and stage boundary clamping | PASS |
| Geometry & Input | Multi-viewport `screenToVirtual`, circle/rect overlaps, clamping, separation, repeat suppression, teardown | PASS |
| Master Beat Clock | BPM conversion, wrapped phase deviation, `early`/`perfect`/`late`, pause/resume freeze, split logs | PASS |
| Chronograph Dial | Phase-to-angle, tolerance arc, needle tip, and tick placement math | PASS |
| Relay Nodes & Conduits | Position/radius validation, deduplicated links, pulse positions, hover & selection cycling | PASS |
| Sync Engine & Refunds | `PERFECT`/`GOOD`/`EARLY`/`LATE`, phase nudging, anti-exploit 1×/node refund cap, win/lose detection | PASS |
| Thermal System | Heating/cooling, pause freeze, `WARNING`/`CRITICAL` locks, meltdown trigger, strategic zones | PASS |
| Level Schema & Levels | Schema validation, Level 1 solvability/reset, Level 2 harder config & finite reposition limits/costs | PASS |
| HUD, Progress, Audio, FX | Feedback banners, thermal badges, medal persistence, Web Audio fallback/mute, capped particle system | PASS |

## 2. JavaScript Syntax Checks (`node --check`)

All `.js` and `.mjs` files under `js/` and `tests/` passed syntax verification with zero errors.

## 3. End-to-End Headless Chrome CDP Gameplay Test

Executed against a local static HTTP server serving the repository root directly (zero build step):

| Flow Tested | Observed Result | Status |
| :--- | :--- | :---: |
| App Startup | `state: "MENU"`, `1280×720`, `v0.19.0`, 0 console/page/network errors | PASS |
| Help Modal | Open/close via UI buttons (`helpOpen: true`) | PASS |
| Level Selection | Navigated to `LEVEL_SELECT`, both `LAB-01` and `LAB-02` rendered | PASS |
| Level 1 Drag & Win | Dragged `RELAY-C` into `CRYO VENT`, completed 3/3 `PERFECT`, `score: 900`, `GOLD` medal saved | PASS |
| Level Progression | Clicked `Next: LAB-02` directly into Level 2 | PASS |
| Level 2 Drag & Cap | Dragged `RELAY-E` out of `THERMAL SURGE` into `CRYO VENT` (`zoneStatus: "cooling"`, `repositionsLeft: 3/4`) | PASS |
| Pause / Resume & Mute | `PAUSED` -> `PLAYING`, `SOUND ON` -> `muted: true` | PASS |
| Level 2 Win | Completed 5/5 `PERFECT`, `score: 1750`, `GOLD` medal saved | PASS |
| Lose State | Spread misses across relays to verify `LOSE` (`OUT_OF_MOVES`) | PASS |
| Responsive Viewport | Resized to `640×480` mobile viewport (`canvas: 626×351` px) | PASS |
| Errors / Failed Requests | `consoleErrors: []`, `pageErrors: []`, `failedReqs: []` | PASS |

## 4. QA Fixes Applied During Phase 19

- Updated the footer controls hint to dynamically display `1–N` relays (`1–3` on Level 1, `1–5` on Level 2).
- Repositioned `CRYO VENT` / `THERMAL SURGE` zone labels outside dashed pad rings to eliminate overlap when a relay docks inside a pad.

## 5. Production Build & Static Hosting Readiness

This project uses native HTML5, CSS3, and ES modules with zero build tooling or runtime npm dependencies. Serving the repository root via GitHub Pages (`.nojekyll` + `.github/workflows/pages.yml`) or any static HTTP server runs the complete release build directly.
