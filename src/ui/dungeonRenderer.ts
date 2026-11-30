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
  const pad = 16;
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
  ctx.fillStyle = '#060a12';
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const { width, height, grid, reachableMask, entities } = dungeon;
  const { tileSize: ts, originX: ox, originY: oy } = getBoardTransform(viewWidth, viewHeight, width, height);

  // Subtle backdrop blueprint grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= width; gx++) {
    ctx.beginPath();
    ctx.moveTo(ox + gx * ts, oy);
    ctx.lineTo(ox + gx * ts, oy + height * ts);
    ctx.stroke();
  }
  for (let gy = 0; gy <= height; gy++) {
    ctx.beginPath();
    ctx.moveTo(ox, oy + gy * ts);
    ctx.lineTo(ox + width * ts, oy + gy * ts);
    ctx.stroke();
  }

  // Render dungeon tiles
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const tileId = grid[idx];
      const tile = TILES[tileId];
      const px = ox + x * ts;
      const py = oy + y * ts;

      if (!tile.walkable) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px, py, ts, ts);
        ctx.fillStyle = '#16223a';
        ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.strokeRect(px + 3, py + 3, ts - 6, ts - 6);
        continue;
      }

      // Base chamber stone floor
      const isIsolated = reachableMask[idx] === 0;
      ctx.fillStyle = tile.category === 'corridor' ? '#1c2942' : '#223250';
      ctx.fillRect(px, py, ts, ts);

      if (tileId === TileId.TREASURE_ROOM) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.10)';
        ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
      } else if (tileId === TileId.TRAP_CHAMBER) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.09)';
        ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
      }

      if (opts.showHeatZones && isIsolated) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
        ctx.fillRect(px, py, ts, ts);
      }

      // Draw crisp socket-accurate internal wall trims on closed edges
      const wallW = Math.max(2, Math.floor(ts * 0.16));
      ctx.fillStyle = '#090e1a';
      const rimColor = 'rgba(56, 189, 248, 0.28)';

      // North edge
      if (!canStepBetween(grid, width, height, x, y, 0)) {
        ctx.fillStyle = '#090e1a';
        ctx.fillRect(px, py, ts, wallW);
        ctx.fillStyle = rimColor;
        ctx.fillRect(px, py + wallW - 1, ts, 1);
      }
      // East edge
      if (!canStepBetween(grid, width, height, x, y, 1)) {
        ctx.fillStyle = '#090e1a';
        ctx.fillRect(px + ts - wallW, py, wallW, ts);
        ctx.fillStyle = rimColor;
        ctx.fillRect(px + ts - wallW, py, 1, ts);
      }
      // South edge
      if (!canStepBetween(grid, width, height, x, y, 2)) {
        ctx.fillStyle = '#090e1a';
        ctx.fillRect(px, py + ts - wallW, ts, wallW);
        ctx.fillStyle = rimColor;
        ctx.fillRect(px, py + ts - wallW, ts, 1);
      }
      // West edge
      if (!canStepBetween(grid, width, height, x, y, 3)) {
        ctx.fillStyle = '#090e1a';
        ctx.fillRect(px, py, wallW, ts);
        ctx.fillStyle = rimColor;
        ctx.fillRect(px + wallW - 1, py, 1, ts);
      }

      if (tileId === TileId.PILLAR_ROOM) {
        const pr = Math.max(3, ts * 0.17);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px + ts * 0.5 - pr, py + ts * 0.5 - pr, pr * 2, pr * 2);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + ts * 0.5 - pr, py + ts * 0.5 - pr, pr * 2, pr * 2);
      }

      if (opts.showSockets) {
        const dotR = Math.max(1.5, ts * 0.06);
        const dirs: [number, number][] = [
          [px + ts * 0.5, py + 3],
          [px + ts - 3, py + ts * 0.5],
          [px + ts * 0.5, py + ts - 3],
          [px + 3, py + ts * 0.5]
        ];
        for (let d = 0; d < 4; d++) {
          ctx.fillStyle = tile.sockets[d] === 1 ? '#34d399' : '#f43f5e';
          ctx.beginPath();
          ctx.arc(dirs[d][0], dirs[d][1], dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // A* Solvability Overlay (Start -> Key -> Exit)
  if (opts.showAStarPath || opts.gameSnapshot?.showGuidePath) {
    drawPathPolyline(ctx, ox, oy, ts, dungeon.pathToKey.path, '#fbbf24', opts.timeSec);
    drawPathPolyline(ctx, ox, oy, ts, dungeon.pathToExit.path, '#34d399', opts.timeSec + 0.5);
  }

  // Start Rune
  drawCenterGlyph(ctx, ox, oy, ts, entities.start, '#38bdf8', 'S');

  // Spike Traps
  const trapPhase = opts.gameSnapshot ? opts.gameSnapshot.trapPhase : (opts.timeSec * 0.35) % 1;
  const lethal = trapPhase >= 0.68 && trapPhase <= 0.94;
  const warn = trapPhase >= 0.45 && trapPhase < 0.68;
  for (const tr of entities.traps) {
    const cx = ox + (tr.x + 0.5) * ts;
    const cy = oy + (tr.y + 0.5) * ts;
    const r = ts * 0.26;
    ctx.fillStyle = lethal ? '#f43f5e' : warn ? '#fbbf24' : '#334155';
    ctx.beginPath();
    ctx.rect(cx - r, cy - r, r * 2, r * 2);
    ctx.fill();
    ctx.strokeStyle = lethal ? '#ffe4e6' : '#64748b';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Treasures
  entities.treasures.forEach((tr, idx) => {
    if (opts.gameSnapshot?.collectedTreasures.has(idx)) return;
    const cx = ox + (tr.x + 0.5) * ts;
    const cy = oy + (tr.y + 0.5) * ts + Math.sin(opts.timeSec * 4 + idx) * 2;
    const r = ts * 0.22;
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r, cy);
    ctx.closePath();
    ctx.fill();
  });

  // Arcane Key
  if (!opts.gameSnapshot?.hasKey) {
    const kx = ox + (entities.keyPos.x + 0.5) * ts;
    const ky = oy + (entities.keyPos.y + 0.5) * ts + Math.sin(opts.timeSec * 5) * 2.5;
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(kx, ky, ts * 0.34, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(kx, ky, ts * 0.19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090e1a';
    ctx.font = `bold ${Math.max(10, Math.floor(ts * 0.28))}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('K', kx, ky + 0.5);
  }

  // Exit Portal
  const ex = ox + (entities.exitPos.x + 0.5) * ts;
  const ey = oy + (entities.exitPos.y + 0.5) * ts;
  const portalUnlocked = opts.gameSnapshot ? opts.gameSnapshot.hasKey : true;
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(opts.timeSec * (portalUnlocked ? 2.8 : 0.7));
  ctx.strokeStyle = portalUnlocked ? '#34d399' : '#a78bfa';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([ts * 0.18, ts * 0.12]);
  ctx.beginPath();
  ctx.arc(0, 0, ts * 0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  drawCenterGlyph(ctx, ox, oy, ts, entities.exitPos, portalUnlocked ? '#34d399' : '#a78bfa', 'E');

  // Enemies (static preview or live AI)
  if (opts.gameSnapshot) {
    for (const en of opts.gameSnapshot.enemies) {
      if (!en.alive) continue;
      const sx = ox + en.x * ts;
      const sy = oy + en.y * ts;
      drawSentinel(ctx, sx, sy, ts, en.hitFlash > 0);
    }

    // Projectiles
    for (const p of opts.gameSnapshot.projectiles) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(ox + p.x * ts, oy + p.y * ts, Math.max(3, ts * 0.12), 0, Math.PI * 2);
      ctx.fill();
    }

    // Particles
    for (const pt of opts.gameSnapshot.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(ox + pt.x * ts, oy + pt.y * ts, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Player Avatar
    const blink = opts.gameSnapshot.invulnTimer > 0 && Math.floor(opts.timeSec * 20) % 2 === 0;
    if (!blink) {
      const px = ox + opts.gameSnapshot.playerX * ts;
      const py = oy + opts.gameSnapshot.playerY * ts;
      const r = ts * 0.27;
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  } else {
    for (const pos of entities.enemies) {
      drawSentinel(ctx, ox + (pos.x + 0.5) * ts, oy + (pos.y + 0.5) * ts, ts, false);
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
  ctx.fillStyle = '#060a12';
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
        ctx.fillStyle = tile.walkable ? '#1e2f4d' : '#0f172a';
        ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
      } else {
        const candidates = step.candidateCounts[idx];
        const ratio = candidates / TILE_COUNT;
        const r = Math.round(20 + (1 - ratio) * 35);
        const g = Math.round(40 + ratio * 120);
        const b = Math.round(90 + ratio * 150);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);

        ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
        ctx.font = `bold ${Math.max(9, Math.floor(ts * 0.34))}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(candidates), px + ts * 0.5, py + ts * 0.5);
      }

      if (idx === step.cellIndex) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
      }
    }
  }

  ctx.restore();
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
  ctx.lineWidth = Math.max(2, ts * 0.1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([ts * 0.28, ts * 0.2]);
  ctx.lineDashOffset = -dashOffsetTime * ts * 1.4;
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

function drawCenterGlyph(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  ts: number,
  pos: Vec2,
  color: string,
  text: string
): void {
  const cx = ox + (pos.x + 0.5) * ts;
  const cy = oy + (pos.y + 0.5) * ts;
  ctx.fillStyle = color;
  ctx.font = `800 ${Math.max(10, Math.floor(ts * 0.38))}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy);
}

function drawSentinel(ctx: CanvasRenderingContext2D, cx: number, cy: number, ts: number, flash: boolean): void {
  const r = ts * 0.25;
  ctx.fillStyle = flash ? '#ffffff' : '#f43f5e';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy + r * 0.8);
  ctx.lineTo(cx, cy + r * 0.35);
  ctx.lineTo(cx - r, cy + r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fda4af';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}
