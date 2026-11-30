import { GameSnapshot } from '../game/dungeonGame';
import { EvaluatedDungeon } from '../pcg/analyzer';
import { canStepBetween, Vec2 } from '../pcg/astar';
import { TILE_COUNT, TileId, TILES } from '../pcg/tiles';
import { WfcStep } from '../pcg/wfc';
import { BiomeTheme } from './biomes';

export interface RenderOptions {
  showAStarPath: boolean;
  showSockets: boolean;
  showHeatZones: boolean;
  timeSec: number;
  biome: BiomeTheme;
  gameSnapshot?: GameSnapshot | null;
  hoverTile?: Vec2 | null;
  editMode?: boolean;
}

const INK_DARK = '#1f1b16';

export function resizeHiDpiCanvas(canvas: HTMLCanvasElement): { width: number; height: number; dpr: number } {
  const host = canvas.parentElement ?? canvas;
  const width = Math.max(1, Math.floor(host.clientWidth));
  const height = Math.max(1, Math.floor(host.clientHeight));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(width * dpr));
  const h = Math.max(1, Math.floor(height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { width, height, dpr };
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
  const { biome, timeSec } = opts;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = biome.parchmentBg;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  if (opts.gameSnapshot && opts.gameSnapshot.shakeTimer > 0) {
    const amp = opts.gameSnapshot.shakeIntensity * Math.min(1, opts.gameSnapshot.shakeTimer / 0.22);
    ctx.translate(Math.sin(timeSec * 67) * amp, Math.cos(timeSec * 53) * amp);
  }

  const { width, height, grid, reachableMask, entities } = dungeon;
  const { tileSize: ts, originX: ox, originY: oy } = getBoardTransform(viewWidth, viewHeight, width, height);
  const boardW = width * ts;
  const boardH = height * ts;

  // Cartographic surveyor grid backdrop
  ctx.strokeStyle = biome.gridLine;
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

  // Render tiles (biome rock + walkable floor + wall masonry + environmental props)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const tileId = grid[idx];
      const tile = TILES[tileId];
      const px = ox + x * ts;
      const py = oy + y * ts;
      const hash = ((x * 73) ^ (y * 139) ^ (x * y * 31)) & 255;

      if (!tile.walkable) {
        drawBiomeRock(ctx, px, py, ts, x, y, hash, biome, timeSec);
        continue;
      }

      const isIsolated = reachableMask[idx] === 0;
      ctx.fillStyle = tile.category === 'corridor' ? biome.floorCorridor : biome.floorChamber;
      ctx.fillRect(px, py, ts, ts);

      // Subtle deterministic stone seams & biome micro-details
      ctx.strokeStyle = biome.floorSeam;
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
      if ((hash & 3) === 0 && ts >= 18) {
        ctx.beginPath();
        ctx.moveTo(px + ts * 0.5, py + 2);
        ctx.lineTo(px + ts * 0.5, py + ts - 2);
        ctx.stroke();
      }
      drawBiomeFloorMicroDetail(ctx, px, py, ts, hash, biome, timeSec);

      if (tileId === TileId.TREASURE_ROOM) {
        ctx.fillStyle = biome.treasureTint;
        ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
        drawCornerTicks(ctx, px + 3, py + 3, ts - 6, biome.treasureTick);
      } else if (tileId === TileId.TRAP_CHAMBER) {
        ctx.fillStyle = biome.trapTint;
        ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
      }

      if (opts.showHeatZones && isIsolated) {
        ctx.fillStyle = biome.isolatedTint;
        ctx.fillRect(px, py, ts, ts);
      }

      // Carved Wall Relief & Masonry along closed socket edges
      const wallW = Math.max(2.5, Math.floor(ts * 0.16));
      const shadowW = Math.max(2, Math.floor(wallW * 0.65));

      const closedN = !canStepBetween(grid, width, height, x, y, 0);
      const closedE = !canStepBetween(grid, width, height, x, y, 1);
      const closedS = !canStepBetween(grid, width, height, x, y, 2);
      const closedW = !canStepBetween(grid, width, height, x, y, 3);

      ctx.fillStyle = biome.wallShadow;
      if (closedN) ctx.fillRect(px, py + wallW, ts, shadowW);
      if (closedW) ctx.fillRect(px + wallW, py, shadowW, ts);

      if (closedN) {
        ctx.fillStyle = biome.wallFill;
        ctx.fillRect(px, py, ts, wallW);
        ctx.fillStyle = biome.wallBevel;
        ctx.fillRect(px, py + wallW - 1, ts, 1);
      }
      if (closedE) {
        ctx.fillStyle = biome.wallFill;
        ctx.fillRect(px + ts - wallW, py, wallW, ts);
        ctx.fillStyle = biome.wallBevel;
        ctx.fillRect(px + ts - wallW, py, 1, ts);
      }
      if (closedS) {
        ctx.fillStyle = biome.wallFill;
        ctx.fillRect(px, py + ts - wallW, ts, wallW);
        ctx.fillStyle = biome.wallBevel;
        ctx.fillRect(px, py + ts - wallW, ts, 1);
      }
      if (closedW) {
        ctx.fillStyle = biome.wallFill;
        ctx.fillRect(px, py, wallW, ts);
        ctx.fillStyle = biome.wallBevel;
        ctx.fillRect(px + wallW - 1, py, 1, ts);
      }

      // Creeping vines, torches, swaying kelp, glowing crystals, molten seepage along walls
      if (ts >= 16) {
        drawBiomeWallDecor(ctx, px, py, ts, wallW, x, y, closedN, closedE, closedS, closedW, biome, timeSec);
      }

      if (tileId === TileId.PILLAR_ROOM) {
        drawBiomePillar(ctx, px + ts * 0.5, py + ts * 0.5, ts, biome);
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
          ctx.fillStyle = tile.sockets[d] === 1 ? biome.exitUnlocked : biome.trapLethal;
          ctx.beginPath();
          ctx.arc(dirs[d][0], dirs[d][1], dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  drawMapFrame(ctx, ox, oy, boardW, boardH, biome);

  // A* Solvability Overlay (Start -> Key -> Exit)
  if (opts.showAStarPath || opts.gameSnapshot?.showGuidePath) {
    drawPathPolyline(ctx, ox, oy, ts, dungeon.pathToKey.path, biome.pathKeyColor, timeSec);
    drawPathPolyline(ctx, ox, oy, ts, dungeon.pathToExit.path, biome.pathExitColor, timeSec + 0.5);
  }

  // Start Seal
  drawStartSeal(ctx, ox + (entities.start.x + 0.5) * ts, oy + (entities.start.y + 0.5) * ts, ts, biome);

  // Spike Traps
  const trapPhase = opts.gameSnapshot ? opts.gameSnapshot.trapPhase : (timeSec * 0.35) % 1;
  const lethal = trapPhase >= 0.68 && trapPhase <= 0.94;
  const warn = trapPhase >= 0.45 && trapPhase < 0.68;
  for (const tr of entities.traps) {
    drawSpikeTrap(ctx, ox + (tr.x + 0.5) * ts, oy + (tr.y + 0.5) * ts, ts, warn, lethal, biome);
  }

  // Relics
  entities.treasures.forEach((tr, idx) => {
    if (opts.gameSnapshot?.collectedTreasures.has(idx)) return;
    const bob = Math.sin(timeSec * 3.6 + idx) * 1.5;
    drawRelicGem(ctx, ox + (tr.x + 0.5) * ts, oy + (tr.y + 0.5) * ts + bob, ts, biome);
  });

  // Brass Skeleton Key
  if (!opts.gameSnapshot?.hasKey) {
    const bob = Math.sin(timeSec * 4.2) * 1.8;
    drawBrassKey(ctx, ox + (entities.keyPos.x + 0.5) * ts, oy + (entities.keyPos.y + 0.5) * ts + bob, ts, biome);
  }

  // Exit Astrolabe
  const portalUnlocked = opts.gameSnapshot ? opts.gameSnapshot.hasKey : true;
  drawExitAstrolabe(
    ctx,
    ox + (entities.exitPos.x + 0.5) * ts,
    oy + (entities.exitPos.y + 0.5) * ts,
    ts,
    portalUnlocked,
    timeSec,
    biome
  );

  // Enemies & Live Play Tokens
  if (opts.gameSnapshot) {
    for (const en of opts.gameSnapshot.enemies) {
      if (!en.alive) continue;
      drawSentinel(ctx, ox + en.x * ts, oy + en.y * ts, ts, en.hitFlash > 0, en.hp, en.maxHp, biome);
    }

    for (const p of opts.gameSnapshot.projectiles) {
      const bx = ox + p.x * ts;
      const by = oy + p.y * ts;
      const br = Math.max(3.5, ts * 0.13);
      ctx.fillStyle = biome.boltOuter;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = biome.boltCore;
      ctx.beginPath();
      ctx.arc(bx, by, br * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const pt of opts.gameSnapshot.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(ox + pt.x * ts, oy + pt.y * ts, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Dash Afterimage Trail
    for (const tp of opts.gameSnapshot.dashTrail) {
      const k = Math.max(0, tp.life / tp.maxLife);
      ctx.save();
      ctx.globalAlpha = k * 0.42;
      ctx.fillStyle = biome.explorerCloak;
      ctx.beginPath();
      ctx.arc(ox + tp.x * ts, oy + tp.y * ts, ts * 0.24 * (0.65 + k * 0.35), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = biome.explorerLantern;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    const blink = opts.gameSnapshot.invulnTimer > 0 && Math.floor(timeSec * 20) % 2 === 0;
    if (!blink) {
      drawExplorer(
        ctx,
        ox + opts.gameSnapshot.playerX * ts,
        oy + opts.gameSnapshot.playerY * ts,
        ts,
        opts.gameSnapshot.facingX,
        opts.gameSnapshot.facingY,
        biome
      );
    }
  } else {
    for (const pos of entities.enemies) {
      drawSentinel(ctx, ox + (pos.x + 0.5) * ts, oy + (pos.y + 0.5) * ts, ts, false, 2, 2, biome);
    }
  }

  // Lightweight biome ambient motes / bubbles / spores / embers
  drawBiomeAmbience(ctx, ox, oy, boardW, boardH, biome, timeSec);

  // Torchlight Fog of War overlay (optional in Play Mode)
  if (opts.gameSnapshot?.fogOfWar) {
    drawFogOfWarOverlay(ctx, ox, oy, ts, width, height, opts.gameSnapshot, biome);
  }

  // Mixed-Initiative Drafting Brush Hover Frame (Lab Edit Mode)
  if (
    opts.editMode &&
    opts.hoverTile &&
    !opts.gameSnapshot &&
    opts.hoverTile.x > 0 &&
    opts.hoverTile.x < width - 1 &&
    opts.hoverTile.y > 0 &&
    opts.hoverTile.y < height - 1
  ) {
    ctx.save();
    ctx.strokeStyle = biome.bracketStroke;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(
      ox + opts.hoverTile.x * ts + 1.5,
      oy + opts.hoverTile.y * ts + 1.5,
      ts - 3,
      ts - 3
    );
    ctx.restore();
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
  step: WfcStep,
  biome: BiomeTheme
): void {
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = biome.parchmentBg;
  ctx.fillRect(0, 0, viewWidth, viewHeight);

  const { tileSize: ts, originX: ox, originY: oy } = getBoardTransform(viewWidth, viewHeight, width, height);
  const [lr, lg, lb] = biome.wfcLowRgb;
  const [hr, hg, hb] = biome.wfcHighRgb;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const px = ox + x * ts;
      const py = oy + y * ts;
      const collapsedTile = step.collapsedGrid[idx];

      if (collapsedTile >= 0) {
        const tile = TILES[collapsedTile as TileId];
        if (tile.walkable) {
          ctx.fillStyle = biome.floorChamber;
          ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
          ctx.strokeStyle = biome.floorSeam;
          ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
        } else {
          ctx.fillStyle = biome.rockBase;
          ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
        }
      } else {
        const candidates = step.candidateCounts[idx];
        const ratio = Math.max(0, Math.min(1, candidates / TILE_COUNT));
        const r = Math.round(lr + (hr - lr) * ratio);
        const g = Math.round(lg + (hg - lg) * ratio);
        const b = Math.round(lb + (hb - lb) * ratio);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);

        ctx.fillStyle = ratio > 0.52 ? '#fcf9f2' : INK_DARK;
        ctx.font = `700 ${Math.max(9, Math.floor(ts * 0.34))}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(candidates), px + ts * 0.5, py + ts * 0.5);
      }

      if (idx === step.cellIndex) {
        ctx.strokeStyle = biome.bracketStroke;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
      }
    }
  }

  drawMapFrame(ctx, ox, oy, width * ts, height * ts, biome);
  ctx.restore();
}

function drawBiomeRock(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  gx: number,
  gy: number,
  hash: number,
  biome: BiomeTheme,
  timeSec: number
): void {
  ctx.fillStyle = biome.rockBase;
  ctx.fillRect(px, py, ts, ts);

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, ts, ts);
  ctx.clip();

  if (biome.id === 'crypt') {
    ctx.strokeStyle = biome.rockInk;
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

    if (hash % 5 === 0) {
      ctx.fillStyle = biome.rockAccent;
      ctx.beginPath();
      ctx.arc(px + ts * 0.35, py + ts * 0.45, Math.max(2, ts * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (biome.id === 'atlantis') {
    // Bathymetric oceanic contour ripples + coral flecks
    ctx.strokeStyle = biome.rockInk;
    ctx.lineWidth = 1.1;
    for (const row of [0.28, 0.66]) {
      ctx.beginPath();
      ctx.moveTo(px - 2, py + ts * row);
      ctx.bezierCurveTo(
        px + ts * 0.33,
        py + ts * (row - 0.14),
        px + ts * 0.66,
        py + ts * (row + 0.14),
        px + ts + 2,
        py + ts * row
      );
      ctx.stroke();
    }
    if (hash % 6 === 0) {
      ctx.fillStyle = biome.rockAccent;
      ctx.beginPath();
      ctx.arc(px + ts * 0.62, py + ts * 0.44, Math.max(1.8, ts * 0.08), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (biome.id === 'agartha') {
    // Stratified cavern rock beds + subtle crystal glints
    ctx.strokeStyle = biome.rockInk;
    ctx.lineWidth = 1;
    for (const frac of [0.25, 0.52, 0.78]) {
      const skew = ((hash & 7) - 3.5) * 0.8;
      ctx.beginPath();
      ctx.moveTo(px, py + ts * frac + skew);
      ctx.lineTo(px + ts, py + ts * frac - skew);
      ctx.stroke();
    }
    if (hash % 5 === 0) {
      ctx.fillStyle = biome.rockAccent;
      ctx.beginPath();
      ctx.moveTo(px + ts * 0.5, py + ts * 0.24);
      ctx.lineTo(px + ts * 0.64, py + ts * 0.52);
      ctx.lineTo(px + ts * 0.5, py + ts * 0.76);
      ctx.lineTo(px + ts * 0.36, py + ts * 0.52);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Caldera: dark volcanic basalt with pulsing molten magma veins
    ctx.strokeStyle = biome.rockInk;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(px, py + ts * 0.35);
    ctx.lineTo(px + ts * 0.45, py + ts * 0.52);
    ctx.lineTo(px + ts, py + ts * 0.3);
    ctx.stroke();

    if (hash % 3 !== 0) {
      const pulse = 0.65 + 0.35 * Math.sin(timeSec * 2.2 + gx * 1.7 + gy * 2.3);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = biome.rockAccent;
      ctx.lineWidth = Math.max(1.6, ts * 0.09);
      ctx.beginPath();
      if ((hash & 1) === 0) {
        ctx.moveTo(px, py + ts * 0.72);
        ctx.lineTo(px + ts * 0.48, py + ts * 0.55);
        ctx.lineTo(px + ts, py + ts * 0.78);
      } else {
        ctx.moveTo(px + ts * 0.32, py);
        ctx.lineTo(px + ts * 0.54, py + ts * 0.48);
        ctx.lineTo(px + ts * 0.42, py + ts);
      }
      ctx.stroke();

      ctx.strokeStyle = biome.decorSecondary;
      ctx.lineWidth = Math.max(0.8, ts * 0.035);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  ctx.restore();
}

function drawBiomeFloorMicroDetail(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  hash: number,
  biome: BiomeTheme,
  timeSec: number
): void {
  if (ts < 18) return;

  if (biome.id === 'crypt') {
    if (hash % 9 === 0) {
      ctx.strokeStyle = 'rgba(43, 38, 32, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + ts * 0.25, py + ts * 0.72);
      ctx.lineTo(px + ts * 0.44, py + ts * 0.58);
      ctx.lineTo(px + ts * 0.62, py + ts * 0.66);
      ctx.stroke();
    } else if (hash % 11 === 0) {
      ctx.fillStyle = 'rgba(53, 102, 72, 0.16)';
      ctx.beginPath();
      ctx.arc(px + ts * 0.24, py + ts * 0.28, ts * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (biome.id === 'atlantis') {
    if (hash % 11 === 0) {
      ctx.strokeStyle = 'rgba(27, 101, 117, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px + ts * 0.5, py + ts * 0.5, ts * 0.23, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (biome.id === 'agartha') {
    if (hash % 10 === 0) {
      // Tiny glowing twin subterranean mushrooms in corner
      const mx = px + ts * 0.25;
      const my = py + ts * 0.76;
      const glow = 0.7 + 0.3 * Math.sin(timeSec * 2.4 + hash);
      ctx.save();
      ctx.globalAlpha = glow;
      ctx.fillStyle = biome.decorSecondary;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(2, ts * 0.085), Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = biome.decorAccent;
      ctx.beginPath();
      ctx.arc(mx + ts * 0.12, my + ts * 0.04, Math.max(1.5, ts * 0.06), Math.PI, 0);
      ctx.fill();
      ctx.restore();
    }
  } else {
    if (hash % 10 === 0) {
      ctx.fillStyle = 'rgba(34, 25, 22, 0.08)';
      ctx.beginPath();
      ctx.arc(px + ts * 0.65, py + ts * 0.65, ts * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else if (hash % 13 === 0) {
      ctx.strokeStyle = 'rgba(224, 88, 34, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + ts * 0.28, py + ts * 0.32);
      ctx.lineTo(px + ts * 0.48, py + ts * 0.46);
      ctx.stroke();
    }
  }
}

function drawBiomeWallDecor(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  wallW: number,
  gx: number,
  gy: number,
  closedN: boolean,
  closedE: boolean,
  closedS: boolean,
  closedW: boolean,
  biome: BiomeTheme,
  timeSec: number
): void {
  const edgeSeed = (edge: number) => ((gx * 41 + gy * 97 + edge * 53) & 255);

  const renderEdge = (edge: number) => {
    const h = edgeSeed(edge);
    if (h % 3 !== 0) return;

    ctx.save();
    // Transform local edge space so anchor is on top edge [0..ts, y=wallW] pointing downward (+y into room)
    if (edge === 0) {
      ctx.translate(px, py + wallW);
    } else if (edge === 1) {
      ctx.translate(px + ts - wallW, py);
      ctx.rotate(Math.PI / 2);
    } else if (edge === 2) {
      ctx.translate(px + ts, py + ts - wallW);
      ctx.rotate(Math.PI);
    } else {
      ctx.translate(px + wallW, py + ts);
      ctx.rotate(-Math.PI / 2);
    }

    const span = ts * 0.56;
    const startX = ts * 0.22;

    if (biome.id === 'crypt') {
      if (h % 9 === 0) {
        // Wall Torch Sconce with warm pulsing flame
        const tx = ts * 0.5;
        const flicker = 0.85 + 0.15 * Math.sin(timeSec * 9.5 + gx + gy * 2);
        ctx.fillStyle = 'rgba(227, 184, 87, 0.26)';
        ctx.beginPath();
        ctx.arc(tx, ts * 0.14, ts * 0.20 * flicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK_DARK;
        ctx.fillRect(tx - 1.5, -1, 3, ts * 0.10);
        ctx.fillStyle = '#e06324';
        ctx.beginPath();
        ctx.arc(tx, ts * 0.11, Math.max(2, ts * 0.07) * flicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f5d26b';
        ctx.beginPath();
        ctx.arc(tx, ts * 0.10, Math.max(1.2, ts * 0.038), 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Creeping Botanical Ivy Vine + leaves
        const drop = ts * 0.20;
        ctx.strokeStyle = biome.decorPrimary;
        ctx.lineWidth = Math.max(1.2, ts * 0.045);
        ctx.beginPath();
        ctx.moveTo(startX, -0.5);
        ctx.bezierCurveTo(startX + span * 0.35, drop * 0.9, startX + span * 0.65, drop * 0.25, startX + span, drop * 0.75);
        ctx.stroke();

        ctx.fillStyle = biome.decorSecondary;
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 0.7;
        for (const t of [0.22, 0.55, 0.88]) {
          const lx = startX + span * t;
          const ly = drop * (0.35 + 0.35 * Math.sin(t * 5 + h));
          ctx.beginPath();
          ctx.ellipse(lx, ly, Math.max(1.8, ts * 0.065), Math.max(1.1, ts * 0.038), t * 1.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else if (biome.id === 'atlantis') {
      // Swaying sea kelp ribbons + coral nubs
      const sway = Math.sin(timeSec * 2.1 + gx + gy + edge) * ts * 0.06;
      ctx.strokeStyle = biome.decorPrimary;
      ctx.lineWidth = Math.max(1.4, ts * 0.055);
      ctx.beginPath();
      ctx.moveTo(ts * 0.34, 0);
      ctx.quadraticCurveTo(ts * 0.38 + sway, ts * 0.14, ts * 0.30 + sway * 1.4, ts * 0.26);
      ctx.stroke();

      ctx.strokeStyle = biome.decorSecondary;
      ctx.beginPath();
      ctx.moveTo(ts * 0.62, 0);
      ctx.quadraticCurveTo(ts * 0.56 - sway, ts * 0.11, ts * 0.65 + sway, ts * 0.21);
      ctx.stroke();

      if (h % 6 === 0) {
        ctx.fillStyle = biome.decorAccent;
        ctx.beginPath();
        ctx.arc(ts * 0.48, ts * 0.06, Math.max(1.8, ts * 0.06), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (biome.id === 'agartha') {
      if (h % 6 === 0) {
        // Amethyst / Jade Crystal Cluster
        const cx = ts * 0.5;
        ctx.fillStyle = biome.decorPrimary;
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 0.8;
        for (const [dx, hFrac, tilt] of [
          [-ts * 0.07, 0.18, -0.1],
          [0, 0.24, 0],
          [ts * 0.07, 0.16, 0.1]
        ] as [number, number, number][]) {
          ctx.beginPath();
          ctx.moveTo(cx + dx - ts * 0.04, 0);
          ctx.lineTo(cx + dx + ts * tilt, ts * hFrac);
          ctx.lineTo(cx + dx + ts * 0.04, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // Hanging Golden Cavern Tendrils
        ctx.strokeStyle = biome.decorAccent;
        ctx.lineWidth = Math.max(1.1, ts * 0.04);
        ctx.beginPath();
        ctx.moveTo(startX + span * 0.2, 0);
        ctx.quadraticCurveTo(startX + span * 0.4, ts * 0.14, startX + span * 0.5, ts * 0.22);
        ctx.moveTo(startX + span * 0.7, 0);
        ctx.quadraticCurveTo(startX + span * 0.65, ts * 0.10, startX + span * 0.8, ts * 0.16);
        ctx.stroke();
      }
    } else {
      // Caldera: Molten Magma Seepage Cracks + Ember Glow
      const pulse = 0.65 + 0.35 * Math.sin(timeSec * 3.0 + gx * 2 + gy + edge);
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = biome.decorPrimary;
      ctx.lineWidth = Math.max(1.4, ts * 0.06);
      ctx.beginPath();
      ctx.moveTo(ts * 0.35, -1);
      ctx.lineTo(ts * 0.44, ts * 0.10);
      ctx.lineTo(ts * 0.56, ts * 0.18);
      ctx.stroke();

      ctx.fillStyle = biome.decorSecondary;
      ctx.beginPath();
      ctx.arc(ts * 0.44, ts * 0.10, Math.max(1.4, ts * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  if (closedN) renderEdge(0);
  if (closedE) renderEdge(1);
  if (closedS) renderEdge(2);
  if (closedW) renderEdge(3);
}

function drawBiomePillar(ctx: CanvasRenderingContext2D, cx: number, cy: number, ts: number, biome: BiomeTheme): void {
  const pr = Math.max(3.5, ts * 0.18);
  ctx.fillStyle = biome.wallShadow;
  ctx.beginPath();
  ctx.arc(cx + 2, cy + 2, pr, 0, Math.PI * 2);
  ctx.fill();

  if (biome.id === 'atlantis') {
    // Round fluted Greek marble column
    ctx.fillStyle = biome.pillarFill;
    ctx.strokeStyle = biome.pillarStroke;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = biome.pillarHighlight;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, pr * 0.55, 0, Math.PI * 2);
    ctx.stroke();
  } else if (biome.id === 'agartha') {
    // Hexagonal crystal obelisk
    ctx.fillStyle = biome.pillarFill;
    ctx.strokeStyle = biome.pillarStroke;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const vx = cx + Math.cos(a) * pr;
      const vy = cy + Math.sin(a) * pr;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = biome.pillarHighlight;
    ctx.beginPath();
    ctx.arc(cx - pr * 0.25, cy - pr * 0.25, pr * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (biome.id === 'caldera') {
    // Dark jagged basalt monolith with molten base fissure
    ctx.fillStyle = biome.pillarFill;
    ctx.strokeStyle = biome.pillarStroke;
    ctx.lineWidth = 1.5;
    ctx.fillRect(cx - pr, cy - pr, pr * 2, pr * 2);
    ctx.strokeRect(cx - pr, cy - pr, pr * 2, pr * 2);
    ctx.strokeStyle = biome.pillarHighlight;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - pr * 0.55, cy + pr * 0.4);
    ctx.lineTo(cx, cy - pr * 0.3);
    ctx.lineTo(cx + pr * 0.5, cy + pr * 0.25);
    ctx.stroke();
  } else {
    // Crypt beveled carved column with moss tuft
    ctx.fillStyle = biome.pillarFill;
    ctx.fillRect(cx - pr, cy - pr, pr * 2, pr * 2);
    ctx.strokeStyle = biome.pillarStroke;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - pr, cy - pr, pr * 2, pr * 2);
    ctx.strokeStyle = biome.pillarHighlight;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - pr + 1.5, cy + pr - 1.5);
    ctx.lineTo(cx - pr + 1.5, cy - pr + 1.5);
    ctx.lineTo(cx + pr - 1.5, cy - pr + 1.5);
    ctx.stroke();
    ctx.fillStyle = biome.decorPrimary;
    ctx.beginPath();
    ctx.arc(cx + pr * 0.45, cy - pr * 0.45, pr * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBiomeAmbience(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  w: number,
  h: number,
  biome: BiomeTheme,
  timeSec: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, w, h);
  ctx.clip();

  const count = 18;
  for (let i = 0; i < count; i++) {
    const seedX = ((i * 79 + 19) % 100) / 100;
    const seedY = ((i * 47 + 61) % 100) / 100;

    if (biome.id === 'atlantis') {
      // Rising bubbles
      const px = ox + seedX * w + Math.sin(timeSec * 1.4 + i) * 6;
      const py = oy + ((seedY - timeSec * (0.04 + (i % 3) * 0.015)) % 1 + 1) % 1 * h;
      const r = 1.8 + (i % 3) * 0.9;
      ctx.strokeStyle = biome.decorSecondary;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px - r * 0.35, py - r * 0.35, 0.7, 0, Math.PI * 2);
      ctx.fill();
    } else if (biome.id === 'caldera') {
      // Rising glowing embers
      const px = ox + seedX * w + Math.sin(timeSec * 2.5 + i * 1.7) * 8;
      const py = oy + (((seedY - timeSec * (0.07 + (i % 4) * 0.02)) % 1 + 1) % 1) * h;
      ctx.globalAlpha = 0.38 + 0.35 * Math.sin(timeSec * 5 + i);
      ctx.fillStyle = i % 2 === 0 ? biome.decorSecondary : biome.decorPrimary;
      ctx.beginPath();
      ctx.arc(px, py, 1.4 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Drifting golden dust motes (Crypt) or luminous spores (Agartha)
      const px = ox + (((seedX + Math.sin(timeSec * 0.35 + i) * 0.04) % 1 + 1) % 1) * w;
      const py = oy + (((seedY + Math.cos(timeSec * 0.28 + i * 1.3) * 0.04) % 1 + 1) % 1) * h;
      ctx.globalAlpha = 0.25 + 0.22 * Math.sin(timeSec * 2 + i);
      ctx.fillStyle = biome.ambientColor;
      ctx.beginPath();
      ctx.arc(px, py, 1.4 + (i % 3) * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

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

function drawMapFrame(ctx: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number, biome: BiomeTheme): void {
  ctx.strokeStyle = biome.frameStroke;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(ox - 0.5, oy - 0.5, w + 1, h + 1);

  const b = 7;
  ctx.strokeStyle = biome.bracketStroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(ox - 4, oy + b);
  ctx.lineTo(ox - 4, oy - 4);
  ctx.lineTo(ox + b, oy - 4);
  ctx.moveTo(ox + w - b, oy - 4);
  ctx.lineTo(ox + w + 4, oy - 4);
  ctx.lineTo(ox + w + 4, oy + b);
  ctx.moveTo(ox - 4, oy + h - b);
  ctx.lineTo(ox - 4, oy + h + 4);
  ctx.lineTo(ox + b, oy + h + 4);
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

function drawStartSeal(ctx: CanvasRenderingContext2D, cx: number, cy: number, ts: number, biome: BiomeTheme): void {
  const outer = ts * 0.29;
  const inner = ts * 0.10;
  ctx.save();
  ctx.fillStyle = biome.startColor;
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

  ctx.fillStyle = biome.floorChamber;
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
  lethal: boolean,
  biome: BiomeTheme
): void {
  const r = ts * 0.27;
  ctx.fillStyle = biome.trapPlate;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.strokeStyle = lethal ? biome.trapLethal : warn ? biome.trapWarn : biome.trapBorder;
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
      ctx.fillStyle = biome.trapLethal;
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
      ctx.fillStyle = warn ? biome.trapWarn : biome.trapBorder;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1.4, ts * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRelicGem(ctx: CanvasRenderingContext2D, cx: number, cy: number, ts: number, biome: BiomeTheme): void {
  const r = ts * 0.22;
  ctx.fillStyle = biome.wallShadow;
  ctx.beginPath();
  ctx.ellipse(cx + 1.5, cy + r * 0.85, r * 0.8, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = biome.relicBase;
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

  ctx.fillStyle = biome.relicHighlight;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r + 1.5);
  ctx.lineTo(cx + r * 0.55, cy);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx - r * 0.55, cy);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = biome.relicGlint;
  ctx.beginPath();
  ctx.arc(cx - r * 0.2, cy - r * 0.28, Math.max(1.2, ts * 0.038), 0, Math.PI * 2);
  ctx.fill();
}

function drawBrassKey(ctx: CanvasRenderingContext2D, cx: number, cy: number, ts: number, biome: BiomeTheme): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(184, 130, 29, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, ts * 0.33, 0, Math.PI * 2);
  ctx.stroke();

  const bowR = ts * 0.11;
  const bowX = cx - ts * 0.11;
  ctx.strokeStyle = biome.keyStroke;
  ctx.fillStyle = biome.keyColor;
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  ctx.arc(bowX, cy, bowR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = biome.floorChamber;
  ctx.beginPath();
  ctx.arc(bowX, cy, bowR * 0.42, 0, Math.PI * 2);
  ctx.fill();

  const stemStart = bowX + bowR * 0.8;
  const stemEnd = cx + ts * 0.21;
  const toothW = Math.max(2, ts * 0.05);
  ctx.fillStyle = biome.keyColor;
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
  timeSec: number,
  biome: BiomeTheme
): void {
  const accent = unlocked ? biome.exitUnlocked : biome.exitLocked;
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
  ctx.fillStyle = unlocked ? biome.exitFillUnlocked : biome.exitFillLocked;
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
  maxHp: number,
  biome: BiomeTheme
): void {
  const r = ts * 0.25;
  ctx.fillStyle = biome.wallShadow;
  ctx.beginPath();
  ctx.ellipse(cx + 1.5, cy + r * 0.8, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = flash ? '#fcf9f2' : biome.sentinelBody;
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

  ctx.fillStyle = flash ? biome.sentinelBody : biome.sentinelTrim;
  ctx.fillRect(cx - r * 0.48, cy - r * 0.24, r * 0.96, Math.max(2, r * 0.26));
  ctx.fillStyle = biome.sentinelEye;
  ctx.fillRect(cx - r * 0.24, cy - r * 0.18, r * 0.48, Math.max(1.5, r * 0.14));

  if (hp < maxHp && hp > 0) {
    ctx.fillStyle = biome.trapWarn;
    ctx.fillRect(cx - r * 0.5, cy - r - 5, r, 2.5);
  }
}

function drawExplorer(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  ts: number,
  facingX: number,
  facingY: number,
  biome: BiomeTheme
): void {
  const r = ts * 0.26;
  ctx.fillStyle = biome.wallShadow;
  ctx.beginPath();
  ctx.ellipse(px + 1.5, py + r * 0.8, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = biome.explorerCloak;
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK_DARK;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = biome.explorerHood;
  ctx.beginPath();
  ctx.arc(px, py, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  const lx = px + facingX * r * 0.88;
  const ly = py + facingY * r * 0.88;
  ctx.fillStyle = biome.explorerLantern;
  ctx.beginPath();
  ctx.arc(lx, ly, Math.max(2.2, ts * 0.08), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK_DARK;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawFogOfWarOverlay(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  ts: number,
  width: number,
  height: number,
  snap: GameSnapshot,
  biome: BiomeTheme
): void {
  const px = ox + snap.playerX * ts;
  const py = oy + snap.playerY * ts;

  const grad = ctx.createRadialGradient(px, py, ts * 0.25, px, py, ts * 2.8);
  grad.addColorStop(0, 'rgba(244, 211, 126, 0.16)');
  grad.addColorStop(1, 'rgba(244, 211, 126, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(px, py, ts * 2.8, 0, Math.PI * 2);
  ctx.fill();

  const veilRgb =
    biome.id === 'atlantis' ? '12, 30, 38' : biome.id === 'agartha' ? '26, 18, 32' : '22, 17, 14';

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x + 0.5 - snap.playerX, y + 0.5 - snap.playerY);
      if (d <= 2.2) continue;

      const maxVeil = snap.exploredMask[y * width + x] ? 0.42 : 0.87;
      let alpha = maxVeil;
      if (d < 4.1) {
        const t = (d - 2.2) / 1.9;
        alpha = t * t * (3 - 2 * t) * maxVeil;
      }
      ctx.fillStyle = `rgba(${veilRgb}, ${alpha.toFixed(3)})`;
      ctx.fillRect(ox + x * ts, oy + y * ts, ts + 0.5, ts + 0.5);
    }
  }
}
