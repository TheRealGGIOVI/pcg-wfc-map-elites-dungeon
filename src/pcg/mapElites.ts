import { Mulberry32 } from '../core/prng';
import { analyzeAndPopulateDungeon, EvaluatedDungeon } from './analyzer';
import {
  createRandomGenome,
  crossoverGenomes,
  DungeonGenome,
  mutateGenome
} from './tiles';
import { runWfc } from './wfc';

export interface EliteEntry {
  readonly binX: number;
  readonly binY: number;
  readonly evaluationIndex: number;
  readonly dungeon: EvaluatedDungeon;
}

export interface QdHistoryPoint {
  readonly evaluations: number;
  readonly qdScore: number;
  readonly coveragePct: number;
  readonly peakFitness: number;
}

export interface ScatterSample {
  readonly linearity: number;
  readonly challenge: number;
  readonly fitness: number;
  readonly solvable: boolean;
}

export interface ArchiveMetrics {
  readonly evaluations: number;
  readonly solvableCount: number;
  readonly filledCells: number;
  readonly totalCells: number;
  readonly coveragePct: number;
  readonly qdScore: number;
  readonly peakFitness: number;
  readonly solvabilityPct: number;
}

/**
 * MAP-Elites Quality-Diversity Archive partitioning the behavioral space into
 * a 2D Linearity (X) × Challenge (Y) grid while maximizing dungeon quality fitness.
 */
export class MapElitesArchive {
  readonly binsPerAxis: number;
  readonly dungeonWidth: number;
  readonly dungeonHeight: number;

  private rng: Mulberry32;
  private grid: (EliteEntry | null)[][];
  private filledElites: EliteEntry[] = [];

  evaluations = 0;
  solvableCount = 0;
  readonly history: QdHistoryPoint[] = [];
  readonly scatterSamples: ScatterSample[] = [];

  constructor(binsPerAxis = 10, dungeonWidth = 15, dungeonHeight = 15, seed = 4242) {
    this.binsPerAxis = binsPerAxis;
    this.dungeonWidth = dungeonWidth;
    this.dungeonHeight = dungeonHeight;
    this.rng = new Mulberry32(seed);
    this.grid = Array.from({ length: binsPerAxis }, () => Array<EliteEntry | null>(binsPerAxis).fill(null));
  }

  reset(seed = 4242): void {
    this.rng = new Mulberry32(seed);
    this.grid = Array.from({ length: this.binsPerAxis }, () =>
      Array<EliteEntry | null>(this.binsPerAxis).fill(null)
    );
    this.filledElites = [];
    this.evaluations = 0;
    this.solvableCount = 0;
    this.history.length = 0;
    this.scatterSamples.length = 0;
  }

  getCell(binX: number, binY: number): EliteEntry | null {
    return this.grid[binY]?.[binX] ?? null;
  }

  getAllElites(): readonly EliteEntry[] {
    return this.filledElites;
  }

  getRandomElite(): EliteEntry | null {
    if (this.filledElites.length === 0) return null;
    return this.filledElites[this.rng.nextInt(0, this.filledElites.length)];
  }

  /**
   * Selects a high-fitness elite closest to `targetBinY` (Challenge row 0..binsPerAxis-1),
   * powering MAP-Elites-driven Endless Descent difficulty progression.
   */
  getEliteForChallengeRow(targetBinY: number, excludeSeed?: number): EliteEntry | null {
    if (this.filledElites.length === 0) return null;
    const clampedRow = Math.min(this.binsPerAxis - 1, Math.max(0, Math.round(targetBinY)));

    for (let delta = 0; delta < this.binsPerAxis; delta++) {
      const candidateRows = delta === 0 ? [clampedRow] : [clampedRow + delta, clampedRow - delta];
      const pool: EliteEntry[] = [];
      for (const r of candidateRows) {
        if (r < 0 || r >= this.binsPerAxis) continue;
        for (let bx = 0; bx < this.binsPerAxis; bx++) {
          const entry = this.grid[r][bx];
          if (entry) pool.push(entry);
        }
      }
      if (pool.length === 0) continue;

      const filtered = excludeSeed !== undefined ? pool.filter((e) => e.dungeon.genome.seed !== excludeSeed) : pool;
      const source = filtered.length > 0 ? filtered : pool;
      source.sort((a, b) => b.dungeon.metrics.fitness - a.dungeon.metrics.fitness);
      const topN = Math.min(3, source.length);
      return source[this.rng.nextInt(0, topN)];
    }

    return this.getRandomElite();
  }

  /** Executes a single MAP-Elites generate -> verify -> archive step. */
  step(): { evaluated: EvaluatedDungeon; improved: boolean; binX: number; binY: number } {
    this.evaluations++;

    let genome: DungeonGenome;
    if (this.evaluations <= 16 || this.filledElites.length === 0) {
      genome = createRandomGenome(this.rng);
    } else if (this.filledElites.length >= 2 && this.rng.next() < 0.35) {
      const a = this.rng.pick(this.filledElites).dungeon.genome;
      const b = this.rng.pick(this.filledElites).dungeon.genome;
      genome = mutateGenome(crossoverGenomes(a, b, this.rng), this.rng);
    } else {
      const parent = this.rng.pick(this.filledElites).dungeon.genome;
      genome = mutateGenome(parent, this.rng);
    }

    const wfc = runWfc(this.dungeonWidth, this.dungeonHeight, genome, { recordSteps: false, maxAttempts: 8 });
    const evaluated = analyzeAndPopulateDungeon(wfc, genome);

    if (evaluated.metrics.solvable) {
      this.solvableCount++;
    }

    if (this.scatterSamples.length >= 600) {
      this.scatterSamples.shift();
    }
    this.scatterSamples.push({
      linearity: evaluated.metrics.linearity,
      challenge: evaluated.metrics.challenge,
      fitness: evaluated.metrics.fitness,
      solvable: evaluated.metrics.solvable
    });

    const binX = Math.min(this.binsPerAxis - 1, Math.max(0, Math.floor(evaluated.metrics.linearity * this.binsPerAxis)));
    const binY = Math.min(this.binsPerAxis - 1, Math.max(0, Math.floor(evaluated.metrics.challenge * this.binsPerAxis)));

    let improved = false;
    if (evaluated.metrics.solvable && evaluated.metrics.fitness > 0) {
      const existing = this.grid[binY][binX];
      if (!existing || evaluated.metrics.fitness > existing.dungeon.metrics.fitness) {
        const entry: EliteEntry = {
          binX,
          binY,
          evaluationIndex: this.evaluations,
          dungeon: evaluated
        };
        this.grid[binY][binX] = entry;
        this.rebuildEliteList();
        improved = true;
      }
    }

    if (this.evaluations === 1 || this.evaluations % 10 === 0 || improved) {
      const m = this.getMetrics();
      this.history.push({
        evaluations: this.evaluations,
        qdScore: m.qdScore,
        coveragePct: m.coveragePct,
        peakFitness: m.peakFitness
      });
    }

    return { evaluated, improved, binX, binY };
  }

  runBatch(count: number): { lastEvaluated: EvaluatedDungeon | null; newElites: number } {
    let lastEvaluated: EvaluatedDungeon | null = null;
    let newElites = 0;
    for (let i = 0; i < count; i++) {
      const res = this.step();
      lastEvaluated = res.evaluated;
      if (res.improved) newElites++;
    }
    return { lastEvaluated, newElites };
  }

  getMetrics(): ArchiveMetrics {
    const totalCells = this.binsPerAxis * this.binsPerAxis;
    let qdScore = 0;
    let peakFitness = 0;

    for (const elite of this.filledElites) {
      qdScore += elite.dungeon.metrics.fitness;
      if (elite.dungeon.metrics.fitness > peakFitness) {
        peakFitness = elite.dungeon.metrics.fitness;
      }
    }

    return {
      evaluations: this.evaluations,
      solvableCount: this.solvableCount,
      filledCells: this.filledElites.length,
      totalCells,
      coveragePct: (this.filledElites.length / totalCells) * 100,
      qdScore,
      peakFitness,
      solvabilityPct: this.evaluations > 0 ? (this.solvableCount / this.evaluations) * 100 : 0
    };
  }

  exportCsv(): string {
    const lines = [
      'BinX,BinY,Linearity,Challenge,Fitness,WalkableTiles,LoopCount,PathLength,AStarNodes,SolveMs,WfcMs,Contradictions,EnemyCount,TrapCount'
    ];
    for (const e of this.filledElites) {
      const m = e.dungeon.metrics;
      const ent = e.dungeon.entities;
      lines.push(
        [
          e.binX,
          e.binY,
          m.linearity.toFixed(4),
          m.challenge.toFixed(4),
          m.fitness.toFixed(2),
          m.walkableCount,
          m.loopCount,
          m.totalPathLength,
          m.nodesExpanded,
          m.solveMs.toFixed(4),
          m.wfcMs.toFixed(4),
          m.contradictions,
          ent.enemies.length,
          ent.traps.length
        ].join(',')
      );
    }
    return lines.join('\n');
  }

  exportJson(): string {
    return JSON.stringify(
      {
        generatedAtUtc: new Date().toISOString(),
        config: {
          binsPerAxis: this.binsPerAxis,
          dungeonWidth: this.dungeonWidth,
          dungeonHeight: this.dungeonHeight
        },
        summary: this.getMetrics(),
        qdCurve: this.history,
        elites: this.filledElites.map((e) => ({
          binX: e.binX,
          binY: e.binY,
          evaluationIndex: e.evaluationIndex,
          genome: e.dungeon.genome,
          metrics: e.dungeon.metrics
        }))
      },
      null,
      2
    );
  }

  private rebuildEliteList(): void {
    const next: EliteEntry[] = [];
    for (let y = 0; y < this.binsPerAxis; y++) {
      for (let x = 0; x < this.binsPerAxis; x++) {
        const c = this.grid[y][x];
        if (c) next.push(c);
      }
    }
    this.filledElites = next;
  }
}
