import './styles.css';
import { synthAudio } from './audio/synthAudio';
import { PlayableDungeonSession } from './game/dungeonGame';
import { analyzeAndPopulateDungeon, EvaluatedDungeon } from './pcg/analyzer';
import { MapElitesArchive } from './pcg/mapElites';
import { cloneGenome, createDefaultGenome, DungeonGenome } from './pcg/tiles';
import { runWfc, verifyWfcAdjacency, WfcStep } from './pcg/wfc';
import {
  BinCoord,
  binFromCanvasPoint,
  renderAnalyticsCharts,
  renderMapElitesHeatmap
} from './ui/analyticsCharts';
import { BIOME_LIST, BiomeId, BIOMES } from './ui/biomes';
import {
  getBoardTransform,
  renderDungeon,
  renderWfcStepFrame,
  resizeHiDpiCanvas
} from './ui/dungeonRenderer';

class AetherforgeApp {
  private genome: DungeonGenome = createDefaultGenome(2048);
  private gridSize = 15;
  private archive = new MapElitesArchive(10, 15, 15, 7777);
  private currentDungeon!: EvaluatedDungeon;

  private mode: 'lab' | 'play' = 'lab';
  private biomeId: BiomeId = 'crypt';
  private gameSession: PlayableDungeonSession | null = null;

  private evolveRunning = false;
  private selectedBin: BinCoord | null = null;
  private hoverBin: BinCoord | null = null;

  private wfcAnimSteps: WfcStep[] = [];
  private wfcAnimIndex = 0;
  private wfcAnimTimer = 0;
  private wfcAnimating = false;

  private showAStarPath = true;
  private showSockets = false;
  private showHeatZones = true;

  // DOM Elements
  private dungeonCanvas!: HTMLCanvasElement;
  private heatmapCanvas!: HTMLCanvasElement;
  private chartsCanvas!: HTMLCanvasElement;
  private heatmapTooltip!: HTMLDivElement;
  private toastEl!: HTMLDivElement;
  private toastTimer = 0;

  private playHud!: HTMLDivElement;
  private playHint!: HTMLDivElement;
  private gameModal!: HTMLDivElement;
  private modeLabBtn!: HTMLButtonElement;
  private modePlayBtn!: HTMLButtonElement;
  private evolveBtn!: HTMLButtonElement;

  private lastTime = performance.now();

  constructor(root: HTMLElement) {
    document.documentElement.dataset.biome = this.biomeId;
    root.innerHTML = this.buildLayoutHtml();
    this.cacheDom(root);
    this.bindEvents(root);

    // Bootstrap with initial dungeon + 24 starter MAP-Elites samples
    this.archive.runBatch(24);
    this.generateFromGenome(false);
    this.syncSlidersFromGenome();
    this.refreshMetricsDom();

    requestAnimationFrame(this.loop);
  }

  private buildCornerVineSvg(extraClass: string): string {
    return `
      <svg class="vine-corner ${extraClass}" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <path d="M2 74 C 6 44, 18 24, 48 8 C 58 3, 68 3, 76 4" stroke="var(--vine-stem)" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M6 52 C 18 44, 24 34, 34 32" stroke="var(--vine-stem)" stroke-width="1.4" stroke-linecap="round"/>
        <path d="M26 18 C 28 28, 36 32, 42 29" stroke="var(--vine-stem)" stroke-width="1.3" stroke-linecap="round"/>
        <ellipse cx="14" cy="39" rx="6" ry="3.2" transform="rotate(-38 14 39)" fill="var(--vine-leaf)" stroke="var(--ink)" stroke-width="1"/>
        <ellipse cx="26" cy="23" rx="6.2" ry="3.2" transform="rotate(-18 26 23)" fill="var(--vine-leaf)" stroke="var(--ink)" stroke-width="1"/>
        <ellipse cx="44" cy="11" rx="5.5" ry="2.8" transform="rotate(-10 44 11)" fill="var(--vine-leaf)" stroke="var(--ink)" stroke-width="1"/>
        <ellipse cx="32" cy="34" rx="4.8" ry="2.6" transform="rotate(14 32 34)" fill="var(--vine-leaf)" stroke="var(--ink)" stroke-width="1"/>
        <ellipse cx="61" cy="7" rx="4.5" ry="2.4" transform="rotate(6 61 7)" fill="var(--vine-leaf)" stroke="var(--ink)" stroke-width="1"/>
        <circle cx="19" cy="31" r="2.3" fill="var(--vine-accent)" stroke="var(--ink)" stroke-width="0.9"/>
        <circle cx="40" cy="25" r="2.1" fill="var(--vine-accent)" stroke="var(--ink)" stroke-width="0.9"/>
      </svg>
    `;
  }

  private buildLayoutHtml(): string {
    const biomeButtonsHtml = BIOME_LIST.map(
      (b) => `
        <button
          class="biome-btn ${b.id === this.biomeId ? 'biome-btn-active' : ''}"
          data-biome-id="${b.id}"
          title="${b.name}"
        >
          <span class="biome-dot" style="background: ${b.swatchColor};"></span>
          <span>${b.shortLabel}</span>
        </button>
      `
    ).join('');

    return `
      <div class="app-shell">
        <header class="topbar">
          ${this.buildCornerVineSvg('vine-topbar vine-tl')}
          ${this.buildCornerVineSvg('vine-topbar vine-tr')}
          <div class="brand-group">
            <span class="brand-title">AETHERFORGE</span>
            <span id="brand-stamp" class="brand-stamp">${BIOMES[this.biomeId].stamp}</span>
            <span class="brand-sub">WFC Shannon-Entropy Solver · 2-Stage A* Verifier · MAP-Elites QD Lab</span>
          </div>
          <div class="toolbar-group">
            <button id="btn-mode-lab" class="btn btn-primary btn-active">PCG LAB</button>
            <button id="btn-mode-play" class="btn btn-emerald">PLAY DUNGEON [P]</button>
            <button id="btn-new-seed" class="btn">NEW SEED</button>
            <button id="btn-animate-wfc" class="btn btn-amber">ANIMATE WFC</button>
            <button id="btn-mute" class="btn">AUDIO: ON</button>
            <button id="btn-export-csv" class="btn">CSV</button>
            <button id="btn-export-json" class="btn">JSON</button>
            <button id="btn-export-png" class="btn">PNG</button>
          </div>
        </header>

        <main class="workspace">
          <!-- LEFT: WFC GENOME & VERIFIER TELEMETRY -->
          <section class="panel">
            <div class="panel-header">
              <span class="panel-title">WFC Genome & Constraints</span>
              <span id="badge-wfc-valid" class="badge badge-pass">SOCKETS OK</span>
            </div>

            <div class="card">
              <div class="preset-label">Architectural Presets</div>
              <div class="preset-row">
                <button id="preset-vaults" class="btn btn-preset">Grand Vaults</button>
                <button id="preset-catacombs" class="btn btn-preset">Catacombs</button>
                <button id="preset-gauntlet" class="btn btn-preset">Gauntlet</button>
              </div>
              <div class="row">
                <label for="input-seed">Seed</label>
                <div class="row">
                  <input id="input-seed" class="seed-input" type="number" value="2048" />
                  <button id="btn-apply-seed" class="btn btn-primary">Collapse</button>
                </div>
              </div>
              <div class="row">
                <label for="select-size">Grid Size</label>
                <select id="select-size" class="compact-select">
                  <option value="11">11 × 11 (Fast)</option>
                  <option value="15" selected>15 × 15 (Balanced)</option>
                  <option value="19">19 × 19 (Large)</option>
                </select>
              </div>
            </div>

            <div class="card">
              <div class="slider-row"><span>Void Walls</span><input id="sl-void" type="range" min="0.5" max="6" step="0.1" /><span id="val-void" class="mono-val"></span></div>
              <div class="slider-row"><span>Open Chambers</span><input id="sl-floor" type="range" min="0.3" max="6.5" step="0.1" /><span id="val-floor" class="mono-val"></span></div>
              <div class="slider-row"><span>Corridors</span><input id="sl-straight" type="range" min="0.3" max="6" step="0.1" /><span id="val-straight" class="mono-val"></span></div>
              <div class="slider-row"><span>Corners</span><input id="sl-corner" type="range" min="0.2" max="4.5" step="0.1" /><span id="val-corner" class="mono-val"></span></div>
              <div class="slider-row"><span>T-Junctions</span><input id="sl-junction" type="range" min="0.2" max="4.5" step="0.1" /><span id="val-junction" class="mono-val"></span></div>
              <div class="slider-row"><span>Trap Density</span><input id="sl-hazard" type="range" min="0.04" max="0.48" step="0.02" /><span id="val-hazard" class="mono-val"></span></div>
              <div class="slider-row"><span>Sentinels</span><input id="sl-enemies" type="range" min="1" max="10" step="1" /><span id="val-enemies" class="mono-val"></span></div>
            </div>

            <div class="card">
              <div class="checkbox-grid">
                <label><input id="chk-astar" type="checkbox" checked /> A* Proof Path</label>
                <label><input id="chk-sockets" type="checkbox" /> Tile Sockets</label>
                <label><input id="chk-heat" type="checkbox" checked /> Isolated Alert</label>
              </div>
            </div>

            <div class="panel-header">
              <span class="panel-title">A* Solvability & Topology</span>
              <span id="badge-solvable" class="badge badge-pass">SOLVABLE</span>
            </div>

            <div class="metrics-grid">
              <div class="metric-box"><div class="metric-lbl">Fitness</div><div id="m-fitness" class="metric-val">--</div></div>
              <div class="metric-box"><div class="metric-lbl">Path (S→K→E)</div><div id="m-path" class="metric-val">--</div></div>
              <div class="metric-box"><div class="metric-lbl">Linearity</div><div id="m-linearity" class="metric-val">--</div></div>
              <div class="metric-box"><div class="metric-lbl">Challenge</div><div id="m-challenge" class="metric-val">--</div></div>
              <div class="metric-box"><div class="metric-lbl">A* Nodes / ms</div><div id="m-astar" class="metric-val">--</div></div>
              <div class="metric-box"><div class="metric-lbl">Walkable / Loops</div><div id="m-topo" class="metric-val">--</div></div>
            </div>
          </section>

          <!-- CENTER: INTERACTIVE DUNGEON CANVAS / PLAYABLE ROGUELIKE -->
          <section class="center-stage">
            <div class="stage-header">
              <span id="stage-subtitle" class="panel-title">LIVE DUNGEON VIEWPORT — WFC + A* VERIFICATION</span>
              <div class="toolbar-group">
                <div class="biome-switcher" role="group" aria-label="Realm Biome">
                  ${biomeButtonsHtml}
                </div>
                <button id="btn-play-elite" class="btn btn-emerald">PLAY CURRENT MAP</button>
              </div>
            </div>

            <div class="canvas-wrap">
              <canvas id="dungeon-canvas"></canvas>
              ${this.buildCornerVineSvg('vine-tl')}
              ${this.buildCornerVineSvg('vine-tr')}
              ${this.buildCornerVineSvg('vine-bl')}
              ${this.buildCornerVineSvg('vine-br')}

              <div id="play-hud" class="play-hud hidden">
                <div class="hud-pill">
                  <span id="hud-hp" class="hud-hp">HP 4/4</span>
                  <span id="hud-key" class="hud-key">KEY: LOCKED</span>
                  <span id="hud-gold" class="hud-gold">GOLD: 0</span>
                </div>
                <div class="hud-pill">
                  <span id="hud-dash" class="hud-dash">DASH READY</span>
                  <span id="hud-time" class="hud-time">0.0s</span>
                </div>
              </div>

              <div id="play-hint" class="play-controls-hint hidden">
                WASD Move  ·  SPACE Dash  ·  LMB / J Arcane Bolt  ·  M Toggle A* Guide  ·  ESC Exit Play
              </div>

              <div id="game-modal" class="game-modal hidden">
                <div class="game-modal-card">
                  <h2 id="modal-title" class="modal-title modal-win">SECTOR CLEARED</h2>
                  <p id="modal-stats" class="modal-stats"></p>
                  <div class="toolbar-group" style="justify-content: center;">
                    <button id="btn-modal-retry" class="btn btn-primary">RETRY MAP</button>
                    <button id="btn-modal-random" class="btn btn-emerald">PLAY RANDOM ELITE</button>
                    <button id="btn-modal-lab" class="btn">BACK TO LAB</button>
                  </div>
                </div>
              </div>
            </div>

            <div class="map-legend">
              <span class="legend-item"><span class="legend-swatch swatch-start"></span>Compass: Start</span>
              <span class="legend-item"><span class="legend-swatch swatch-key"></span>Brass Key</span>
              <span class="legend-item"><span class="legend-swatch swatch-exit"></span>Astrolabe: Exit</span>
              <span class="legend-item"><span class="legend-swatch swatch-trap"></span>Spike Plate</span>
              <span class="legend-item"><span class="legend-swatch swatch-relic"></span>Relic (+HP)</span>
              <span class="legend-item"><span class="legend-swatch swatch-sentinel"></span>Construct (A* AI)</span>
              <span class="legend-item"><span class="legend-swatch swatch-path"></span>Dashed Ink: A* Proof</span>
            </div>
          </section>

          <!-- RIGHT: MAP-ELITES QUALITY-DIVERSITY ARCHIVE -->
          <section class="panel right-panel">
            <div class="panel-header">
              <span class="panel-title">MAP-Elites QD Archive (10 × 10)</span>
              <span id="m-evals" class="badge badge-pass">0 EVALS</span>
            </div>

            <div class="toolbar-group">
              <button id="btn-evolve-toggle" class="btn btn-emerald">▶ EVOLVE LIVE</button>
              <button id="btn-step-50" class="btn btn-primary">+50</button>
              <button id="btn-step-250" class="btn btn-primary">+250</button>
              <button id="btn-reset-archive" class="btn btn-crimson">RESET</button>
            </div>

            <div class="metrics-grid">
              <div class="metric-box"><div class="metric-lbl">Coverage</div><div id="qd-cov" class="metric-val">--</div></div>
              <div class="metric-box"><div class="metric-lbl">QD-Score</div><div id="qd-score" class="metric-val">--</div></div>
              <div class="metric-box"><div class="metric-lbl">Peak Fitness</div><div id="qd-peak" class="metric-val">--</div></div>
              <div class="metric-box"><div class="metric-lbl">Solvable Rate</div><div id="qd-solv" class="metric-val">--</div></div>
            </div>

            <div class="heatmap-wrap">
              <canvas id="heatmap-canvas"></canvas>
              <div id="heatmap-tooltip" class="tooltip hidden"></div>
            </div>

            <div class="charts-wrap">
              <canvas id="charts-canvas"></canvas>
            </div>
          </section>
        </main>

        <div id="toast" class="toast hidden"></div>
      </div>
    `;
  }

  private cacheDom(root: HTMLElement): void {
    this.dungeonCanvas = root.querySelector('#dungeon-canvas')!;
    this.heatmapCanvas = root.querySelector('#heatmap-canvas')!;
    this.chartsCanvas = root.querySelector('#charts-canvas')!;
    this.heatmapTooltip = root.querySelector('#heatmap-tooltip')!;
    this.toastEl = root.querySelector('#toast')!;
    this.playHud = root.querySelector('#play-hud')!;
    this.playHint = root.querySelector('#play-hint')!;
    this.gameModal = root.querySelector('#game-modal')!;
    this.modeLabBtn = root.querySelector('#btn-mode-lab')!;
    this.modePlayBtn = root.querySelector('#btn-mode-play')!;
    this.evolveBtn = root.querySelector('#btn-evolve-toggle')!;
  }

  private bindEvents(root: HTMLElement): void {
    this.modeLabBtn.onclick = () => this.setMode('lab');
    this.modePlayBtn.onclick = () => this.setMode('play');
    root.querySelector<HTMLButtonElement>('#btn-play-elite')!.onclick = () => this.setMode('play');

    root.querySelector<HTMLButtonElement>('#btn-new-seed')!.onclick = () => {
      this.genome.seed = Math.floor(1 + Math.random() * 999999);
      root.querySelector<HTMLInputElement>('#input-seed')!.value = String(this.genome.seed);
      this.generateFromGenome(false);
    };

    root.querySelector<HTMLButtonElement>('#btn-animate-wfc')!.onclick = () => {
      this.genome.seed = Math.floor(1 + Math.random() * 999999);
      root.querySelector<HTMLInputElement>('#input-seed')!.value = String(this.genome.seed);
      this.generateFromGenome(true);
    };

    root.querySelector<HTMLButtonElement>('#btn-apply-seed')!.onclick = () => {
      const val = Number(root.querySelector<HTMLInputElement>('#input-seed')!.value) || 2048;
      this.genome.seed = Math.max(1, Math.floor(val));
      this.generateFromGenome(false);
    };

    root.querySelector<HTMLSelectElement>('#select-size')!.onchange = (ev) => {
      this.gridSize = Number((ev.target as HTMLSelectElement).value) || 15;
      this.archive = new MapElitesArchive(10, this.gridSize, this.gridSize, 7777);
      this.archive.runBatch(18);
      this.selectedBin = null;
      this.generateFromGenome(false);
      this.refreshMetricsDom();
      this.showToast(`Resized arena to ${this.gridSize}×${this.gridSize}`);
    };

    const muteBtn = root.querySelector<HTMLButtonElement>('#btn-mute')!;
    muteBtn.onclick = () => {
      synthAudio.muted = !synthAudio.muted;
      muteBtn.textContent = synthAudio.muted ? 'AUDIO: OFF' : 'AUDIO: ON';
    };

    root.querySelector<HTMLButtonElement>('#btn-export-csv')!.onclick = () =>
      this.downloadTextFile('map_elites_archive.csv', this.archive.exportCsv(), 'text/csv');
    root.querySelector<HTMLButtonElement>('#btn-export-json')!.onclick = () =>
      this.downloadTextFile('map_elites_archive.json', this.archive.exportJson(), 'application/json');
    root.querySelector<HTMLButtonElement>('#btn-export-png')!.onclick = () => {
      const link = document.createElement('a');
      link.download = `aetherforge_${this.biomeId}_seed_${this.currentDungeon.genome.seed}.png`;
      link.href = this.dungeonCanvas.toDataURL('image/png');
      link.click();
      this.showToast('Saved Dungeon PNG snapshot');
    };

    root.querySelectorAll<HTMLButtonElement>('.biome-btn').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.biomeId as BiomeId | undefined;
        if (id && id !== this.biomeId) {
          this.setBiome(id);
        }
      };
    });

    // Sliders
    const bindSlider = (id: string, valId: string, setter: (v: number) => void, digits = 1) => {
      const el = root.querySelector<HTMLInputElement>(id)!;
      const lbl = root.querySelector<HTMLSpanElement>(valId)!;
      el.oninput = () => {
        const v = Number(el.value);
        setter(v);
        lbl.textContent = digits === 0 ? String(Math.round(v)) : v.toFixed(digits);
        this.generateFromGenome(false);
      };
    };

    bindSlider('#sl-void', '#val-void', (v) => (this.genome.weights.voidWeight = v));
    bindSlider('#sl-floor', '#val-floor', (v) => (this.genome.weights.floorWeight = v));
    bindSlider('#sl-straight', '#val-straight', (v) => (this.genome.weights.straightWeight = v));
    bindSlider('#sl-corner', '#val-corner', (v) => (this.genome.weights.cornerWeight = v));
    bindSlider('#sl-junction', '#val-junction', (v) => (this.genome.weights.junctionWeight = v));
    bindSlider('#sl-hazard', '#val-hazard', (v) => (this.genome.hazardDensity = v), 2);
    bindSlider('#sl-enemies', '#val-enemies', (v) => (this.genome.enemyCount = v), 0);

    // Architectural Presets
    const applyPreset = (
      label: string,
      weights: Partial<DungeonGenome['weights']>,
      hazardDensity: number,
      enemyCount: number
    ) => {
      this.genome.weights = { ...this.genome.weights, ...weights };
      this.genome.hazardDensity = hazardDensity;
      this.genome.enemyCount = enemyCount;
      this.syncSlidersFromGenome();
      this.generateFromGenome(false);
      this.showToast(`Applied ${label} architectural preset`);
    };

    root.querySelector<HTMLButtonElement>('#preset-vaults')!.onclick = () =>
      applyPreset(
        'Grand Vaults',
        { voidWeight: 1.4, floorWeight: 4.8, straightWeight: 1.6, cornerWeight: 1.4, junctionWeight: 2.2 },
        0.1,
        3
      );
    root.querySelector<HTMLButtonElement>('#preset-catacombs')!.onclick = () =>
      applyPreset(
        'Catacombs',
        { voidWeight: 3.4, floorWeight: 0.8, straightWeight: 4.2, cornerWeight: 3.2, junctionWeight: 2.4 },
        0.18,
        4
      );
    root.querySelector<HTMLButtonElement>('#preset-gauntlet')!.onclick = () =>
      applyPreset(
        'Gauntlet',
        { voidWeight: 2.2, floorWeight: 2.4, straightWeight: 2.8, cornerWeight: 2.0, junctionWeight: 2.6 },
        0.36,
        7
      );

    root.querySelector<HTMLInputElement>('#chk-astar')!.onchange = (e) => {
      this.showAStarPath = (e.target as HTMLInputElement).checked;
    };
    root.querySelector<HTMLInputElement>('#chk-sockets')!.onchange = (e) => {
      this.showSockets = (e.target as HTMLInputElement).checked;
    };
    root.querySelector<HTMLInputElement>('#chk-heat')!.onchange = (e) => {
      this.showHeatZones = (e.target as HTMLInputElement).checked;
    };

    // MAP-Elites controls
    this.evolveBtn.onclick = () => {
      this.evolveRunning = !this.evolveRunning;
      this.evolveBtn.textContent = this.evolveRunning ? '❚❚ PAUSE EVOLVE' : '▶ EVOLVE LIVE';
      this.evolveBtn.classList.toggle('btn-active', this.evolveRunning);
    };
    root.querySelector<HTMLButtonElement>('#btn-step-50')!.onclick = () => {
      const res = this.archive.runBatch(50);
      if (res.newElites > 0) synthAudio.playEliteFound();
      this.refreshMetricsDom();
      this.showToast(`Evaluated +50 dungeons (${res.newElites} archive improvements)`);
    };
    root.querySelector<HTMLButtonElement>('#btn-step-250')!.onclick = () => {
      const res = this.archive.runBatch(250);
      if (res.newElites > 0) synthAudio.playEliteFound();
      this.refreshMetricsDom();
      this.showToast(`Evaluated +250 dungeons (${res.newElites} archive improvements)`);
    };
    root.querySelector<HTMLButtonElement>('#btn-reset-archive')!.onclick = () => {
      this.evolveRunning = false;
      this.evolveBtn.textContent = '▶ EVOLVE LIVE';
      this.evolveBtn.classList.remove('btn-active');
      this.archive.reset(Math.floor(1 + Math.random() * 99999));
      this.archive.runBatch(16);
      this.selectedBin = null;
      this.refreshMetricsDom();
      this.showToast('Reset MAP-Elites QD Archive');
    };

    // Heatmap hover & click to inspect/play any evolved Elite
    this.heatmapCanvas.onmousemove = (ev) => {
      const rect = this.heatmapCanvas.getBoundingClientRect();
      this.hoverBin = binFromCanvasPoint(
        ev.clientX - rect.left,
        ev.clientY - rect.top,
        rect.width,
        rect.height,
        this.archive.binsPerAxis
      );

      if (this.hoverBin) {
        const elite = this.archive.getCell(this.hoverBin.binX, this.hoverBin.binY);
        if (elite) {
          const m = elite.dungeon.metrics;
          this.heatmapTooltip.textContent = `Bin (${elite.binX},${elite.binY}) · Fit ${m.fitness.toFixed(1)} · Path ${m.totalPathLength}`;
          this.heatmapTooltip.style.left = `${Math.min(rect.width - 170, Math.max(6, ev.clientX - rect.left + 8))}px`;
          this.heatmapTooltip.style.top = `${Math.max(6, ev.clientY - rect.top - 26)}px`;
          this.heatmapTooltip.classList.remove('hidden');
          return;
        }
      }
      this.heatmapTooltip.classList.add('hidden');
    };

    this.heatmapCanvas.onmouseleave = () => {
      this.hoverBin = null;
      this.heatmapTooltip.classList.add('hidden');
    };

    this.heatmapCanvas.onclick = (ev) => {
      const rect = this.heatmapCanvas.getBoundingClientRect();
      const bin = binFromCanvasPoint(
        ev.clientX - rect.left,
        ev.clientY - rect.top,
        rect.width,
        rect.height,
        this.archive.binsPerAxis
      );
      if (!bin) return;
      const elite = this.archive.getCell(bin.binX, bin.binY);
      if (!elite) return;

      this.selectedBin = bin;
      this.loadEvaluatedDungeon(elite.dungeon);
      this.showToast(`Loaded Elite (${bin.binX}, ${bin.binY}) — Fitness ${elite.dungeon.metrics.fitness.toFixed(1)}`);
    };

    // Game Modal buttons
    root.querySelector<HTMLButtonElement>('#btn-modal-retry')!.onclick = () => this.startPlaySession();
    root.querySelector<HTMLButtonElement>('#btn-modal-random')!.onclick = () => {
      const elite = this.archive.getRandomElite();
      if (elite) {
        this.selectedBin = { binX: elite.binX, binY: elite.binY };
        this.loadEvaluatedDungeon(elite.dungeon);
      }
      this.startPlaySession();
    };
    root.querySelector<HTMLButtonElement>('#btn-modal-lab')!.onclick = () => this.setMode('lab');

    // Play Mode keyboard & mouse aim
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyP' && !this.isInputFocused()) {
        this.setMode(this.mode === 'lab' ? 'play' : 'lab');
        return;
      }
      if (e.code === 'Escape' && this.mode === 'play') {
        this.setMode('lab');
        return;
      }
      if (this.mode === 'play' && this.gameSession) {
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          e.preventDefault();
        }
        this.gameSession.onKeyDown(e.code);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.gameSession?.onKeyUp(e.code);
    });

    this.dungeonCanvas.onmousedown = (ev) => {
      if (this.mode !== 'play' || !this.gameSession || ev.button !== 0) return;
      const rect = this.dungeonCanvas.getBoundingClientRect();
      const { tileSize, originX, originY } = getBoardTransform(
        rect.width,
        rect.height,
        this.currentDungeon.width,
        this.currentDungeon.height
      );
      const tx = (ev.clientX - rect.left - originX) / tileSize;
      const ty = (ev.clientY - rect.top - originY) / tileSize;
      this.gameSession.fireBolt(tx, ty);
    };
  }

  private isInputFocused(): boolean {
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'SELECT';
  }

  private setBiome(id: BiomeId): void {
    this.biomeId = id;
    document.documentElement.dataset.biome = id;
    document.querySelectorAll<HTMLButtonElement>('.biome-btn').forEach((btn) => {
      btn.classList.toggle('biome-btn-active', btn.dataset.biomeId === id);
    });
    const stampEl = document.querySelector<HTMLElement>('#brand-stamp');
    if (stampEl) stampEl.textContent = BIOMES[id].stamp;
    this.showToast(`Switched realm to ${BIOMES[id].name}`);
  }

  private setMode(next: 'lab' | 'play'): void {
    this.mode = next;
    this.modeLabBtn.classList.toggle('btn-active', next === 'lab');
    this.modePlayBtn.classList.toggle('btn-active', next === 'play');

    if (next === 'play') {
      if (!this.currentDungeon.metrics.solvable) {
        const elite = this.archive.getRandomElite();
        if (elite) this.loadEvaluatedDungeon(elite.dungeon);
      }
      this.evolveRunning = false;
      this.evolveBtn.textContent = '▶ EVOLVE LIVE';
      this.evolveBtn.classList.remove('btn-active');
      this.wfcAnimating = false;
      this.startPlaySession();
    } else {
      this.gameSession = null;
      this.playHud.classList.add('hidden');
      this.playHint.classList.add('hidden');
      this.gameModal.classList.add('hidden');
      document.querySelector('#stage-subtitle')!.textContent = 'LIVE DUNGEON VIEWPORT — WFC + A* VERIFICATION';
    }
  }

  private startPlaySession(): void {
    this.gameSession = new PlayableDungeonSession(this.currentDungeon);
    this.playHud.classList.remove('hidden');
    this.playHint.classList.remove('hidden');
    this.gameModal.classList.add('hidden');
    document.querySelector('#stage-subtitle')!.textContent =
      `PLAY MODE — FITNESS ${this.currentDungeon.metrics.fitness.toFixed(1)}  ·  PATH ${this.currentDungeon.metrics.totalPathLength}`;
  }

  private generateFromGenome(animate: boolean): void {
    const wfc = runWfc(this.gridSize, this.gridSize, this.genome, { recordSteps: animate, maxAttempts: 10 });
    const adjValid = verifyWfcAdjacency(wfc.grid, wfc.width, wfc.height);
    const badge = document.querySelector('#badge-wfc-valid')!;
    badge.textContent = adjValid ? 'SOCKETS OK' : 'INVALID';
    badge.className = `badge ${adjValid ? 'badge-pass' : 'badge-fail'}`;

    this.currentDungeon = analyzeAndPopulateDungeon(wfc, cloneGenome(this.genome));

    if (animate && wfc.steps.length > 0) {
      this.wfcAnimSteps = wfc.steps;
      this.wfcAnimIndex = 0;
      this.wfcAnimTimer = 0;
      this.wfcAnimating = true;
    } else {
      this.wfcAnimating = false;
    }

    if (this.mode === 'play') {
      this.startPlaySession();
    }
    this.refreshMetricsDom();
  }

  private loadEvaluatedDungeon(dungeon: EvaluatedDungeon): void {
    this.currentDungeon = dungeon;
    this.genome = cloneGenome(dungeon.genome);
    this.wfcAnimating = false;
    this.syncSlidersFromGenome();
    this.refreshMetricsDom();
  }

  private syncSlidersFromGenome(): void {
    const setVal = (id: string, valId: string, v: number, digits = 1) => {
      const el = document.querySelector<HTMLInputElement>(id);
      const lbl = document.querySelector<HTMLSpanElement>(valId);
      if (el) el.value = String(v);
      if (lbl) lbl.textContent = digits === 0 ? String(Math.round(v)) : v.toFixed(digits);
    };
    const seedInput = document.querySelector<HTMLInputElement>('#input-seed');
    if (seedInput) seedInput.value = String(this.genome.seed);

    setVal('#sl-void', '#val-void', this.genome.weights.voidWeight);
    setVal('#sl-floor', '#val-floor', this.genome.weights.floorWeight);
    setVal('#sl-straight', '#val-straight', this.genome.weights.straightWeight);
    setVal('#sl-corner', '#val-corner', this.genome.weights.cornerWeight);
    setVal('#sl-junction', '#val-junction', this.genome.weights.junctionWeight);
    setVal('#sl-hazard', '#val-hazard', this.genome.hazardDensity, 2);
    setVal('#sl-enemies', '#val-enemies', this.genome.enemyCount, 0);
  }

  private refreshMetricsDom(): void {
    const m = this.currentDungeon.metrics;
    const solvBadge = document.querySelector('#badge-solvable')!;
    solvBadge.textContent = m.solvable ? '2-STAGE A* PROVED' : 'UNSOLVABLE';
    solvBadge.className = `badge ${m.solvable ? 'badge-pass' : 'badge-fail'}`;

    document.querySelector('#m-fitness')!.textContent = `${m.fitness.toFixed(1)} / 100`;
    document.querySelector('#m-path')!.textContent = m.solvable ? `${m.keyPathLength} + ${m.exitPathLength} = ${m.totalPathLength}` : 'NONE';
    document.querySelector('#m-linearity')!.textContent = m.linearity.toFixed(2);
    document.querySelector('#m-challenge')!.textContent = m.challenge.toFixed(2);
    document.querySelector('#m-astar')!.textContent = `${m.nodesExpanded} / ${m.solveMs.toFixed(2)}ms`;
    document.querySelector('#m-topo')!.textContent = `${Math.round(m.walkableRatio * 100)}% / ${m.loopCount} loops`;

    const qd = this.archive.getMetrics();
    document.querySelector('#m-evals')!.textContent = `${qd.evaluations} EVALS`;
    document.querySelector('#qd-cov')!.textContent = `${qd.filledCells}/${qd.totalCells} (${qd.coveragePct.toFixed(0)}%)`;
    document.querySelector('#qd-score')!.textContent = qd.qdScore.toFixed(0);
    document.querySelector('#qd-peak')!.textContent = qd.peakFitness.toFixed(1);
    document.querySelector('#qd-solv')!.textContent = `${qd.solvabilityPct.toFixed(0)}%`;
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const timeSec = now / 1000;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.add('hidden');
    }

    if (this.evolveRunning && this.mode === 'lab') {
      const res = this.archive.runBatch(4);
      if (res.newElites > 0) synthAudio.playEliteFound();
      this.refreshMetricsDom();
    }

    let gameSnap = null;
    if (this.mode === 'play' && this.gameSession) {
      gameSnap = this.gameSession.update(dt);
      this.updatePlayHud(gameSnap);
    }

    // Render Dungeon Viewport
    const dSize = resizeHiDpiCanvas(this.dungeonCanvas);
    const dCtx = this.dungeonCanvas.getContext('2d')!;
    if (this.wfcAnimating && this.wfcAnimSteps.length > 0) {
      this.wfcAnimTimer += dt;
      const stepDur = 0.025;
      while (this.wfcAnimTimer >= stepDur && this.wfcAnimIndex < this.wfcAnimSteps.length - 1) {
        this.wfcAnimTimer -= stepDur;
        this.wfcAnimIndex++;
        if (this.wfcAnimIndex % 3 === 0) {
          synthAudio.playCollapseTick(this.wfcAnimSteps[this.wfcAnimIndex].entropyBefore / 2.7);
        }
      }
      renderWfcStepFrame(
        dCtx,
        dSize.width,
        dSize.height,
        dSize.dpr,
        this.currentDungeon.width,
        this.currentDungeon.height,
        this.wfcAnimSteps[this.wfcAnimIndex],
        BIOMES[this.biomeId]
      );
      if (this.wfcAnimIndex >= this.wfcAnimSteps.length - 1) {
        this.wfcAnimating = false;
      }
    } else {
      renderDungeon(dCtx, dSize.width, dSize.height, dSize.dpr, this.currentDungeon, {
        showAStarPath: this.showAStarPath,
        showSockets: this.showSockets,
        showHeatZones: this.showHeatZones,
        timeSec,
        biome: BIOMES[this.biomeId],
        gameSnapshot: gameSnap
      });
    }

    // Render MAP-Elites Heatmap
    const hSize = resizeHiDpiCanvas(this.heatmapCanvas);
    renderMapElitesHeatmap(
      this.heatmapCanvas.getContext('2d')!,
      hSize.width,
      hSize.height,
      hSize.dpr,
      this.archive,
      this.selectedBin,
      this.hoverBin,
      BIOMES[this.biomeId]
    );

    // Render Expressive Range & Convergence Charts
    const cSize = resizeHiDpiCanvas(this.chartsCanvas);
    renderAnalyticsCharts(
      this.chartsCanvas.getContext('2d')!,
      cSize.width,
      cSize.height,
      cSize.dpr,
      this.archive,
      BIOMES[this.biomeId]
    );

    requestAnimationFrame(this.loop);
  };

  private updatePlayHud(snap: NonNullable<ReturnType<PlayableDungeonSession['getSnapshot']>>): void {
    document.querySelector('#hud-hp')!.textContent = `HP ${snap.hp}/${snap.maxHp}`;
    const keyEl = document.querySelector('#hud-key')!;
    keyEl.textContent = snap.hasKey ? 'KEY: ACQUIRED (REACH EXIT)' : 'KEY: FIND [K]';
    keyEl.className = snap.hasKey ? 'hud-key-ready' : 'hud-key';
    document.querySelector('#hud-gold')!.textContent = `GOLD: ${snap.gold}`;
    document.querySelector('#hud-dash')!.textContent =
      snap.dashCooldown <= 0 ? 'DASH READY' : `DASH ${snap.dashCooldown.toFixed(1)}s`;
    document.querySelector('#hud-time')!.textContent = `${snap.elapsedSec.toFixed(1)}s`;

    if (snap.status !== 'playing' && this.gameModal.classList.contains('hidden')) {
      this.gameModal.classList.remove('hidden');
      const titleEl = document.querySelector<HTMLElement>('#modal-title')!;
      titleEl.textContent = snap.status === 'won' ? 'DUNGEON ESCAPED' : 'DEFEATED IN THE GRID';
      titleEl.className = `modal-title ${snap.status === 'won' ? 'modal-win' : 'modal-loss'}`;
      document.querySelector('#modal-stats')!.textContent =
        `Time: ${snap.elapsedSec.toFixed(1)}s  |  Gold: ${snap.gold}  |  Sentinels Cleared: ${snap.kills}  |  Map Fitness: ${this.currentDungeon.metrics.fitness.toFixed(1)}`;
    }
  }

  private downloadTextFile(filename: string, content: string, mime: string): void {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast(`Exported ${filename}`);
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    this.toastTimer = 2.8;
  }
}

new AetherforgeApp(document.querySelector<HTMLElement>('#app')!);
