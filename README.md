# Filament Chronograph — G0724

A retro-futuristic 2D timing-based sports puzzle game set inside a vacuum tube laboratory. Synchronize staggered chronograph relays with the master beat, manage a strict move budget with exact-match refunds, reposition movable anodes into cooling vents, and prevent glass anode meltdowns.

Built with **zero external runtime dependencies** using HTML5 Canvas, CSS3, Vanilla ES Modules, and procedural Web Audio.

---

## Screenshots

| Main Menu | Level Selection |
| :---: | :---: |
| ![Main Menu](assets/screenshots/01-main-menu.png) | ![Level Select](assets/screenshots/02-level-select.png) |

| LAB-01: Calm Calibration | LAB-02: Overdrive Array |
| :---: | :---: |
| ![Level 1](assets/screenshots/03-level-1-gameplay.png) | ![Level 2](assets/screenshots/04-level-2-gameplay.png) |

| Victory Results |
| :---: |
| ![Victory Results](assets/screenshots/05-victory-results.png) |

---

## Running Locally

Because the game uses native ES modules, serve the project folder over HTTP (no build step required):

```bash
# Option 1: Python
python -m http.server 4173 --bind 127.0.0.1

# Option 2: Node.js
npx --yes serve -l 4173 .
```

Then open `http://127.0.0.1:4173/` in any modern browser.

---

## Controls

| Action | Control |
| :--- | :--- |
| Select relay node | Click node, `1`–`5`, or `Tab` / `Shift+Tab` |
| Adjust relay phase offset | `←` / `→`, `A` / `D`, or Mouse Wheel |
| Synchronize on master beat | `Space`, `Enter`, or click the selected node |
| Reposition movable relay (`✥`) | Click and drag into a zone (e.g., `CRYO VENT`) |
| Pause / Resume | `P` or `Esc` |
| Instant Restart | `R` |
| Mute / Unmute Audio | `M` or toolbar button |
| Toggle Telemetry Overlay | `F3` |

---

## Gameplay Rules

- **Master Beat & Timing:** Each relay sweeps with the master beat clock plus its phase offset. Lock when the sweep needle aligns with the amber **EXACT** window.
- **Move Budget & Refunds:** Every synchronization attempt costs `1` move. A **PERFECT** match refunds `1` move (capped at once per node and never exceeding the initial budget). **GOOD** locks the node without a refund. **EARLY** / **LATE** miss, consume a move, and spike anode heat.
- **Thermal Hazards:** Active unsynced glass anodes accumulate heat. At `≥65°` warnings appear; at `≥85°` synchronization locks out until cooled; at `100°` thermal meltdown fails the level. Dragging movable relays (`✥`) into cyan **CRYO VENT** pads cools them actively, while red **THERMAL SURGE** zones accelerate heating.
- **Medals & Persistence:** Level completions earn `BRONZE`, `SILVER`, or `GOLD` medals and save best scores/times in `localStorage`.

---

## Levels

| Level | Code | Name | Difficulty | Relays | BPM | Move Budget | Special Rules |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **1** | `LAB-01` | **Calm Calibration** | Beginner | 3 (1 movable) | 72 | 7 | Guided 3-step banner, generous windows, 1 `CRYO VENT`, unlimited repositioning |
| **2** | `LAB-02` | **Overdrive Array** | Hard | 5 (3 movable) | 98 | 5 | Tight refund-dependent budget, `THERMAL SURGE` hazard zone, `CRYO VENT`, max `4` repositions |

---

## Architecture

```text
Filament-Chronograph/
├── index.html                  # App shell, canvas mount, accessible overlays & live announcer
├── css/
│   ├── theme.css               # Design tokens (obsidian, brass, amber tungsten, cyan)
│   ├── layout.css              # Responsive 16:9 stage, focus rings, reduced-motion, contrast
│   └── overlays.css            # Menu, level select, help, pause, results cards, corner bar
├── js/
│   ├── main.js                 # Bootstrap integrating engine, audio, UI, input & rAF loop
│   ├── core/                   # constants, state FSM, fixed-timestep loop, geometry, input, progress
│   ├── engine/                 # beatClock, syncEngine (refunds/limits), thermalSystem (zones/meltdown)
│   ├── entities/               # chronograph dial, relayNodes & conduits, particleSystem
│   ├── levels/                 # levelSchema, level1, level2, index catalog
│   ├── render/                 # offscreen-cached labBackdrop, hudRenderer & feedback effects
│   ├── audio/                  # zero-asset procedural Web Audio synthesizer
│   └── ui/                     # accessible DOM overlay controller
├── tests/verify.mjs            # 26 automated Node unit tests
├── assets/screenshots/         # Verified gameplay screenshots
├── docs/TESTING_REPORT.md      # Automated & headless Chrome QA results
└── .github/workflows/pages.yml # GitHub Pages static deployment workflow
```

---

## Verification

Run the automated unit test suite (requires Node.js 18+):

```bash
node tests/verify.mjs
```

All **26/26 unit tests** and end-to-end headless Chrome checks (startup, menu, help, level select, both levels, drag repositioning, move refunds, thermal locks, pause/resume, mute, win/lose states, and responsive layout) passed with zero console errors. See [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md).

---

## Deployment (GitHub Pages)

This repository includes `.nojekyll` and `.github/workflows/pages.yml`. In **Settings → Pages**, set **Source** to **GitHub Actions** (or deploy directly from `main` `/ (root)`).

No build step or package installation is needed.

---

## Project Credits

Developed as **G0724 – Filament Chronograph** by **Harini326** (`https://github.com/Harini326/Filament-Chronograph`).
