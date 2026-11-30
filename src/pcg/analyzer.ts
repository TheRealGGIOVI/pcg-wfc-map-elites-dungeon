import { Mulberry32 } from '../core/prng';
import { AStarResult, canStepBetween, findPathAStar, Vec2 } from './astar';
import { DungeonGenome, TILE_COUNT, TileId, TILES } from './tiles';
import { DIR_DX, DIR_DY, WfcResult } from './wfc';

export interface DungeonEntities {
  readonly start: Vec2;
  readonly keyPos: Vec2;
  readonly exitPos: Vec2;
  readonly treasures: Vec2[];
  readonly traps: Vec2[];
  readonly enemies: Vec2[];
}

export interface DungeonMetrics {
  readonly solvable: boolean;
  readonly linearity: number;
  readonly challenge: number;
  readonly fitness: number;
  readonly walkableCount: number;
  readonly walkableRatio: number;
  readonly deadEndRatio: number;
  readonly loopCount: number;
  readonly totalPathLength: number;
  readonly keyPathLength: number;
  readonly exitPathLength: number;
  readonly nodesExpanded: number;
  readonly solveMs: number;
  readonly wfcMs: number;
  readonly contradictions: number;
}

export interface EvaluatedDungeon {
  readonly width: number;
  readonly height: number;
  readonly genome: DungeonGenome;
  readonly grid: TileId[];
  readonly reachableMask: Uint8Array;
  readonly entities: DungeonEntities;
  readonly pathToKey: AStarResult;
  readonly pathToExit: AStarResult;
  readonly metrics: DungeonMetrics;
}

function bfsDistances(
  grid: readonly TileId[],
  width: number,
  height: number,
  sourceIdx: number
): { dist: Int32Array; visited: number[]; farthestIdx: number } {
  const dist = new Int32Array(width * height);
  dist.fill(-1);
  const visited: number[] = [];
  const queue: number[] = [sourceIdx];
  dist[sourceIdx] = 0;

  let head = 0;
  let farthestIdx = sourceIdx;

  while (head < queue.length) {
    const idx = queue[head++];
    visited.push(idx);
    if (dist[idx] > dist[farthestIdx]) {
      farthestIdx = idx;
    }

    const cx = idx % width;
    const cy = (idx / width) | 0;
    for (let dir = 0; dir < 4; dir++) {
      if (!canStepBetween(grid, width, height, cx, cy, dir)) continue;
      const nx = cx + DIR_DX[dir];
      const ny = cy + DIR_DY[dir];
      const nIdx = ny * width + nx;
      if (dist[nIdx] === -1) {
        dist[nIdx] = dist[idx] + 1;
        queue.push(nIdx);
      }
    }
  }

  return { dist, visited, farthestIdx };
}

function idxToVec(idx: number, width: number): Vec2 {
  return { x: idx % width, y: (idx / width) | 0 };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Evaluates a collapsed WFC dungeon grid:
 * - Extracts the largest socket-connected navigable component
 * - Places Start, Arcane Key, and Exit Portal using graph diameter
 * - Verifies strict 2-stage solvability (Start -> Key -> Exit) via A*
 * - Computes Expressive Range descriptors (Linearity vs Challenge) and Fitness
 */
export function analyzeAndPopulateDungeon(wfc: WfcResult, genome: DungeonGenome): EvaluatedDungeon {
  const { width, height, grid } = wfc;
  const total = width * height;
  const seen = new Uint8Array(total);
  let mainComponent: number[] = [];
  let totalWalkable = 0;

  for (let i = 0; i < total; i++) {
    if (!TILES[grid[i]].walkable) continue;
    totalWalkable++;
    if (seen[i]) continue;

    const comp = bfsDistances(grid, width, height, i).visited;
    for (const c of comp) seen[c] = 1;
    if (comp.length > mainComponent.length) {
      mainComponent = comp;
    }
  }

  const reachableMask = new Uint8Array(total);
  for (const idx of mainComponent) reachableMask[idx] = 1;

  if (mainComponent.length < 6) {
    const dummy = { x: 1, y: 1 };
    const failPath: AStarResult = { found: false, path: [], cost: Infinity, nodesExpanded: 0, elapsedMs: 0 };
    return {
      width,
      height,
      genome,
      grid,
      reachableMask,
      entities: { start: dummy, keyPos: dummy, exitPos: dummy, treasures: [], traps: [], enemies: [] },
      pathToKey: failPath,
      pathToExit: failPath,
      metrics: {
        solvable: false,
        linearity: 0,
        challenge: 0,
        fitness: 0,
        walkableCount: mainComponent.length,
        walkableRatio: mainComponent.length / total,
        deadEndRatio: 0,
        loopCount: 0,
        totalPathLength: 0,
        keyPathLength: 0,
        exitPathLength: 0,
        nodesExpanded: 0,
        solveMs: 0,
        wfcMs: wfc.elapsedMs,
        contradictions: wfc.contradictions
      }
    };
  }

  // Graph diameter via double-BFS -> Start & Exit
  const pass1 = bfsDistances(grid, width, height, mainComponent[0]);
  const startIdx = pass1.farthestIdx;
  const fromStart = bfsDistances(grid, width, height, startIdx);
  const exitIdx = fromStart.farthestIdx;
  const fromExit = bfsDistances(grid, width, height, exitIdx);

  const start = idxToVec(startIdx, width);
  const exitPos = idxToVec(exitIdx, width);

  // Choose Arcane Key maximizing detour & valuing side rooms without blocking Exit
  let bestKeyIdx = mainComponent[Math.floor(mainComponent.length / 2)];
  let bestKeyScore = -Infinity;
  for (const idx of mainComponent) {
    if (idx === startIdx || idx === exitIdx) continue;
    const dS = fromStart.dist[idx];
    const dE = fromExit.dist[idx];
    if (dS < 2 || dE < 2) continue;

    let bonus = 0;
    if (grid[idx] === TileId.TREASURE_ROOM) bonus += 4;
    if (grid[idx] === TileId.PILLAR_ROOM) bonus += 2;
    const score = dS + dE + bonus;
    if (score > bestKeyScore) {
      bestKeyScore = score;
      bestKeyIdx = idx;
    }
  }

  const keyPos = idxToVec(bestKeyIdx, width);

  // Two-stage A* verification: reach Key without needing Exit, then reach Exit
  let pathToKey = findPathAStar(grid, width, height, start, keyPos, exitPos);
  if (!pathToKey.found) {
    pathToKey = findPathAStar(grid, width, height, start, keyPos);
  }
  const pathToExit = findPathAStar(grid, width, height, keyPos, exitPos);

  const solvable = pathToKey.found && pathToExit.found && mainComponent.length >= 10;

  // Topology statistics inside main connected component
  let corridorNarrowCount = 0;
  let deadEndCount = 0;
  let edgeSum = 0;
  const degrees = new Map<number, number>();

  for (const idx of mainComponent) {
    const cx = idx % width;
    const cy = (idx / width) | 0;
    let deg = 0;
    for (let dir = 0; dir < 4; dir++) {
      if (canStepBetween(grid, width, height, cx, cy, dir)) deg++;
    }
    degrees.set(idx, deg);
    edgeSum += deg;
    if (deg <= 1) deadEndCount++;
    if (deg <= 2) corridorNarrowCount++;
  }

  const edgeCount = edgeSum / 2;
  const loopCount = Math.max(0, edgeCount - mainComponent.length + 1);
  const walkableRatio = mainComponent.length / Math.max(1, (width - 2) * (height - 2));
  const deadEndRatio = deadEndCount / Math.max(1, mainComponent.length);

  // Populate Traps, Treasures, Enemies
  const rng = new Mulberry32((genome.seed ^ 0x517cc1b7) >>> 0);
  const reserved = new Set<number>([startIdx, bestKeyIdx, exitIdx]);

  const treasures: Vec2[] = [];
  const traps: Vec2[] = [];
  const enemies: Vec2[] = [];

  const candidateTreasure: number[] = [];
  const candidateTraps: number[] = [];
  const candidateEnemies: number[] = [];

  for (const idx of mainComponent) {
    if (reserved.has(idx)) continue;
    const deg = degrees.get(idx) ?? 2;
    const t = grid[idx];
    const distFromStart = fromStart.dist[idx];

    if (t === TileId.TREASURE_ROOM || deg === 1) {
      candidateTreasure.push(idx);
    }
    if (t === TileId.TRAP_CHAMBER || (deg >= 2 && distFromStart >= 2)) {
      candidateTraps.push(idx);
    }
    if (distFromStart >= 4) {
      candidateEnemies.push(idx);
    }
  }

  const shuffle = (arr: number[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = rng.nextInt(0, i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
  };

  shuffle(candidateTreasure);
  shuffle(candidateTraps);
  shuffle(candidateEnemies);

  const desiredTreasures = Math.min(5, Math.max(2, Math.round(mainComponent.length * 0.055)));
  for (let i = 0; i < candidateTreasure.length && treasures.length < desiredTreasures; i++) {
    const idx = candidateTreasure[i];
    if (!reserved.has(idx)) {
      reserved.add(idx);
      treasures.push(idxToVec(idx, width));
    }
  }

  const desiredTraps = Math.min(
    Math.floor(mainComponent.length * 0.25),
    Math.max(1, Math.round(mainComponent.length * genome.hazardDensity * 0.45))
  );
  for (let i = 0; i < candidateTraps.length && traps.length < desiredTraps; i++) {
    const idx = candidateTraps[i];
    if (reserved.has(idx)) continue;
    reserved.add(idx);
    traps.push(idxToVec(idx, width));
  }

  const desiredEnemies = Math.min(candidateEnemies.length, Math.max(1, Math.round(genome.enemyCount)));
  for (let i = 0; i < candidateEnemies.length && enemies.length < desiredEnemies; i++) {
    const idx = candidateEnemies[i];
    if (reserved.has(idx)) continue;
    reserved.add(idx);
    enemies.push(idxToVec(idx, width));
  }

  const keyLen = pathToKey.found ? pathToKey.path.length : 0;
  const exitLen = pathToExit.found ? pathToExit.path.length : 0;
  const totalPathLength = keyLen + exitLen;

  // Expressive Range metrics in [0, 1]
  const narrowShare = corridorNarrowCount / Math.max(1, mainComponent.length);
  const pathStretch = clamp01(totalPathLength / Math.max(8, mainComponent.length * 0.95));
  const linearity = clamp01(narrowShare * 0.6 + pathStretch * 0.4);

  const enemyPressure = clamp01(enemies.length / 8);
  const trapPressure = clamp01(traps.length / Math.max(4, mainComponent.length * 0.22));
  const lengthPressure = clamp01((totalPathLength - 6) / Math.max(12, width * 2.1));
  const challenge = clamp01(enemyPressure * 0.45 + trapPressure * 0.32 + lengthPressure * 0.23);

  // Quality Fitness in [0, 100]
  let fitness = 0;
  if (solvable && walkableRatio >= 0.18 && walkableRatio <= 0.88) {
    const ratioScore = 30 * (1 - clamp01(Math.abs(walkableRatio - 0.50) / 0.36));
    const pathScore = 28 * clamp01(totalPathLength / Math.max(10, width * 1.45));
    const loopScore = 16 * clamp01(loopCount / 8);
    const connectivityRatio = mainComponent.length / Math.max(1, totalWalkable);
    const connectivityScore = 16 * connectivityRatio;
    const treasureScore = 10 * clamp01(treasures.length / 4);
    const contradictionPenalty = Math.min(18, wfc.contradictions * 2.5);

    fitness = Math.max(
      5,
      Math.min(100, ratioScore + pathScore + loopScore + connectivityScore + treasureScore - contradictionPenalty)
    );
  }

  // Silence unused constant warning in strict mode if needed
  void TILE_COUNT;

  return {
    width,
    height,
    genome,
    grid,
    reachableMask,
    entities: {
      start,
      keyPos,
      exitPos,
      treasures,
      traps,
      enemies
    },
    pathToKey,
    pathToExit,
    metrics: {
      solvable,
      linearity,
      challenge,
      fitness,
      walkableCount: mainComponent.length,
      walkableRatio,
      deadEndRatio,
      loopCount,
      totalPathLength,
      keyPathLength: keyLen,
      exitPathLength: exitLen,
      nodesExpanded: pathToKey.nodesExpanded + pathToExit.nodesExpanded,
      solveMs: pathToKey.elapsedMs + pathToExit.elapsedMs,
      wfcMs: wfc.elapsedMs,
      contradictions: wfc.contradictions
    }
  };
}
