import { Mulberry32 } from '../core/prng';
import {
  buildTileWeightArray,
  DungeonGenome,
  TILE_COUNT,
  TileId,
  TILES
} from './tiles';

/** 0=N, 1=E, 2=S, 3=W */
export const DIR_DX = [0, 1, 0, -1] as const;
export const DIR_DY = [-1, 0, 1, 0] as const;
export const OPPOSITE_DIR = [2, 3, 0, 1] as const;

const ALL_TILES_MASK = (1 << TILE_COUNT) - 1;

/**
 * Precomputed neighbor compatibility bitmasks:
 * COMPAT_MASKS[tileId][dir] = bitmask of valid tiles at neighbor in direction `dir`.
 */
const COMPAT_MASKS: number[][] = (() => {
  const table: number[][] = Array.from({ length: TILE_COUNT }, () => [0, 0, 0, 0]);
  for (let a = 0; a < TILE_COUNT; a++) {
    for (let dir = 0; dir < 4; dir++) {
      const opp = OPPOSITE_DIR[dir];
      let mask = 0;
      for (let b = 0; b < TILE_COUNT; b++) {
        if (TILES[a].sockets[dir] === TILES[b].sockets[opp]) {
          mask |= 1 << b;
        }
      }
      table[a][dir] = mask;
    }
  }
  return table;
})();

export interface WfcStep {
  readonly stepIndex: number;
  readonly cellIndex: number;
  readonly tileId: TileId;
  readonly entropyBefore: number;
  readonly candidateCounts: Uint8Array;
  readonly collapsedGrid: Int8Array;
}

export interface WfcResult {
  readonly width: number;
  readonly height: number;
  readonly grid: TileId[];
  readonly contradictions: number;
  readonly attempts: number;
  readonly elapsedMs: number;
  readonly steps: WfcStep[];
  readonly succeeded: boolean;
}

function popCount(mask: number): number {
  let n = mask >>> 0;
  let c = 0;
  while (n !== 0) {
    n &= n - 1;
    c++;
  }
  return c;
}

function singleTileFromMask(mask: number): TileId {
  for (let t = 0; t < TILE_COUNT; t++) {
    if ((mask & (1 << t)) !== 0) return t as TileId;
  }
  return TileId.VOID;
}

function computeShannonEntropy(mask: number, weights: Float64Array, wLogW: Float64Array): number {
  let sumW = 0;
  let sumWLogW = 0;
  for (let t = 0; t < TILE_COUNT; t++) {
    if ((mask & (1 << t)) !== 0) {
      sumW += weights[t];
      sumWLogW += wLogW[t];
    }
  }
  if (sumW <= 0) return 0;
  return Math.log(sumW) - sumWLogW / sumW;
}

function sampleWeightedTile(mask: number, weights: Float64Array, rng: Mulberry32): TileId {
  let total = 0;
  for (let t = 0; t < TILE_COUNT; t++) {
    if ((mask & (1 << t)) !== 0) total += weights[t];
  }
  let r = rng.next() * total;
  for (let t = 0; t < TILE_COUNT; t++) {
    if ((mask & (1 << t)) !== 0) {
      r -= weights[t];
      if (r <= 0) return t as TileId;
    }
  }
  return singleTileFromMask(mask);
}

/**
 * Runs Wave Function Collapse (Shannon Entropy minimum heuristic + AC-3 constraint propagation)
 * with perimeter VOID containment and automatic contradiction restarts.
 */
export function runWfc(
  width: number,
  height: number,
  genome: DungeonGenome,
  options?: { recordSteps?: boolean; maxAttempts?: number }
): WfcResult {
  const tStart = performance.now();
  const maxAttempts = options?.maxAttempts ?? 10;
  const recordSteps = options?.recordSteps ?? false;

  const weights = buildTileWeightArray(genome.weights);
  const wLogW = new Float64Array(TILE_COUNT);
  for (let i = 0; i < TILE_COUNT; i++) {
    wLogW[i] = weights[i] * Math.log(weights[i]);
  }

  let totalContradictions = 0;
  const totalCells = width * height;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const rng = new Mulberry32((genome.seed + (attempt - 1) * 7919) >>> 0);
    const domains = new Int32Array(totalCells);
    domains.fill(ALL_TILES_MASK);
    const collapsed = new Int8Array(totalCells);
    collapsed.fill(-1);

    const queue: number[] = [];
    const steps: WfcStep[] = [];
    let contradiction = false;

    const propagate = (): boolean => {
      let head = 0;
      while (head < queue.length) {
        const idx = queue[head++];
        const cx = idx % width;
        const cy = (idx / width) | 0;
        const domain = domains[idx];

        for (let dir = 0; dir < 4; dir++) {
          const nx = cx + DIR_DX[dir];
          const ny = cy + DIR_DY[dir];
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

          const nIdx = ny * width + nx;
          let allowed = 0;
          for (let t = 0; t < TILE_COUNT; t++) {
            if ((domain & (1 << t)) !== 0) {
              allowed |= COMPAT_MASKS[t][dir];
            }
          }

          const prevDomain = domains[nIdx];
          const nextDomain = prevDomain & allowed;
          if (nextDomain === 0) {
            return false;
          }
          if (nextDomain !== prevDomain) {
            domains[nIdx] = nextDomain;
            if (popCount(nextDomain) === 1 && collapsed[nIdx] === -1) {
              collapsed[nIdx] = singleTileFromMask(nextDomain);
            }
            queue.push(nIdx);
          }
        }
      }
      queue.length = 0;
      return true;
    };

    // Enforce solid outer dungeon walls around the perimeter
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
          const idx = y * width + x;
          domains[idx] = 1 << TileId.VOID;
          collapsed[idx] = TileId.VOID;
          queue.push(idx);
        }
      }
    }

    if (!propagate()) {
      totalContradictions++;
      continue;
    }

    let stepIndex = 0;
    while (true) {
      let bestIdx = -1;
      let bestEntropy = Infinity;

      for (let idx = 0; idx < totalCells; idx++) {
        if (collapsed[idx] !== -1) continue;
        const mask = domains[idx];
        const count = popCount(mask);
        if (count === 0) {
          contradiction = true;
          break;
        }
        if (count === 1) {
          collapsed[idx] = singleTileFromMask(mask);
          continue;
        }
        const ent = computeShannonEntropy(mask, weights, wLogW) + rng.next() * 1e-4;
        if (ent < bestEntropy) {
          bestEntropy = ent;
          bestIdx = idx;
        }
      }

      if (contradiction) break;
      if (bestIdx === -1) break;

      const chosen = sampleWeightedTile(domains[bestIdx], weights, rng);
      domains[bestIdx] = 1 << chosen;
      collapsed[bestIdx] = chosen;
      queue.length = 0;
      queue.push(bestIdx);

      if (!propagate()) {
        contradiction = true;
        break;
      }

      if (recordSteps) {
        const counts = new Uint8Array(totalCells);
        for (let i = 0; i < totalCells; i++) counts[i] = popCount(domains[i]);
        steps.push({
          stepIndex: stepIndex++,
          cellIndex: bestIdx,
          tileId: chosen,
          entropyBefore: bestEntropy,
          candidateCounts: counts,
          collapsedGrid: new Int8Array(collapsed)
        });
      }
    }

    if (contradiction) {
      totalContradictions++;
      continue;
    }

    const finalGrid: TileId[] = new Array(totalCells);
    for (let i = 0; i < totalCells; i++) {
      finalGrid[i] = (collapsed[i] >= 0 ? collapsed[i] : TileId.VOID) as TileId;
    }

    return {
      width,
      height,
      grid: finalGrid,
      contradictions: totalContradictions,
      attempts: attempt,
      elapsedMs: performance.now() - tStart,
      steps,
      succeeded: true
    };
  }

  // Fallback safe room if maxAttempts exhausted
  const fallback: TileId[] = new Array(totalCells).fill(TileId.VOID);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      fallback[y * width + x] = TileId.FLOOR;
    }
  }

  return {
    width,
    height,
    grid: fallback,
    contradictions: totalContradictions,
    attempts: maxAttempts,
    elapsedMs: performance.now() - tStart,
    steps: [],
    succeeded: false
  };
}

/** Verifies every adjacent pair of tiles strictly satisfies socket compatibility. */
export function verifyWfcAdjacency(grid: readonly TileId[], width: number, height: number): boolean {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = TILES[grid[y * width + x]];
      if (x + 1 < width) {
        const b = TILES[grid[y * width + (x + 1)]];
        if (a.sockets[1] !== b.sockets[3]) return false;
      }
      if (y + 1 < height) {
        const b = TILES[grid[(y + 1) * width + x]];
        if (a.sockets[2] !== b.sockets[0]) return false;
      }
    }
  }
  return true;
}
