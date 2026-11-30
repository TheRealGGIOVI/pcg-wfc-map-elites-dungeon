import { GameSnapshot } from '../game/dungeonGame';
import { EvaluatedDungeon } from '../pcg/analyzer';
import { canStepBetween, Vec2 } from '../pcg/astar';
import { TILE_COUNT, TileId, TILES } from '../pcg/tiles';
import { WfcStep } from '../pcg/wfc';

export interface RenderOptions {
  showAStarPath: boolean;
  showSockets: boolean;
  showHeatZones: boolean;
  timeSec: number;
  gameSnapshot?: GameSnapshot | null;
}

const INK_DARK = '#1f1b16';
const INK_WALL = '#2b251e';
const INK_BEVEL = '#786c5c';
const PARCHMENT_BG = '#f2ebd9';
const ROCK_BASE = '#e3dac6';
const FLOOR_CHAMBER = '#fbf7ee';
const FLOOR_CORRIDOR = '#f2ebdb';
const COLOR_INDIGO = '#24527a';
const COLOR_VERDIGRIS = '#2a6f56';
const COLOR_OCHRE = '#b8821d';
const COLOR_BRASS = '#d49a2a';
const COLOR_TERRACOTTA = '#b8442a';
const COLOR_MULBERRY = '#6f3b62';

export function resizeHiDpiCanvas(canvas: HTMLCanvasElement): { width: number; height: number; dpr: number } {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(rect.width * dpr));
  const h = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { width: rect.width, height: rect.height, dpr };
}

export function getBoardTransform(
  viewWidth: number,
  viewHeight: number,
  gridWidth: number,
  gridHeight: number
): { tileSize: number; originX: number; originY: number } {
  const pad = 18;
  const tileSize = Math.floor(Math.min((viewWidth - pad * 2) / gridWidth, (viewHeight - pad * 2) / gridHeight));
  const safeTs = Math.max(12, tileSize);
  const originX = Math.floor((viewWidth - safeTs * gridWidth) * 0.5);
  const originY = Math.floor((viewHeight - safeTs * gridHeight) * 0.5);
  return { tileSize: safeTs, originX, originY };
}

export function renderDungeon(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  dpr: number,
  dungeon: EvaluatedDungeon,
  opts: RenderOptions
): void {
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = PARCHMENT_BG;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const { width, height, grid, reachableMask, entities } = dungeon;
  const { tileSize: ts, originX: ox, originY: oy } = getBoardTransform(viewWidth, viewHeight, width, height);
  const boardW = width * ts;
  const boardH = height * ts;

  // Cartographic surveyor grid backdrop
  ctx.strokeStyle = 'rgba(43, 38, 32, 0.06)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= width; gx++) {
    ctx.beginPath();
    ctx.moveTo(ox + gx * ts, oy);
    ctx.lineTo(ox + gx * ts, oy + boardH);
    ctx.stroke();
  }
  for (let gy = 0; gy <= height; gy++) {
    ctx.beginPath();
    ctx.moveTo(ox, oy + gy * ts);
    ctx.lineTo(ox + boardW, oy + gy * ts);
    ctx.stroke();
  }

  // Render dungeon cells (Dyson-Logos cross-hatched rock + flagstone chambers)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const tileId = grid[idx];
      const tile = TILES[tileId];
      const px = ox + x * ts;
      const py = oy + y * ts;

      if (!tile.walkable) {
        drawCrossHatchedRock(ctx, px, py, ts, x, y);
        continue;
      }

      const isIsolated = reachableMask[idx] === 0;
      ctx.fillStyle = tile.category === 'corridor' ? FLOOR_CORRIDOR : FLOOR_CHAMBER;
      ctx.fillRect(px, py, ts, ts);

      // Subtle deterministic flagstone mortar seams
      ctx.strokeStyle = 'rgba(43, 38, 32, 0.07)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
      if (((x * 11 + y * 5) & 3) === 0 && ts >= 18) {
        ctx.beginPath();
        ctx.moveTo(px + ts * 0.5, py + 2);
        ctx.lineTo(px + ts * 0.5, py + ts - 2);
        ctx.stroke();
      }

      if (tileId === TileId.TREASURE_ROOM) {
        ctx.fillStyle = 'rgba(184, 130, 29, 0.12)';
        ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
        drawCornerTicks(ctx, px + 3, py + 3, ts - 6, COLOR_OCHRE);
      } else if (tileId === TileId.TRAP_CHAMBER) {
        ctx.fillStyle = 'rgba(184, 68, 42, 0.09)';
        ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
      }

      if (opts.showHeatZones && isIsolated) {
        ctx.fillStyle = 'rgba(184, 68, 42, 0.24)';
        ctx.fillRect(px, py, ts, ts);
      }

      // Carved wall relief & India-ink masonry along closed socket edges
      const wallW = Math.max(2.5, Math.floor(ts * 0.16));
      const shadowW = Math.max(2, Math.floor(wallW * 0.65));

      const closedN = !canStepBetween(grid, width, height, x, y, 0);
      const closedE = !canStepBetween(grid, width, height, x, y, 1);
      const closedS = !canStepBetween(grid, width, height, x, y, 2);
      const closedW = !canStepBetween(grid, width, height, x, y, 3);

      // Drop shadows cast onto floor from North and West walls
      ctx.fillStyle = 'rgba(31, 27, 22, 0.08)';
      if (closedN) ctx.fillRect(px, py + wallW, ts, shadowW);
      if (closedW) ctx.fillRect(px + wallW, py, shadowW, ts);

      if (closedN) {
        ctx.fillStyle = INK_WALL;
        ctx.fillRect(px, py, ts, wallW);
        ctx.fillStyle = INK_BEVEL;
        ctx.fillRect(px, py + wallW - 1, ts, 1);
      }
      if (closedE) {
        ctx.fillStyle = INK_WALL;
        ctx.fillRect(px + ts - wallW, py, wallW, ts);
        ctx.fillStyle = INK_BEVEL;
        ctx.fillRect(px + ts - wallW, py, 1, ts);
      }
      if (closedS) {
        ctx.fillStyle = INK_WALL;
        ctx.fillRect(px, py + ts - wallW, ts, wallW);
        ctx.fillStyle = INK_BEVEL;
        ctx.fillRect(px, py + ts - wallW, ts, 1);
      }
      if (closedW) {
        ctx.fillStyle = INK_WALL;
        ctx.fillRect(px, py, wallW, ts);
        ctx.fillStyle = INK_BEVEL;
        ctx.fillRect(px + wallW - 1, py, 1, ts);
      }

      if (tileId === TileId.PILLAR_ROOM) {
        const pr = Math.max(3.5, ts * 0.17);
        const cx = px + ts * 0.5;
        const cy = py + ts * 0.5;
        ctx.fillStyle = 'rgba(31, 27, 22, 0.14)';
        ctx.fillRect(cx - pr + 2, cy - pr + 2, pr * 2, pr * 2);
        ctx.fillStyle = '#d7ccb7';
        ctx.fillRect(cx - pr, cy - pr, pr * 2, pr * 2);
        ctx.strokeStyle = '#231f1b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx - pr, cy - pr, pr * 2, pr * 2);
        ctx.strokeStyle = '#fbf7ee';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - pr + 1.5, cy + pr - 1.5);
        ctx.lineTo(cx - pr + 1.5, cy - pr + 1.5);
        ctx.lineTo(cx + pr - 1.5, cy - pr + 1.5);
        ctx.stroke();
      }

      if (opts.showSockets) {
        const dotR = Math.max(1.8, ts * 0.065);
        const dirs: [number, number][] = [
          [px + ts * 0.5, py + 3.5],
          [px + ts - 3.5, py + ts * 0.5],
          [px + ts * 0.5, py + ts - 3.5],
          [px + 3.5, py + ts * 0.5]
        ];
        for (let d = 0; d < 4; d++) {
          ctx.fillStyle = tile.sockets[d] === 1 ? COLOR_VERDIGRIS : COLOR_TERRACOTTA;
          ctx.beginPath();
          ctx.arc(dirs[d][0], dirs[d][1], dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Crisp architectural frame + registration brackets around map border
  drawMapFrame(ctx, ox, oy, boardW, boardH);

  // A* Solvability Overlay (Start -> Key -> Exit)
  if (opts.showAStarPath || opts.gameSnapshot?.showGuidePath) {
    drawPathPolyline(ctx, ox, oy, ts, dungeon.pathToKey.path, COLOR_OCHRE, opts.timeSec);
    drawPathPolyline(ctx, ox, oy, ts, dungeon.pathToExit.path, COLOR_VERDIGRIS, opts.timeSec + 0.5);
  }

  // Start Seal (Prussian Indigo Compass Rose)
  drawStartSeal(ctx, ox + (entities.start.x + 0.5) * ts, oy + (entities.start.y + 0.5) * ts, ts);

  // Spike Traps (Carved Pressure Plates)
  const trapPhase = opts.gameSnapshot ? opts.gameSnapshot.trapPhase : (opts.timeSec * 0.35) % 1;
  const lethal = trapPhase >= 0.68 && trapPhase <= 0.94;
  const warn = trapPhase >= 0.45 && trapPhase < 0.68;
  for (const tr of entities.traps) {
    drawSpikeTrap(ctx, ox + (tr.x + 0.5) * ts, oy + (tr.y + 0.5) * ts, ts, warn, lethal);
  }

  // Relics (+HP / Treasure Gems)
  entities.treasures.forEach((tr, idx) => {
    if (opts.gameSnapshot?.collectedTreasures.has(idx)) return;
    const bob = Math.sin(opts.timeSec * 3.6 + idx) * 1.5;
    drawRelicGem(ctx, ox + (tr.x + 0.5) * ts, oy + (tr.y + 0.5) * ts + bob, ts);
  });

  // Brass Skeleton Key
  if (!opts.gameSnapshot?.hasKey) {
    const bob = Math.sin(opts.timeSec * 4.2) * 1.8;
    drawBrassKey(ctx, ox + (entities.keyPos.x + 0.5) * ts, oy + (entities.keyPos.y + 0.5) * ts + bob, ts);
  }

  // Exit Astrolabe Seal
  const portalUnlocked = opts.gameSnapshot ? opts.gameSnapshot.hasKey : true;
  drawExitAstrolabe(
    ctx,
    ox + (entities.exitPos.x + 0.5) * ts,
    oy + (entities.exitPos.y + 0.5) * ts,
    ts,
    portalUnlocked,
    opts.timeSec
  );

  // Enemies & Live Play Tokens
  if (opts.gameSnapshot) {
    for (const en of opts.gameSnapshot.enemies) {
      if (!en.alive) continue;
      drawSentinel(ctx, ox + en.x * ts, oy + en.y * ts, ts, en.hitFlash > 0, en.hp, en.maxHp);
    }

    // Ink-rimmed Arcane Brass Bolts
    for (const p of opts.gameSnapshot.projectiles) {
      const bx = ox + p.x * ts;
      const by = oy + p.y * ts;
      const br = Math.max(3.5, ts * 0.13);
      ctx.fillStyle = COLOR_INDIGO;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#f4d37e';
      ctx.beginPath();
      ctx.arc(bx, by, br * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mineral Pigment Particles
    for (const pt of opts.gameSnapshot.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(ox + pt.x * ts, oy + pt.y * ts, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Explorer Token
    const blink = opts.gameSnapshot.invulnTimer > 0 && Math.floor(opts.timeSec * 20) % 2 === 0;
    if (!blink) {
      drawExplorer(
        ctx,
        ox + opts.gameSnapshot.playerX * ts,
        oy + opts.gameSnapshot.playerY * ts,
        ts,
        opts.gameSnapshot.facingX,
        opts.gameSnapshot.facingY
      );
    }
  } else {
    for (const pos of entities.enemies) {
      drawSentinel(ctx, ox + (pos.x + 0.5) * ts, oy + (pos.y + 0.5) * ts, ts, false, 2, 2);
    }
  }

  ctx.restore();
}

export function renderWfcStepFrame(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  viewHeight: number,
  dpr: number,
  width: number,
  height: number,
  step: WfcStep
): void {
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = PARCHMENT_BG;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const { tileSize: ts, originX: ox, originY: oy } = getBoardTransform(viewWidth, viewHeight, width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const px = ox + x * ts;
      const py = oy + y * ts;
      const collapsedTile = step.collapsedGrid[idx];

      if (collapsedTile >= 0) {
        const tile = TILES[collapsedTile as TileId];
        if (tile.walkable) {
          ctx.fillStyle = FLOOR_CHAMBER;
          ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
          ctx.strokeStyle = 'rgba(43, 38, 32, 0.18)';
          ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
        } else {
          ctx.fillStyle = '#dfd5c1';
          ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
        }
      } else {
        const candidates = step.candidateCounts[idx];
        const ratio = Math.max(0, Math.min(1, candidates / TILE_COUNT));
        // Warm Ochre (#edd6a6) when low entropy -> Slate Indigo (#4e7394) when high entropy
        const r = Math.round(237 + (78 - 237) * ratio);
        const g = Math.round(214 + (115 - 214) * ratio);
        const b = Math.round(166 + (148 - 166) * ratio);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);

        ctx.fillStyle = ratio > 0.52 ? '#fcf9f2' : INK_DARK;
        ctx.font = `700 ${Math.max(9, Math.floor(ts * 0.34))}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(candidates), px + ts * 0.5, py + ts * 0.5);
      }

      if (idx === step.cellIndex) {
        ctx.strokeStyle = COLOR_TERRACOTTA;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
      }
    }
  }

  drawMapFrame(ctx, ox, oy, width * ts, height * ts);
  ctx.restore();
}

function drawCrossHatchedRock(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  gx: number,
  gy: number
): void {
  ctx.fillStyle = ROCK_BASE;
  ctx.fillRect(px, py, ts, ts);

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, ts, ts);
  ctx.clip();

  ctx.strokeStyle = 'rgba(43, 38, 32, 0.15)';
  ctx.lineWidth = 1;
  const slashFlip = ((gx * 7 + gy * 13) & 1) === 0;
  const offsets = [0.22, 0.55, 0.88];

  ctx.beginPath();
  for (const off of offsets) {
    const d = ts * off;
    if (slashFlip) {
      ctx.moveTo(px + d - ts * 0.25, py + ts);
      ctx.lineTo(px + d + ts * 0.25, py);
    } else {
      ctx.moveTo(px + d - ts * 0.25, py);
      ctx.lineTo(px + d + ts * 0.25, py + ts);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function drawCornerTicks(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  const len = Math.max(3, s * 0.16);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.moveTo(x + s - len, y + s);
  ctx.lineTo(x + s, y + s);
  ctx.lineTo(x + s, y + s - len);
  ctx.stroke();
}

function drawMapFrame(ctx: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number): void {
  ctx.strokeStyle = '#3a3228';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ox - 0.5, oy - 0.5, w + 1, h + 1);

  const b = 7;
  ctx.strokeStyle = COLOR_TERRACOTTA;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  // Top-left bracket
  ctx.moveTo(ox - 4, oy + b);
  ctx.lineTo(ox - 4, oy - 4);
  ctx.lineTo(ox + b, oy - 4);
  // Top-right bracket
  ctx.moveTo(ox + w - b, oy - 4);
  ctx.lineTo(ox + w + 4, oy - 4);
  ctx.lineTo(ox + w + 4, oy + b);
  // Bottom-left bracket
  ctx.moveTo(ox - 4, oy + h - b);
  ctx.lineTo(ox - 4, oy + h + 4);
  ctx.lineTo(ox + b, oy + h + 4);
  // Bottom-right bracket
  ctx.moveTo(ox + w - b, oy + h + 4);
  ctx.lineTo(ox + w + 4, oy + h + 4);
  ctx.lineTo(ox + w + 4, oy + h - b);
  ctx.stroke();
}

function drawPathPolyline(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  ts: number,
  path: readonly Vec2[],
  color: string,
  dashOffsetTime: number
): void {
  if (path.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, ts * 0.095);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([ts * 0.25, ts * 0.18]);
  ctx.lineDashOffset = -dashOffsetTime * ts * 1.25;
  ctx.beginPath();
  for (let i = 0; i < path.length; i++) {
    const px = ox + (path[i].x + 0.5) * ts;
    const py = oy + (path[i].y + 0.5) * ts;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawStartSeal(ctx: CanvasRenderingContext2D, cx: number, cy: number, ts: number): void {
  const outer = ts * 0.29;
  const inner = ts * 0.10;
  ctx.save();
  ctx.fillStyle = COLOR_INDIGO;
  ctx.strokeStyle = INK_DARK;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outer);
  ctx.lineTo(cx + inner, cy - inner);
  ctx.lineTo(cx + outer, cy);
  ctx.lineTo(cx + inner, cy + inner);
  ctx.lineTo(cx, cy + outer);
  ctx.lineTo(cx - inner, cy + inner);
  ctx.lineTo(cx - outer, cy);
  ctx.lineTo(cx - inner, cy - inner);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = FLOOR_CHAMBER;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(2, ts * 0.075), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpikeTrap(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ts: number,
  warn: boolean,
  lethal: boolean
): void {
  const r = ts * 0.27;
  ctx.fillStyle = '#d8cdb8';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.strokeStyle = lethal ? COLOR_TERRACOTTA : warn ? COLOR_OCHRE : '#595045';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(cx - r, cy - r, r * 2, r * 2);

  const offsets: [number, number][] = [
    [-r * 0.52, -r * 0.52],
    [r * 0.52, -r * 0.52],
    [r * 0.52, r * 0.52],
    [-r * 0.52, r * 0.52]
  ];

  for (const [dx, dy] of offsets) {
    const sx = cx + dx;
    const sy = cy + dy;
    if (lethal) {
      const sr = ts * 0.075;
      ctx.fillStyle = COLOR_TERRACOTTA;
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr);
      ctx.lineTo(sx + sr * 0.85, sy + sr * 0.75);
      ctx.lineTo(sx - sr * 0.85, sy + sr * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = warn ? '#c98a1e' : '#595045';
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1.4, ts * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRelicGem(ctx: CanvasRenderingContext2D, cx: number, cy: number, ts: number): void {
  const r = ts * 0.22;
  ctx.fillStyle = 'rgba(31, 27, 22, 0.16)';
  ctx.beginPath();
  ctx.ellipse(cx + 1.5, cy + r * 0.85, r * 0.8, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLOR_VERDIGRIS;
  ctx.strokeStyle = INK_DARK;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.88, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.88, cy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#63b092';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r + 1.5);
  ctx.lineTo(cx + r * 0.55, cy);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx - r * 0.55, cy);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fcf9f2';
  ctx.beginPath();
  ctx.arc(cx - r * 0.2, cy - r * 0.28, Math.max(1.2, ts * 0.038), 0, Math.PI * 2);
  ctx.fill();
}

function drawBrassKey(ctx: CanvasRenderingContext2D, cx: number, cy: number, ts: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(184, 130, 29, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, ts * 0.33, 0, Math.PI * 2);
  ctx.stroke();

  const bowR = ts * 0.11;
  const bowX = cx - ts * 0.11;
  ctx.strokeStyle = '#4a3107';
  ctx.fillStyle = COLOR_BRASS;
  ctx.lineWidth = 1.5;

  // Bow ring
  ctx.beginPath();
  ctx.arc(bowX, cy, bowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = FLOOR_CHAMBER;
  ctx.beginPath();
  ctx.arc(bowX, cy, bowR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  // Stem & double teeth
  const stemStart = bowX + bowR * 0.8;
  const stemEnd = cx + ts * 0.21;
  const toothW = Math.max(2, ts * 0.05);
  ctx.fillStyle = COLOR_BRASS;
  ctx.fillRect(stemStart, cy - toothW * 0.45, stemEnd - stemStart, toothW * 0.9);
  ctx.fillRect(stemEnd - toothW * 2.1, cy, toothW * 0.85, ts * 0.11);
  ctx.fillRect(stemEnd - toothW * 0.9, cy, toothW * 0.85, ts * 0.13);
  ctx.strokeRect(stemStart, cy - toothW * 0.45, stemEnd - stemStart, toothW * 0.9);
  ctx.restore();
}

function drawExitAstrolabe(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ts: number,
  unlocked: boolean,
  timeSec: number
): void {
  const accent = unlocked ? COLOR_VERDIGRIS : COLOR_MULBERRY;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(timeSec * (unlocked ? 1.8 : 0.45));
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.setLineDash([ts * 0.16, ts * 0.1]);
  ctx.beginPath();
  ctx.arc(0, 0, ts * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const r = ts * 0.20;
  ctx.fillStyle = unlocked ? '#d7ece2' : '#eadce6';
  ctx.strokeStyle = INK_DARK;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = `800 ${Math.max(9, Math.floor(ts * 0.26))}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('E', cx, cy + 0.5);
}

function drawSentinel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ts: number,
  flash: boolean,
  hp: number,
  maxHp: number
): void {
  const r = ts * 0.25;
  ctx.fillStyle = 'rgba(31, 27, 22, 0.18)';
  ctx.beginPath();
  ctx.ellipse(cx + 1.5, cy + r * 0.8, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = flash ? '#fcf9f2' : COLOR_TERRACOTTA;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.95, cy - r * 0.1);
  ctx.lineTo(cx + r * 0.7, cy + r * 0.85);
  ctx.lineTo(cx - r * 0.7, cy + r * 0.85);
  ctx.lineTo(cx - r * 0.95, cy - r * 0.1);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = INK_DARK;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Brass visor & ivory slit
  ctx.fillStyle = flash ? COLOR_TERRACOTTA : COLOR_BRASS;
  ctx.fillRect(cx - r * 0.48, cy - r * 0.24, r * 0.96, Math.max(2, r * 0.26));
  ctx.fillStyle = '#fcf9f2';
  ctx.fillRect(cx - r * 0.24, cy - r * 0.18, r * 0.48, Math.max(1.5, r * 0.14));

  if (hp < maxHp && hp > 0) {
    ctx.fillStyle = COLOR_OCHRE;
    ctx.fillRect(cx - r * 0.5, cy - r - 5, r, 2.5);
  }
}

function drawExplorer(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  facingX: number,
  facingY: number
): void {
  const r = ts * 0.26;
  ctx.fillStyle = 'rgba(31, 27, 22, 0.22)';
  ctx.beginPath();
  ctx.ellipse(px + 1.5, py + r * 0.8, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cloak circle
  ctx.fillStyle = COLOR_INDIGO;
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK_DARK;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Ivory hood crest
  ctx.fillStyle = '#fcf9f2';
  ctx.beginPath();
  ctx.arc(px, py, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  // Directional brass lantern indicator
  const lx = px + facingX * r * 0.88;
  const ly = py + facingY * r * 0.88;
  ctx.fillStyle = '#f4d37e';
  ctx.beginPath();
  ctx.arc(lx, ly, Math.max(2.2, ts * 0.08), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK_DARK;
  ctx.lineWidth = 1;
  ctx.stroke();
}
