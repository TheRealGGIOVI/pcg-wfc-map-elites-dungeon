import type { Mulberry32 } from '../core/prng';

export const enum TileId {
  VOID = 0,
  FLOOR = 1,
  CORRIDOR_H = 2,
  CORRIDOR_V = 3,
  CORNER_NE = 4,
  CORNER_NW = 5,
  CORNER_SE = 6,
  CORNER_SW = 7,
  T_N = 8,
  T_E = 9,
  T_S = 10,
  T_W = 11,
  PILLAR_ROOM = 12,
  TREASURE_ROOM = 13,
  TRAP_CHAMBER = 14
}

export const TILE_COUNT = 15;

/** Sockets are ordered [North, East, South, West]: 0 = Solid Wall, 1 = Open Passage */
export type SocketTuple = readonly [number, number, number, number];

export type TileCategory = 'wall' | 'floor' | 'corridor' | 'feature';

export interface TileDefinition {
  readonly id: TileId;
  readonly name: string;
  readonly sockets: SocketTuple;
  readonly walkable: boolean;
  readonly baseWeight: number;
  readonly category: TileCategory;
}

export const TILES: readonly TileDefinition[] = [
  { id: TileId.VOID, name: 'Void Wall', sockets: [0, 0, 0, 0], walkable: false, baseWeight: 2.8, category: 'wall' },
  { id: TileId.FLOOR, name: 'Open Chamber', sockets: [1, 1, 1, 1], walkable: true, baseWeight: 3.4, category: 'floor' },
  { id: TileId.CORRIDOR_H, name: 'East-West Corridor', sockets: [0, 1, 0, 1], walkable: true, baseWeight: 2.2, category: 'corridor' },
  { id: TileId.CORRIDOR_V, name: 'North-South Corridor', sockets: [1, 0, 1, 0], walkable: true, baseWeight: 2.2, category: 'corridor' },
  { id: TileId.CORNER_NE, name: 'NE Corner', sockets: [1, 1, 0, 0], walkable: true, baseWeight: 1.5, category: 'corridor' },
  { id: TileId.CORNER_NW, name: 'NW Corner', sockets: [1, 0, 0, 1], walkable: true, baseWeight: 1.5, category: 'corridor' },
  { id: TileId.CORNER_SE, name: 'SE Corner', sockets: [0, 1, 1, 0], walkable: true, baseWeight: 1.5, category: 'corridor' },
  { id: TileId.CORNER_SW, name: 'SW Corner', sockets: [0, 0, 1, 1], walkable: true, baseWeight: 1.5, category: 'corridor' },
  { id: TileId.T_N, name: 'T-Junction North', sockets: [1, 1, 0, 1], walkable: true, baseWeight: 1.4, category: 'corridor' },
  { id: TileId.T_E, name: 'T-Junction East', sockets: [1, 1, 1, 0], walkable: true, baseWeight: 1.4, category: 'corridor' },
  { id: TileId.T_S, name: 'T-Junction South', sockets: [0, 1, 1, 1], walkable: true, baseWeight: 1.4, category: 'corridor' },
  { id: TileId.T_W, name: 'T-Junction West', sockets: [1, 0, 1, 1], walkable: true, baseWeight: 1.4, category: 'corridor' },
  { id: TileId.PILLAR_ROOM, name: 'Arcane Pillar', sockets: [1, 1, 1, 1], walkable: true, baseWeight: 0.85, category: 'feature' },
  { id: TileId.TREASURE_ROOM, name: 'Relic Vault', sockets: [1, 1, 1, 1], walkable: true, baseWeight: 0.75, category: 'feature' },
  { id: TileId.TRAP_CHAMBER, name: 'Hazard Chamber', sockets: [1, 1, 1, 1], walkable: true, baseWeight: 0.85, category: 'feature' }
];

export interface TileWeightProfile {
  voidWeight: number;
  floorWeight: number;
  straightWeight: number;
  cornerWeight: number;
  junctionWeight: number;
  pillarWeight: number;
  treasureWeight: number;
  trapWeight: number;
}

export interface DungeonGenome {
  seed: number;
  weights: TileWeightProfile;
  hazardDensity: number;
  enemyCount: number;
}

export function createDefaultGenome(seed = 2048): DungeonGenome {
  return {
    seed,
    weights: {
      voidWeight: 2.6,
      floorWeight: 3.2,
      straightWeight: 2.4,
      cornerWeight: 1.6,
      junctionWeight: 1.4,
      pillarWeight: 0.85,
      treasureWeight: 0.8,
      trapWeight: 0.9
    },
    hazardDensity: 0.16,
    enemyCount: 4
  };
}

export function createRandomGenome(rng: Mulberry32): DungeonGenome {
  return {
    seed: rng.nextInt(1, 999999),
    weights: {
      voidWeight: rng.nextFloat(0.9, 5.2),
      floorWeight: rng.nextFloat(0.6, 6.0),
      straightWeight: rng.nextFloat(0.6, 5.5),
      cornerWeight: rng.nextFloat(0.5, 4.0),
      junctionWeight: rng.nextFloat(0.4, 3.8),
      pillarWeight: rng.nextFloat(0.2, 2.2),
      treasureWeight: rng.nextFloat(0.2, 2.4),
      trapWeight: rng.nextFloat(0.15, 2.6)
    },
    hazardDensity: rng.nextFloat(0.05, 0.44),
    enemyCount: rng.nextInt(1, 10)
  };
}

export function cloneGenome(g: DungeonGenome): DungeonGenome {
  return {
    seed: g.seed,
    weights: { ...g.weights },
    hazardDensity: g.hazardDensity,
    enemyCount: g.enemyCount
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function mutateGenome(source: DungeonGenome, rng: Mulberry32): DungeonGenome {
  const g = cloneGenome(source);
  g.seed = rng.nextInt(1, 999999);

  const mut = (val: number, sigma: number, min: number, max: number): number =>
    rng.next() < 0.55 ? clamp(val + rng.nextGaussian() * sigma, min, max) : val;

  g.weights.voidWeight = mut(g.weights.voidWeight, 0.85, 0.6, 6.0);
  g.weights.floorWeight = mut(g.weights.floorWeight, 0.95, 0.3, 6.5);
  g.weights.straightWeight = mut(g.weights.straightWeight, 0.9, 0.3, 6.0);
  g.weights.cornerWeight = mut(g.weights.cornerWeight, 0.75, 0.2, 4.5);
  g.weights.junctionWeight = mut(g.weights.junctionWeight, 0.7, 0.2, 4.5);
  g.weights.pillarWeight = mut(g.weights.pillarWeight, 0.45, 0.1, 2.8);
  g.weights.treasureWeight = mut(g.weights.treasureWeight, 0.45, 0.1, 2.8);
  g.weights.trapWeight = mut(g.weights.trapWeight, 0.5, 0.1, 3.0);

  g.hazardDensity = mut(g.hazardDensity, 0.08, 0.04, 0.48);
  if (rng.next() < 0.5) {
    g.enemyCount = Math.round(clamp(g.enemyCount + rng.nextInt(-2, 3), 1, 10));
  }
  return g;
}

export function crossoverGenomes(a: DungeonGenome, b: DungeonGenome, rng: Mulberry32): DungeonGenome {
  const pick = (x: number, y: number) => (rng.next() < 0.5 ? x : y);
  return {
    seed: rng.nextInt(1, 999999),
    weights: {
      voidWeight: pick(a.weights.voidWeight, b.weights.voidWeight),
      floorWeight: pick(a.weights.floorWeight, b.weights.floorWeight),
      straightWeight: pick(a.weights.straightWeight, b.weights.straightWeight),
      cornerWeight: pick(a.weights.cornerWeight, b.weights.cornerWeight),
      junctionWeight: pick(a.weights.junctionWeight, b.weights.junctionWeight),
      pillarWeight: pick(a.weights.pillarWeight, b.weights.pillarWeight),
      treasureWeight: pick(a.weights.treasureWeight, b.weights.treasureWeight),
      trapWeight: pick(a.weights.trapWeight, b.weights.trapWeight)
    },
    hazardDensity: (a.hazardDensity + b.hazardDensity) * 0.5,
    enemyCount: Math.round((a.enemyCount + b.enemyCount) * 0.5)
  };
}

export function buildTileWeightArray(profile: TileWeightProfile): Float64Array {
  const arr = new Float64Array(TILE_COUNT);
  arr[TileId.VOID] = Math.max(0.05, profile.voidWeight);
  arr[TileId.FLOOR] = Math.max(0.05, profile.floorWeight);
  arr[TileId.CORRIDOR_H] = Math.max(0.05, profile.straightWeight);
  arr[TileId.CORRIDOR_V] = Math.max(0.05, profile.straightWeight);
  arr[TileId.CORNER_NE] = Math.max(0.05, profile.cornerWeight);
  arr[TileId.CORNER_NW] = Math.max(0.05, profile.cornerWeight);
  arr[TileId.CORNER_SE] = Math.max(0.05, profile.cornerWeight);
  arr[TileId.CORNER_SW] = Math.max(0.05, profile.cornerWeight);
  arr[TileId.T_N] = Math.max(0.05, profile.junctionWeight);
  arr[TileId.T_E] = Math.max(0.05, profile.junctionWeight);
  arr[TileId.T_S] = Math.max(0.05, profile.junctionWeight);
  arr[TileId.T_W] = Math.max(0.05, profile.junctionWeight);
  arr[TileId.PILLAR_ROOM] = Math.max(0.02, profile.pillarWeight);
  arr[TileId.TREASURE_ROOM] = Math.max(0.02, profile.treasureWeight);
  arr[TileId.TRAP_CHAMBER] = Math.max(0.02, profile.trapWeight);
  return arr;
}

export function findTileForSockets(sockets: readonly [number, number, number, number]): TileId | null {
  for (let i = 0; i <= TileId.T_W; i++) {
    const s = TILES[i].sockets;
    if (s[0] === sockets[0] && s[1] === sockets[1] && s[2] === sockets[2] && s[3] === sockets[3]) {
      return i as TileId;
    }
  }
  return null;
}

const EDIT_DX = [0, 1, 0, -1] as const;
const EDIT_DY = [-1, 0, 1, 0] as const;

/**
 * Applies a Mixed-Initiative brush stroke at interior tile `(x, y)` and harmonizes orthogonal sockets
 * so hand-carved chambers or walls connect seamlessly before live A* re-verification.
 */
export function applyMixedInitiativeEdit(
  grid: readonly TileId[],
  width: number,
  height: number,
  x: number,
  y: number,
  makeWalkable: boolean
): TileId[] {
  const next = grid.slice();
  if (x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1) return next;

  next[y * width + x] = makeWalkable ? TileId.FLOOR : TileId.VOID;

  for (let dir = 0; dir < 4; dir++) {
    const nx = x + EDIT_DX[dir];
    const ny = y + EDIT_DY[dir];
    if (nx <= 0 || nx >= width - 1 || ny <= 0 || ny >= height - 1) continue;

    const nIdx = ny * width + nx;
    const neighbor = TILES[next[nIdx]];
    if (!neighbor.walkable) continue;

    const opp = (dir + 2) % 4;
    const targetBit = makeWalkable ? 1 : 0;
    if (neighbor.sockets[opp] === targetBit) continue;

    const updatedSockets: [number, number, number, number] = [
      neighbor.sockets[0],
      neighbor.sockets[1],
      neighbor.sockets[2],
      neighbor.sockets[3]
    ];
    updatedSockets[opp] = targetBit;

    const replacement = findTileForSockets(updatedSockets);
    if (makeWalkable) {
      next[nIdx] = replacement !== null && replacement !== TileId.VOID ? replacement : TileId.FLOOR;
    } else if (replacement !== null && replacement !== TileId.VOID) {
      next[nIdx] = replacement;
    }
  }

  return next;
}
