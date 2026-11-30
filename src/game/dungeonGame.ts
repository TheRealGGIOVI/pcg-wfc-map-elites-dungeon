import { synthAudio } from '../audio/synthAudio';
import { EvaluatedDungeon } from '../pcg/analyzer';
import { canStepBetween, findPathAStar, Vec2 } from '../pcg/astar';
import { TILES } from '../pcg/tiles';
import { DIR_DX, DIR_DY } from '../pcg/wfc';

export interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface EnemyState {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  path: Vec2[];
  repathTimer: number;
  patrolAngle: number;
  hitFlash: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

export interface GameSnapshot {
  status: 'playing' | 'won' | 'lost';
  hp: number;
  maxHp: number;
  hasKey: boolean;
  gold: number;
  kills: number;
  elapsedSec: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  showGuidePath: boolean;
  playerX: number;
  playerY: number;
  facingX: number;
  facingY: number;
  invulnTimer: number;
  shakeTimer: number;
  shakeIntensity: number;
  fogOfWar: boolean;
  exploredMask: Uint8Array;
  dashTrail: readonly TrailPoint[];
  trapPhase: number; // 0..1 repeating cycle
  enemies: readonly EnemyState[];
  projectiles: readonly Projectile[];
  particles: readonly Particle[];
  collectedTreasures: ReadonlySet<number>;
}

/**
 * Playable real-time top-down roguelike inside any WFC + MAP-Elites EvaluatedDungeon.
 * Enforces strict socket-aware wall collisions and drives Sentinel enemies via A*.
 */
export class PlayableDungeonSession {
  readonly dungeon: EvaluatedDungeon;

  private status: 'playing' | 'won' | 'lost' = 'playing';
  private playerX: number;
  private playerY: number;
  private facingX = 0;
  private facingY = -1;

  private hp = 4;
  private readonly maxHp = 4;
  private hasKey = false;
  private gold = 0;
  private kills = 0;
  private elapsedSec = 0;

  private invulnTimer = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private readonly dashMaxCooldown = 1.35;
  private fireCooldown = 0;
  private trapCycle = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private trailAccum = 0;
  showGuidePath = false;
  fogOfWar: boolean;

  private readonly keysDown = new Set<string>();
  private readonly collectedTreasures = new Set<number>();
  private readonly exploredMask: Uint8Array;
  private readonly enemies: EnemyState[] = [];
  private readonly projectiles: Projectile[] = [];
  private readonly particles: Particle[] = [];
  private readonly dashTrail: TrailPoint[] = [];

  constructor(dungeon: EvaluatedDungeon, initialFog = true) {
    this.dungeon = dungeon;
    this.fogOfWar = initialFog;
    this.exploredMask = new Uint8Array(dungeon.width * dungeon.height);
    this.playerX = dungeon.entities.start.x + 0.5;
    this.playerY = dungeon.entities.start.y + 0.5;
    this.revealAroundPlayer();

    dungeon.entities.enemies.forEach((pos, idx) => {
      this.enemies.push({
        id: idx,
        x: pos.x + 0.5,
        y: pos.y + 0.5,
        hp: 2,
        maxHp: 2,
        alive: true,
        path: [],
        repathTimer: idx * 0.12,
        patrolAngle: (idx * Math.PI) / 2,
        hitFlash: 0
      });
    });
  }

  onKeyDown(code: string): void {
    this.keysDown.add(code);
    if (this.status !== 'playing') return;

    if (code === 'Space' && this.dashCooldown <= 0) {
      this.dashTimer = 0.18;
      this.dashCooldown = this.dashMaxCooldown;
      this.invulnTimer = Math.max(this.invulnTimer, 0.24);
      synthAudio.playDash();
      this.spawnBurst(this.playerX, this.playerY, '#24527a', 10);
    } else if (code === 'KeyJ') {
      this.fireBolt(this.playerX + this.facingX * 2, this.playerY + this.facingY * 2);
    } else if (code === 'KeyM') {
      this.showGuidePath = !this.showGuidePath;
    } else if (code === 'KeyF') {
      this.toggleFogOfWar();
    }
  }

  toggleFogOfWar(): boolean {
    this.fogOfWar = !this.fogOfWar;
    return this.fogOfWar;
  }

  onKeyUp(code: string): void {
    this.keysDown.delete(code);
  }

  fireBolt(targetTileX: number, targetTileY: number): void {
    if (this.status !== 'playing' || this.fireCooldown > 0) return;

    const dx = targetTileX - this.playerX;
    const dy = targetTileY - this.playerY;
    const len = Math.hypot(dx, dy);
    const nx = len > 0.01 ? dx / len : this.facingX;
    const ny = len > 0.01 ? dy / len : this.facingY;

    this.facingX = nx;
    this.facingY = ny;
    this.fireCooldown = 0.24;
    this.projectiles.push({
      x: this.playerX + nx * 0.25,
      y: this.playerY + ny * 0.25,
      vx: nx * 12.5,
      vy: ny * 12.5,
      life: 0.9
    });
    synthAudio.playBolt();
  }

  update(dt: number): GameSnapshot {
    const clampedDt = Math.min(0.05, dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - clampedDt);

    if (this.status === 'playing') {
      this.elapsedSec += clampedDt;
      this.trapCycle = (this.trapCycle + clampedDt / 2.8) % 1;
      if (this.invulnTimer > 0) this.invulnTimer -= clampedDt;
      if (this.dashTimer > 0) {
        this.dashTimer -= clampedDt;
        this.trailAccum += clampedDt;
        if (this.trailAccum >= 0.026) {
          this.trailAccum = 0;
          this.dashTrail.push({ x: this.playerX, y: this.playerY, life: 0.24, maxLife: 0.24 });
        }
      } else {
        this.trailAccum = 0;
      }
      if (this.dashCooldown > 0) this.dashCooldown -= clampedDt;
      if (this.fireCooldown > 0) this.fireCooldown -= clampedDt;

      this.updatePlayer(clampedDt);
      this.revealAroundPlayer();
      this.updateProjectiles(clampedDt);
      this.updateEnemies(clampedDt);
      this.checkEnvironmentInteractions();
    }

    this.updateDashTrail(clampedDt);
    this.updateParticles(clampedDt);
    return this.getSnapshot();
  }

  getSnapshot(): GameSnapshot {
    return {
      status: this.status,
      hp: this.hp,
      maxHp: this.maxHp,
      hasKey: this.hasKey,
      gold: this.gold,
      kills: this.kills,
      elapsedSec: this.elapsedSec,
      dashCooldown: this.dashCooldown,
      dashMaxCooldown: this.dashMaxCooldown,
      showGuidePath: this.showGuidePath,
      playerX: this.playerX,
      playerY: this.playerY,
      facingX: this.facingX,
      facingY: this.facingY,
      invulnTimer: this.invulnTimer,
      shakeTimer: this.shakeTimer,
      shakeIntensity: this.shakeIntensity,
      fogOfWar: this.fogOfWar,
      exploredMask: this.exploredMask,
      dashTrail: this.dashTrail,
      trapPhase: this.trapCycle,
      enemies: this.enemies,
      projectiles: this.projectiles,
      particles: this.particles,
      collectedTreasures: this.collectedTreasures
    };
  }

  private updatePlayer(dt: number): void {
    let mx = 0;
    let my = 0;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) my -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) my += 1;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) mx -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) mx += 1;

    if (mx === 0 && my === 0 && this.dashTimer > 0) {
      mx = this.facingX;
      my = this.facingY;
    }

    const len = Math.hypot(mx, my);
    if (len <= 0.001) return;

    const nx = mx / len;
    const ny = my / len;
    this.facingX = nx;
    this.facingY = ny;

    const speed = this.dashTimer > 0 ? 10.8 : 4.6;
    const stepX = nx * speed * dt;
    const stepY = ny * speed * dt;

    if (this.canOccupy(this.playerX + stepX, this.playerY, 0.24)) {
      this.playerX += stepX;
    }
    if (this.canOccupy(this.playerX, this.playerY + stepY, 0.24)) {
      this.playerY += stepY;
    }
  }

  /**
   * Socket-aware collision check:
   * - Tiles with `walkable === false` block completely.
   * - Inside a tile with socket === 0 on an edge, a slim wall margin (0.16) keeps narrow corridors crisp
   *   and prevents crossing between disconnected parallel corridors!
   */
  private canOccupy(wx: number, wy: number, radius: number): boolean {
    const { width, height, grid } = this.dungeon;
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    if (tx < 0 || tx >= width || ty < 0 || ty >= height) return false;

    const tile = TILES[grid[ty * width + tx]];
    if (!tile.walkable) return false;

    const lx = wx - tx;
    const ly = wy - ty;
    const wallThickness = 0.16;

    // Check internal edge walls where socket === 0 OR neighbor doesn't reciprocate
    const checkDir = (dir: number, edgeDist: number): boolean => {
      if (edgeDist >= wallThickness + radius) return true;
      return canStepBetween(grid, width, height, tx, ty, dir);
    };

    if (!checkDir(0, ly)) return false; // North
    if (!checkDir(1, 1 - lx)) return false; // East
    if (!checkDir(2, 1 - ly)) return false; // South
    if (!checkDir(3, lx)) return false; // West

    return true;
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      if (p.life <= 0 || !this.canOccupy(p.x, p.y, 0.06)) {
        this.spawnBurst(p.x, p.y, '#24527a', 5);
        this.projectiles.splice(i, 1);
        continue;
      }

      let hitEnemy = false;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) <= 0.36) {
          e.hp -= 1;
          e.hitFlash = 0.15;
          hitEnemy = true;
          synthAudio.playHit();
          this.triggerShake(0.07, 2.0);
          this.spawnBurst(e.x, e.y, '#b8442a', 10);
          if (e.hp <= 0) {
            e.alive = false;
            this.kills++;
            this.gold += 50;
            this.triggerShake(0.14, 4.0);
            this.spawnBurst(e.x, e.y, '#c98a1e', 18);
          }
          break;
        }
      }
      if (hitEnemy) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateEnemies(dt: number): void {
    const pTile = { x: Math.floor(this.playerX), y: Math.floor(this.playerY) };

    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.hitFlash > 0) e.hitFlash -= dt;

      const distToPlayer = Math.hypot(this.playerX - e.x, this.playerY - e.y);
      e.repathTimer -= dt;

      if (distToPlayer < 6.5 && e.repathTimer <= 0) {
        e.repathTimer = 0.42;
        const eTile = { x: Math.floor(e.x), y: Math.floor(e.y) };
        const res = findPathAStar(this.dungeon.grid, this.dungeon.width, this.dungeon.height, eTile, pTile);
        e.path = res.found ? res.path : [];
      }

      if (distToPlayer < 6.5 && e.path.length >= 2) {
        const nextCell = e.path[1];
        const tx = nextCell.x + 0.5;
        const ty = nextCell.y + 0.5;
        const dx = tx - e.x;
        const dy = ty - e.y;
        const len = Math.hypot(dx, dy);
        if (len > 0.05) {
          const spd = 2.45 * dt;
          e.x += (dx / len) * spd;
          e.y += (dy / len) * spd;
        } else {
          e.path.shift();
        }
      } else {
        // Gentle socket-valid patrol drift
        const vx = Math.cos(e.patrolAngle) * 1.35 * dt;
        const vy = Math.sin(e.patrolAngle) * 1.35 * dt;
        if (this.canOccupy(e.x + vx, e.y + vy, 0.22)) {
          e.x += vx;
          e.y += vy;
        } else {
          e.patrolAngle += Math.PI * 0.65;
        }
      }

      if (distToPlayer <= 0.42 && this.invulnTimer <= 0) {
        this.damagePlayer(1);
      }
    }
  }

  private checkEnvironmentInteractions(): void {
    const { entities } = this.dungeon;

    if (!this.hasKey && Math.hypot(this.playerX - (entities.keyPos.x + 0.5), this.playerY - (entities.keyPos.y + 0.5)) <= 0.48) {
      this.hasKey = true;
      this.gold += 150;
      synthAudio.playKey();
      this.triggerShake(0.10, 2.5);
      this.spawnBurst(entities.keyPos.x + 0.5, entities.keyPos.y + 0.5, '#c98a1e', 20);
    }

    entities.treasures.forEach((tr, idx) => {
      if (this.collectedTreasures.has(idx)) return;
      if (Math.hypot(this.playerX - (tr.x + 0.5), this.playerY - (tr.y + 0.5)) <= 0.48) {
        this.collectedTreasures.add(idx);
        this.gold += 100;
        if (this.hp < this.maxHp) this.hp++;
        synthAudio.playPickup();
        this.spawnBurst(tr.x + 0.5, tr.y + 0.5, '#2a6f56', 14);
      }
    });

    // Spike traps are lethal during [0.68, 0.94] of their repeating cycle
    if (this.trapCycle >= 0.68 && this.trapCycle <= 0.94 && this.invulnTimer <= 0) {
      for (const trap of entities.traps) {
        if (Math.hypot(this.playerX - (trap.x + 0.5), this.playerY - (trap.y + 0.5)) <= 0.36) {
          this.damagePlayer(1);
          break;
        }
      }
    }

    if (this.hasKey && Math.hypot(this.playerX - (entities.exitPos.x + 0.5), this.playerY - (entities.exitPos.y + 0.5)) <= 0.50) {
      this.status = 'won';
      synthAudio.playWin();
      this.spawnBurst(this.playerX, this.playerY, '#2a6f56', 28);
    }
  }

  private damagePlayer(amount: number): void {
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 1.05;
    synthAudio.playHit();
    this.triggerShake(0.24, 6.5);
    this.spawnBurst(this.playerX, this.playerY, '#b8442a', 16);
    if (this.hp <= 0) {
      this.status = 'lost';
      synthAudio.playFail();
    }
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private revealAroundPlayer(): void {
    const { width, height } = this.dungeon;
    const minX = Math.max(0, Math.floor(this.playerX - 4));
    const maxX = Math.min(width - 1, Math.ceil(this.playerX + 4));
    const minY = Math.max(0, Math.floor(this.playerY - 4));
    const maxY = Math.min(height - 1, Math.ceil(this.playerY + 4));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (Math.hypot(x + 0.5 - this.playerX, y + 0.5 - this.playerY) <= 3.85) {
          this.exploredMask[y * width + x] = 1;
        }
      }
    }
  }

  private updateDashTrail(dt: number): void {
    for (let i = this.dashTrail.length - 1; i >= 0; i--) {
      const tp = this.dashTrail[i];
      tp.life -= dt;
      if (tp.life <= 0) this.dashTrail.splice(i, 1);
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 1.2 + Math.random() * 3.4;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.38,
        maxLife: 0.38,
        color,
        size: 2.5 + Math.random() * 2.5
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }
}

void DIR_DX;
void DIR_DY;
