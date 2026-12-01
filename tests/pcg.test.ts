import { describe, expect, it } from 'vitest';
import { hashSeed, Mulberry32 } from '../src/core/prng';
import { analyzeAndPopulateDungeon } from '../src/pcg/analyzer';
import { canStepBetween, findPathAStar } from '../src/pcg/astar';
import { MapElitesArchive } from '../src/pcg/mapElites';
import { applyMixedInitiativeEdit, createDefaultGenome, TileId, TILES } from '../src/pcg/tiles';
import { runWfc, verifyWfcAdjacency } from '../src/pcg/wfc';

describe('AETHERFORGE PCG Engine', () => {
  it('Mulberry32 PRNG produces deterministic sequences for identical seeds', () => {
    const a = new Mulberry32(hashSeed('aetherforge'));
    const b = new Mulberry32(hashSeed('aetherforge'));
    const seqA = Array.from({ length: 12 }, () => a.next());
    const seqB = Array.from({ length: 12 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('WFC produces strict socket-compatible grids with VOID perimeter', () => {
    const genome = createDefaultGenome(1024);
    const wfc = runWfc(15, 15, genome);
    expect(wfc.succeeded).toBe(true);
    expect(verifyWfcAdjacency(wfc.grid, 15, 15)).toBe(true);

    for (let x = 0; x < 15; x++) {
      expect(wfc.grid[x]).toBe(TileId.VOID);
      expect(wfc.grid[14 * 15 + x]).toBe(TileId.VOID);
    }
    for (let y = 0; y < 15; y++) {
      expect(wfc.grid[y * 15]).toBe(TileId.VOID);
      expect(wfc.grid[y * 15 + 14]).toBe(TileId.VOID);
    }
  });

  it('WFC recordSteps captures Shannon entropy progression and matches final grid', () => {
    const genome = createDefaultGenome(4096);
    const wfc = runWfc(11, 11, genome, { recordSteps: true });
    expect(wfc.succeeded).toBe(true);
    expect(wfc.steps.length).toBeGreaterThan(5);

    const lastStep = wfc.steps[wfc.steps.length - 1];
    for (let i = 0; i < wfc.grid.length; i++) {
      expect(lastStep.collapsedGrid[i]).toBe(wfc.grid[i]);
    }
  });

  it('Socket-aware A* blocks sideways movement between parallel corridors', () => {
    // Two parallel East-West corridors stacked vertically (N/S sockets are 0)
    const grid: TileId[] = [
      TileId.VOID, TileId.VOID, TileId.VOID, TileId.VOID,
      TileId.VOID, TileId.CORRIDOR_H, TileId.CORRIDOR_H, TileId.VOID,
      TileId.VOID, TileId.CORRIDOR_H, TileId.CORRIDOR_H, TileId.VOID,
      TileId.VOID, TileId.VOID, TileId.VOID, TileId.VOID
    ];

    expect(canStepBetween(grid, 4, 4, 1, 1, 1)).toBe(true); // East along corridor
    expect(canStepBetween(grid, 4, 4, 1, 1, 2)).toBe(false); // South across wall!

    const res = findPathAStar(grid, 4, 4, { x: 1, y: 1 }, { x: 1, y: 2 });
    expect(res.found).toBe(false);
  });

  it('Socket-aware A* finds shortest detour around walls and avoids isolated start-exit block', () => {
    const grid: TileId[] = [
      TileId.VOID, TileId.VOID, TileId.VOID, TileId.VOID, TileId.VOID,
      TileId.VOID, TileId.FLOOR, TileId.FLOOR, TileId.FLOOR, TileId.VOID,
      TileId.VOID, TileId.FLOOR, TileId.VOID, TileId.FLOOR, TileId.VOID,
      TileId.VOID, TileId.FLOOR, TileId.FLOOR, TileId.FLOOR, TileId.VOID,
      TileId.VOID, TileId.VOID, TileId.VOID, TileId.VOID, TileId.VOID
    ];

    const res = findPathAStar(grid, 5, 5, { x: 1, y: 1 }, { x: 3, y: 3 });
    expect(res.found).toBe(true);
    expect(res.path.length).toBe(5);
  });

  it('Analyzer computes valid Expressive Range bounds and 2-stage solvability proof', () => {
    const genome = createDefaultGenome(8888);
    const wfc = runWfc(15, 15, genome);
    const evaluated = analyzeAndPopulateDungeon(wfc, genome);

    expect(evaluated.metrics.linearity).toBeGreaterThanOrEqual(0);
    expect(evaluated.metrics.linearity).toBeLessThanOrEqual(1);
    expect(evaluated.metrics.challenge).toBeGreaterThanOrEqual(0);
    expect(evaluated.metrics.challenge).toBeLessThanOrEqual(1);
    if (evaluated.metrics.solvable) {
      expect(evaluated.pathToKey.found).toBe(true);
      expect(evaluated.pathToExit.found).toBe(true);
      expect(evaluated.metrics.fitness).toBeGreaterThan(0);
    }
  });

  it('MAP-Elites grows QD-Score & Coverage over batches and preserves elitism', () => {
    const archive = new MapElitesArchive(10, 15, 15, 12345);
    archive.runBatch(25);
    const m1 = archive.getMetrics();
    archive.runBatch(75);
    const m2 = archive.getMetrics();

    expect(m2.evaluations).toBe(100);
    expect(m2.filledCells).toBeGreaterThanOrEqual(m1.filledCells);
    expect(m2.qdScore).toBeGreaterThanOrEqual(m1.qdScore);
    expect(m2.peakFitness).toBeGreaterThanOrEqual(m1.peakFitness);
    expect(m2.filledCells).toBeGreaterThan(5);
  });

  it('MAP-Elites exports valid CSV and JSON telemetry', () => {
    const archive = new MapElitesArchive(10, 11, 11, 999);
    archive.runBatch(30);

    const csv = archive.exportCsv();
    const json = archive.exportJson();

    expect(csv.startsWith('BinX,BinY,Linearity,Challenge,Fitness')).toBe(true);
    const parsed = JSON.parse(json) as { summary: { evaluations: number }; elites: unknown[] };
    expect(parsed.summary.evaluations).toBe(30);
    expect(parsed.elites.length).toBe(archive.getMetrics().filledCells);
  });

  it('Empirical scaling benchmark across 11x11, 15x15, and 19x19', () => {
    const sizes = [11, 15, 19];
    const summary: string[] = [];

    for (const s of sizes) {
      const archive = new MapElitesArchive(10, s, s, 4242 + s);
      const t0 = performance.now();
      archive.runBatch(100);
      const elapsed = performance.now() - t0;
      const m = archive.getMetrics();
      summary.push(
        `${s}x${s}: ${elapsed.toFixed(1)}ms (${(elapsed / 100).toFixed(2)}ms/eval) | Cov ${m.coveragePct.toFixed(0)}% | QD ${m.qdScore.toFixed(0)} | Peak ${m.peakFitness.toFixed(1)} | Solv ${m.solvabilityPct.toFixed(0)}%`
      );
      expect(m.filledCells).toBeGreaterThan(3);
    }

    // Printed for verifiable README benchmark capture
    console.info('[AETHERFORGE BENCHMARK]\n' + summary.join('\n'));
  }, 15000);

  it('MapElitesArchive.getEliteForChallengeRow selects appropriate difficulty tiers for Endless Descent', () => {
    const archive = new MapElitesArchive(10, 15, 15, 5151);
    archive.runBatch(80);
    const low = archive.getEliteForChallengeRow(1);
    const high = archive.getEliteForChallengeRow(8);

    expect(low).not.toBeNull();
    expect(high).not.toBeNull();
    if (low && high) {
      expect(high.dungeon.metrics.challenge).toBeGreaterThanOrEqual(low.dungeon.metrics.challenge);
    }
  });

  it('applyMixedInitiativeEdit carves/walls interior tiles and preserves border & A* solvability', () => {
    const grid = Array<TileId>(25).fill(TileId.FLOOR);
    for (let x = 0; x < 5; x++) {
      grid[x] = TileId.VOID;
      grid[20 + x] = TileId.VOID;
    }
    for (let y = 0; y < 5; y++) {
      grid[y * 5] = TileId.VOID;
      grid[y * 5 + 4] = TileId.VOID;
    }

    const walled = applyMixedInitiativeEdit(grid, 5, 5, 2, 2, false);
    expect(walled[2 * 5 + 2]).toBe(TileId.VOID);
    expect(walled[0]).toBe(TileId.VOID);

    const carved = applyMixedInitiativeEdit(walled, 5, 5, 2, 2, true);
    expect(TILES[carved[2 * 5 + 2]].walkable).toBe(true);

    const path = findPathAStar(carved, 5, 5, { x: 1, y: 1 }, { x: 3, y: 3 });
    expect(path.found).toBe(true);
  });
});
