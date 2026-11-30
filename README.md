# AETHERFORGE — WFC + A\* Verifier + MAP-Elites Dungeon Lab

![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![PCG Stack](https://img.shields.io/badge/PCG-WFC%20%2B%20MAP--Elites%20%2B%20A*-00E5FF?style=for-the-badge)
![Tests](https://img.shields.io/badge/Tests-9%2F9%20Passing-22C55E?style=for-the-badge)

An interactive **Procedural Content Generation (PCG) Research Lab** and **Playable Arcane Roguelike** built in **TypeScript + HTML5 Canvas**. **AETHERFORGE** combines socket-constrained **Wave Function Collapse (WFC)**, **2-stage socket-aware A\* solvability verification**, and **MAP-Elites Quality-Diversity (QD) evolution** with live Expressive Range telemetry and one-click CSV/JSON/PNG export.

---

## Core Architecture

```
Seeded PRNG (Mulberry32)
   │
   ▼
DungeonGenome (Tile weights + Trap/Enemy densities + Seed)
   │
   ├──► 1. Wave Function Collapse (src/pcg/wfc.ts)
   │       • 15 socketed tile archetypes (VOID, FLOOR, CORRIDOR, TURNS, T-JUNCTIONS, CROSS)
   │       • Minimum Shannon-Entropy cell selection with tie-break jitter
   │       • AC-3 bitmask arc-consistency propagation + boundary void containment
   │       • Optional step-by-step entropy frame recording for live visualization
   │
   ├──► 2. Socket-Aware 2-Stage A* Verifier (src/pcg/analyzer.ts & src/pcg/astar.ts)
   │       • Largest connected walkable component extraction + double-BFS diameter
   │       • Places Start, Exit Portal, Key, Spike Traps, Mana Gems, and Sentinels
   │       • Verifies guaranteed two-stage reachability: Start ─► Key ─► Exit Portal
   │       • Computes behavioral descriptors: Linearity [0, 1] × Challenge [0, 1]
   │
   ├──► 3. MAP-Elites QD Archive (src/pcg/mapElites.ts)
   │       • 10 × 10 behavior grid over (Linearity, Challenge)
   │       • Selection + crossover + Gaussian/uniform genome mutation
   │       • Tracks QD-Score, Archive Coverage %, Peak Fitness, and Solvability %
   │
   └──► 4. Playable Roguelike Mode (src/game/dungeonGame.ts & src/audio/synthAudio.ts)
           • Play any evolved or hand-tuned elite immediately in real time
           • Sentinels navigate via socket-aware A* pathfinding + line-of-sight dash
           • Procedural Web Audio synth (no external audio assets required)
```

---

## Empirical Scaling Benchmark

Measured via `npm test` (`tests/pcg.test.ts` — *Empirical scaling benchmark across 11x11, 15x15, and 19x19*):

| Grid Size | Total Time | Time / Eval | Archive Coverage | QD-Score | Peak Fitness | Solvability Rate |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **11 × 11** | `121.2 ms` | `1.21 ms/eval` | `33%` | `2680` | `92.1` | `99%` |
| **15 × 15** | `427.6 ms` | `4.28 ms/eval` | `31%` | `2592` | `94.8` | `100%` |
| **19 × 19** | `1016.9 ms` | `10.17 ms/eval` | `28%` | `2366` | `95.2` | `100%` |

---

## Project Structure

```
src/
├── audio/
│   └── synthAudio.ts        # Procedural Web Audio synthesizer (collapse, dash, bolt, pickup, win)
├── core/
│   └── prng.ts              # Deterministic Mulberry32 PRNG + seed hashing
├── game/
│   └── dungeonGame.ts       # Real-time roguelike session (Sentinels, Traps, Key/Portal, A* guide)
├── pcg/
│   ├── tiles.ts             # 15 socket-constrained tiles & evolvable DungeonGenome operators
│   ├── wfc.ts               # Shannon-Entropy WFC + AC-3 bitmask propagator
│   ├── astar.ts             # Socket-aware binary min-heap A* pathfinder
│   ├── analyzer.ts          # Component BFS, Start/Key/Exit placement, Linearity/Challenge/Fitness
│   └── mapElites.ts         # 10×10 MAP-Elites archive, convergence history & CSV/JSON export
├── ui/
│   ├── biomes.ts            # 4 realm themes (Overgrown Crypt, Sunken Atlantis, Hollow Agartha, Obsidian Caldera)
│   ├── dungeonRenderer.ts   # Hand-inked parchment cartography, vines, props & ambient particle renderer
│   └── analyticsCharts.ts   # Topographic MAP-Elites heatmap, Expressive Range scatter & QD plot
├── main.ts                  # Studio controller, biome switcher, architectural presets & exports
└── styles.css               # Cartographer's Atelier CSS with per-biome palettes & botanical corner vines
tests/
└── pcg.test.ts              # 9 Vitest unit, property, export & benchmark suites
```

---

## Controls & Lab Features

### PCG Lab Mode
- **Modes:** Switch seamlessly between `PCG LAB` and `PLAY DUNGEON [P]`
- **Topbar Actions:** `NEW SEED`, `ANIMATE WFC`, `AUDIO: ON/OFF`, `CSV`, `JSON`, `PNG`
- **Grid Sizes:** `11×11`, `15×15`, `19×19`
- **Realm Biomes:** `Overgrown Crypt` (creeping ivy & wall torches), `Sunken Atlantis` (swaying kelp, coral & fluted columns), `Hollow Agartha` (amethyst crystals, glowing mushrooms & golden roots), `Obsidian Caldera` (pulsing magma veins & volcanic embers)
- **Architectural Presets:** `Grand Vaults`, `Catacombs`, `Gauntlet`
- **Genome Sliders:** `Void Walls`, `Open Chambers`, `Corridors`, `Corners`, `T-Junctions`, `Trap Density`, `Sentinels`
- **MAP-Elites Controls:** `▶ EVOLVE LIVE`, `+50`, `+250`, `RESET` — click any filled cell in the `10×10` heatmap to inspect and play that elite

### Playable Dungeon Controls
| Key / Input | Action |
| :---: | :--- |
| `W A S D` / Arrow Keys | Move |
| `SPACE` | Arcane Dash |
| `Left Click` / `J` | Cast Arcane Bolt |
| `M` | Toggle Live 2-Stage A\* Path Guide |
| `ESC` | Return to PCG Lab |

---

## Quickstart

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest suite + scaling benchmark (9/9 passing)
npm run build    # TypeScript check (tsc --noEmit) + production bundle in dist/
npm run preview  # Preview production build locally
```

---

## Publishing to itch.io (HTML5) or GitHub Pages

1. Run `npm run build` — Vite emits a self-contained static bundle into `dist/` (configured with `base: './'`).
2. **itch.io:** Zip the **contents** of `dist/` (so `index.html` sits at the root of the archive), create an **HTML** project, and check *"This file will be played in the browser"*.
3. **GitHub Pages:** Deploy the `dist/` directory via GitHub Actions or `gh-pages`.

---

## Academic References

- **Wave Function Collapse:** Maxim Gumin (2016), *WaveFunctionCollapse* — constraint-based procedural synthesis via local adjacency & minimum-entropy collapse.
- **MAP-Elites:** Jean-Baptiste Mouret & Jeff Clune (2015), *Illuminating search spaces by mapping elites*, arXiv:1504.04909.
- **Expressive Range Analysis:** Gillian Smith & Jim Whitehead (2010), *Analyzing the Expressive Range of a Level Generator*, FDG Workshop on Procedural Content Generation in Games.
