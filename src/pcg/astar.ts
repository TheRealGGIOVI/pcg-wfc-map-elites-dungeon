import { TILES, TileId } from './tiles';
import { DIR_DX, DIR_DY, OPPOSITE_DIR } from './wfc';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface AStarResult {
  readonly found: boolean;
  readonly path: Vec2[];
  readonly cost: number;
  readonly nodesExpanded: number;
  readonly elapsedMs: number;
}

interface HeapNode {
  readonly idx: number;
  readonly g: number;
  readonly f: number;
}

class MinHeap {
  private items: HeapNode[] = [];

  get size(): number {
    return this.items.length;
  }

  push(node: HeapNode): void {
    this.items.push(node);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.items[i].f >= this.items[p].f) break;
      const tmp = this.items[i];
      this.items[i] = this.items[p];
      this.items[p] = tmp;
      i = p;
    }
  }

  pop(): HeapNode {
    const root = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const len = this.items.length;
      while (true) {
        const left = (i << 1) + 1;
        if (left >= len) break;
        let smallest = left;
        const right = left + 1;
        if (right < len && this.items[right].f < this.items[left].f) {
          smallest = right;
        }
        if (this.items[smallest].f >= this.items[i].f) break;
        const tmp = this.items[i];
        this.items[i] = this.items[smallest];
        this.items[smallest] = tmp;
        i = smallest;
      }
    }
    return root;
  }
}

/** Checks if two adjacent tiles allow passage across their shared edge via socket compatibility. */
export function canStepBetween(
  grid: readonly TileId[],
  width: number,
  height: number,
  x: number,
  y: number,
  dir: number
): boolean {
  const nx = x + DIR_DX[dir];
  const ny = y + DIR_DY[dir];
  if (nx < 0 || nx >= width || ny < 0 || ny >= height) return false;

  const tileA = TILES[grid[y * width + x]];
  const tileB = TILES[grid[ny * width + nx]];
  if (!tileA.walkable || !tileB.walkable) return false;

  return tileA.sockets[dir] === 1 && tileB.sockets[OPPOSITE_DIR[dir]] === 1;
}

/**
 * Socket-aware Binary Min-Heap A* search between two grid coordinates.
 * Optionally avoids stepping on `blockedCell` (used to verify Start->Key without stepping through Exit).
 */
export function findPathAStar(
  grid: readonly TileId[],
  width: number,
  height: number,
  start: Vec2,
  goal: Vec2,
  blockedCell?: Vec2
): AStarResult {
  const t0 = performance.now();
  const total = width * height;
  const startIdx = start.y * width + start.x;
  const goalIdx = goal.y * width + goal.x;
  const blockedIdx = blockedCell ? blockedCell.y * width + blockedCell.x : -1;

  if (!TILES[grid[startIdx]]?.walkable || !TILES[grid[goalIdx]]?.walkable) {
    return { found: false, path: [], cost: Infinity, nodesExpanded: 0, elapsedMs: performance.now() - t0 };
  }

  if (startIdx === goalIdx) {
    return { found: true, path: [start], cost: 0, nodesExpanded: 1, elapsedMs: performance.now() - t0 };
  }

  const gScore = new Float64Array(total);
  gScore.fill(Infinity);
  const parent = new Int32Array(total);
  parent.fill(-1);
  const closed = new Uint8Array(total);

  const open = new MinHeap();
  gScore[startIdx] = 0;
  open.push({ idx: startIdx, g: 0, f: Math.abs(goal.x - start.x) + Math.abs(goal.y - start.y) });

  let nodesExpanded = 0;

  while (open.size > 0) {
    const current = open.pop();
    const idx = current.idx;
    if (closed[idx]) continue;
    closed[idx] = 1;
    nodesExpanded++;

    if (idx === goalIdx) {
      const path: Vec2[] = [];
      let cur = goalIdx;
      while (cur !== -1) {
        path.push({ x: cur % width, y: (cur / width) | 0 });
        cur = parent[cur];
      }
      path.reverse();
      return {
        found: true,
        path,
        cost: current.g,
        nodesExpanded,
        elapsedMs: performance.now() - t0
      };
    }

    const cx = idx % width;
    const cy = (idx / width) | 0;

    for (let dir = 0; dir < 4; dir++) {
      if (!canStepBetween(grid, width, height, cx, cy, dir)) continue;
      const nx = cx + DIR_DX[dir];
      const ny = cy + DIR_DY[dir];
      const nIdx = ny * width + nx;
      if (closed[nIdx] || (nIdx === blockedIdx && nIdx !== goalIdx)) continue;

      // Slight trap avoidance weight (+0.35) so optimal paths prefer safer detours when tied
      const stepCost = grid[nIdx] === TileId.TRAP_CHAMBER ? 1.35 : 1.0;
      const tentativeG = current.g + stepCost;
      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        parent[nIdx] = idx;
        const h = Math.abs(goal.x - nx) + Math.abs(goal.y - ny);
        open.push({ idx: nIdx, g: tentativeG, f: tentativeG + h });
      }
    }
  }

  return {
    found: false,
    path: [],
    cost: Infinity,
    nodesExpanded,
    elapsedMs: performance.now() - t0
  };
}
