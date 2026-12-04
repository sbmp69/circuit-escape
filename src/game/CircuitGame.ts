import { GAME_CONFIG, NodeColor, SkinTheme } from '../config/gameConfig';
import { sound } from '../services/audio';
import { haptics } from '../services/haptics';
import { BoosterType, monetization } from '../services/monetization';
import { dirDelta, EnergyNode, ExitPort, generateLevel, LevelData, rotateDirCW } from './levelGenerator';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface TrailPoint {
  x: number;
  y: number;
  alpha: number;
  color: string;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface GameCallbacks {
  onHudUpdate: (info: {
    level: number;
    isBoss: boolean;
    shields: number;
    movesLeft: number;
    remaining: number;
    total: number;
    streak: number;
    overclock: boolean;
    activeBooster: BoosterType | null;
  }) => void;
  onLevelComplete: (coinsEarned: number, gemsEarned: number, overclockBonus: boolean, stars: number) => void;
  onOutOfShields: () => void;
  onNearMiss: (clearedPct: number) => void;
  onOutOfMoves: () => void;
}

export class CircuitGame {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: GameCallbacks;

  private levelData!: LevelData;
  private shields: number = GAME_CONFIG.maxShields;
  private movesLeft = 20;
  private streak = 0;
  private lastClearTime = 0;
  private lastInputTime = 0;
  private overclock = false;
  private activeBooster: BoosterType | null = null;

  private particles: Particle[] = [];
  private trails: TrailPoint[] = [];
  private popups: FloatingPopup[] = [];

  private hitStopUntil = 0;
  private shakeUntil = 0;
  private lastFrameTime = 0;
  private rafId = 0;
  private isEnded = false;

  // Layout metrics
  private boardX = 0;
  private boardY = 0;
  private boardSize = 0;
  private cellSize = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: GameCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.callbacks = callbacks;

    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.resize();
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
  }

  public resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = rect ? rect.width : 360;
    const h = rect ? rect.height : 420;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = 28; // space for outer Exit Ports
    const avail = Math.min(w, h) - pad * 2;
    this.boardSize = Math.max(200, avail);
    this.boardX = (w - this.boardSize) / 2;
    this.boardY = (h - this.boardSize) / 2;
    if (this.levelData) {
      this.cellSize = this.boardSize / this.levelData.gridSize;
      this.syncNodePositions();
    }
  }

  public startLevel(level: number): void {
    this.levelData = generateLevel(level);
    this.shields = GAME_CONFIG.maxShields;
    this.movesLeft = this.levelData.nodes.length + Math.max(4, Math.floor(this.levelData.gridSize * 1.2));
    this.streak = 0;
    this.lastInputTime = performance.now();
    this.overclock = false;
    this.activeBooster = null;
    this.particles = [];
    this.trails = [];
    this.popups = [];
    this.isEnded = false;
    this.cellSize = this.boardSize / this.levelData.gridSize;
    this.syncNodePositions();
    this.emitHud();

    cancelAnimationFrame(this.rafId);
    this.lastFrameTime = performance.now();
    const loop = (now: number) => {
      this.update(now);
      this.render(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public setActiveBooster(booster: BoosterType | null): void {
    if (booster === 'shield') {
      if (this.shields < GAME_CONFIG.maxShields && monetization.consumeBooster('shield')) {
        this.shields = Math.min(GAME_CONFIG.maxShields, this.shields + 1);
        sound.playClear(2);
        this.activeBooster = null;
        this.emitHud();
      }
      return;
    }
    this.activeBooster = this.activeBooster === booster ? null : booster;
    this.emitHud();
  }

  public reviveWithShield(): void {
    this.shields = 1;
    this.isEnded = false;
    sound.playClear(1);
    this.emitHud();
  }

  public continueFromSamePhase(makeEasier: boolean): void {
    this.shields = GAME_CONFIG.maxShields;
    this.isEnded = false;

    if (makeEasier) {
      const skin = this.getSkin();
      // Crack all ice nodes to make the remaining puzzle easier
      for (const node of this.levelData.nodes) {
        if (node.state === 'idle' && node.iceHits > 0) {
          node.iceHits = 0;
          this.spawnBurst(node.x, node.y, '#bae6fd', 8);
        }
      }
      // Clear up to continueEaseClearCount idle nodes
      const idleNodes = this.levelData.nodes.filter((n) => n.state === 'idle');
      const toClear = idleNodes.slice(0, GAME_CONFIG.continueEaseClearCount);
      for (const node of toClear) {
        node.state = 'cleared';
        this.spawnBurst(node.x, node.y, skin.colors[node.color].glow, 14);
      }
    }

    sound.playClear(2);
    this.emitHud();

    const remaining = this.levelData.nodes.filter((n) => n.state !== 'cleared').length;
    if (remaining === 0 && !this.isEnded) {
      this.isEnded = true;
      sound.playVictory();
      const cfg = GAME_CONFIG.economy;
      const coinsEarned = cfg.baseLevelCoins + this.levelData.level * cfg.coinsPerLevelStep;
      const gemsEarned = cfg.baseLevelGems;
      setTimeout(() => this.callbacks.onLevelComplete(coinsEarned, gemsEarned, false, 3), 320);
    }
  }

  public addExtraMoves(count: number): void {
    this.movesLeft += count;
    this.isEnded = false;
    sound.playClear(2);
    this.emitHud();
  }

  private syncNodePositions(): void {
    for (const node of this.levelData.nodes) {
      if (node.state === 'idle') {
        node.x = this.boardX + (node.col + 0.5) * this.cellSize;
        node.y = this.boardY + (node.row + 0.5) * this.cellSize;
      }
    }
  }

  private emitHud(): void {
    const remaining = this.levelData.nodes.filter((n) => n.state !== 'cleared').length;
    this.callbacks.onHudUpdate({
      level: this.levelData.level,
      isBoss: this.levelData.isBoss,
      shields: this.shields,
      movesLeft: this.movesLeft,
      remaining,
      total: this.levelData.nodes.length,
      streak: this.streak,
      overclock: this.overclock,
      activeBooster: this.activeBooster,
    });
  }

  private getSkin(): SkinTheme {
    const activeId = monetization.getState().activeSkin;
    return GAME_CONFIG.skins.find((s) => s.id === activeId) ?? GAME_CONFIG.skins[0];
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.isEnded) return;
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    const col = Math.floor((px - this.boardX) / this.cellSize);
    const row = Math.floor((py - this.boardY) / this.cellSize);
    if (row < 0 || row >= this.levelData.gridSize || col < 0 || col >= this.levelData.gridSize) {
      return;
    }

    const node = this.levelData.nodes.find((n) => n.state === 'idle' && n.row === row && n.col === col);
    if (!node) return;

    // Handle Booster targeting
    if (this.activeBooster === 'emp') {
      if (monetization.consumeBooster('emp')) {
        node.state = 'cleared';
        this.spawnBurst(node.x, node.y, this.getSkin().colors[node.color].glow, 18);
        sound.playClear(3);
        this.activeBooster = null;
        this.onNodeCleared(node);
      }
      return;
    }

    if (this.activeBooster === 'rotate') {
      if (monetization.consumeBooster('rotate')) {
        node.dir = rotateDirCW(node.dir);
        sound.playClick();
        this.activeBooster = null;
        this.emitHud();
      }
      return;
    }

    // Locked / Ice node cannot be launched
    if (node.iceHits > 0) {
      sound.playImpact();
      haptics.heavy();
      this.shakeUntil = performance.now() + 90;
      return;
    }

    sound.playLaunch();
    haptics.light();
    this.lastInputTime = performance.now();
    this.movesLeft = Math.max(0, this.movesLeft - 1);
    this.emitHud();
    this.launchNode(node);
  }

  private launchNode(node: EnergyNode): void {
    const { dr, dc } = dirDelta(node.dir);
    let cr = node.row + dr;
    let cc = node.col + dc;
    let blocker: EnergyNode | undefined;

    while (cr >= 0 && cr < this.levelData.gridSize && cc >= 0 && cc < this.levelData.gridSize) {
      blocker = this.levelData.nodes.find((n) => n.state === 'idle' && n.row === cr && n.col === cc);
      if (blocker) break;
      cr += dr;
      cc += dc;
    }

    if (blocker) {
      // Collision!
      node.state = 'bouncing';
      node.bounceProgress = 0;
      node.hitRow = blocker.row - dr * 0.35;
      node.hitCol = blocker.col - dc * 0.35;
      this.hitStopUntil = performance.now() + GAME_CONFIG.hitStopMs;
      this.shakeUntil = performance.now() + GAME_CONFIG.screenShakeMs;
      sound.playImpact();
      haptics.heavy();

      this.streak = 0;
      this.overclock = false;
      this.shields = Math.max(0, this.shields - 1);
      this.emitHud();

      if (this.shields <= 0) {
        this.isEnded = true;
        setTimeout(() => this.callbacks.onOutOfShields(), 260);
      }
    } else {
      // Clear path to Exit Port!
      node.state = 'launching';
      node.vx = dc * GAME_CONFIG.nodeLaunchSpeed;
      node.vy = dr * GAME_CONFIG.nodeLaunchSpeed;
    }
  }

  private onNodeCleared(node: EnergyNode): void {
    const now = performance.now();
    if (now - this.lastClearTime <= GAME_CONFIG.overclockWindowMs) {
      this.streak += 1;
    } else {
      this.streak = 1;
    }
    this.lastClearTime = now;
    this.overclock = this.streak >= GAME_CONFIG.overclockThreshold;

    const popupText = this.overclock ? `⚡ x2 COMBO!` : this.streak >= 2 ? `NICE x${this.streak}!` : `+${10 * this.streak}`;
    this.popups.push({
      x: Math.min(this.boardX + this.boardSize - 30, Math.max(this.boardX + 30, node.x)),
      y: Math.min(this.boardY + this.boardSize - 20, Math.max(this.boardY + 20, node.y)),
      text: popupText,
      color: this.overclock ? '#fcd34d' : '#38bdf8',
      life: 0,
      maxLife: 0.75,
    });

    // Crack adjacent Ice/Locked nodes, and auto-unlock any Ice node with no adjacent nodes left
    for (const other of this.levelData.nodes) {
      if (other.state === 'idle' && other.iceHits > 0) {
        const dist = Math.abs(other.row - node.row) + Math.abs(other.col - node.col);
        const hasAdjacentIdle = this.levelData.nodes.some(
          (n) =>
            n.state === 'idle' &&
            n.id !== other.id &&
            Math.abs(n.row - other.row) + Math.abs(n.col - other.col) === 1
        );
        if (dist === 1 || !hasAdjacentIdle) {
          other.iceHits = !hasAdjacentIdle ? 0 : Math.max(0, other.iceHits - 1);
          sound.playIceCrack();
          this.spawnBurst(other.x, other.y, '#bae6fd', 10);
        }
      }
    }

    // Trigger nearby Rotator tiles (rotate adjacent idle nodes 90° CW)
    for (const rot of this.levelData.rotators) {
      const dist = Math.abs(rot.row - node.row) + Math.abs(rot.col - node.col);
      if (dist <= 1) {
        const target = this.levelData.nodes.find(
          (n) => n.state === 'idle' && n.row === rot.row && n.col === rot.col
        );
        if (target) {
          target.dir = rotateDirCW(target.dir);
        }
      }
    }

    this.emitHud();

    const remaining = this.levelData.nodes.filter((n) => n.state !== 'cleared').length;
    if (remaining === 0 && !this.isEnded) {
      this.isEnded = true;
      sound.playVictory();
      haptics.success();
      const stars = this.shields === GAME_CONFIG.maxShields && this.movesLeft >= 4 ? 3 : this.shields >= 2 ? 2 : 1;
      const cfg = GAME_CONFIG.economy;
      const baseCoins = cfg.baseLevelCoins + this.levelData.level * cfg.coinsPerLevelStep;
      const bossCoins = this.levelData.isBoss ? cfg.bossLevelBonusCoins : 0;
      const mult = this.overclock ? GAME_CONFIG.overclockMultiplier : 1;
      const coinsEarned = (baseCoins + bossCoins) * mult;
      const gemsEarned = cfg.baseLevelGems + (this.levelData.isBoss ? cfg.bossLevelBonusGems : 0);
      setTimeout(() => this.callbacks.onLevelComplete(coinsEarned, gemsEarned, this.overclock, stars), 320);
    } else if (this.movesLeft <= 0 && remaining > 0 && !this.isEnded) {
      this.isEnded = true;
      const clearedPct = Math.round(((this.levelData.nodes.length - remaining) / this.levelData.nodes.length) * 100);
      setTimeout(() => {
        if (clearedPct >= 85) {
          this.callbacks.onNearMiss(clearedPct);
        } else {
          this.callbacks.onOutOfMoves();
        }
      }, 280);
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 70 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        color,
        size: 2.5 + Math.random() * 3,
      });
    }
  }

  private update(now: number): void {
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (now < this.hitStopUntil) return;

    const skin = this.getSkin();

    // Update launching / bouncing nodes
    for (const node of this.levelData.nodes) {
      if (node.state === 'launching') {
        node.x += node.vx * dt;
        node.y += node.vy * dt;
        this.trails.push({
          x: node.x,
          y: node.y,
          alpha: 0.85,
          color: skin.colors[node.color].glow,
        });

        const outOfBounds =
          node.x < this.boardX - 10 ||
          node.x > this.boardX + this.boardSize + 10 ||
          node.y < this.boardY - 10 ||
          node.y > this.boardY + this.boardSize + 10;

        if (outOfBounds) {
          node.state = 'cleared';
          this.spawnBurst(node.x, node.y, skin.colors[node.color].glow, 16);
          sound.playClear(this.streak + 1);

          // Pulse matching Exit Port
          const port = this.findExitPort(node);
          if (port) port.pulse = 1;

          this.onNodeCleared(node);
        }
      } else if (node.state === 'bouncing') {
        node.bounceProgress += (dt * 1000) / GAME_CONFIG.bounceBackMs;
        if (node.bounceProgress >= 1) {
          node.state = 'idle';
          node.bounceProgress = 0;
          node.x = this.boardX + (node.col + 0.5) * this.cellSize;
          node.y = this.boardY + (node.row + 0.5) * this.cellSize;
        } else {
          const t = Math.sin(node.bounceProgress * Math.PI);
          const startX = this.boardX + (node.col + 0.5) * this.cellSize;
          const startY = this.boardY + (node.row + 0.5) * this.cellSize;
          const hitX = this.boardX + ((node.hitCol ?? node.col) + 0.5) * this.cellSize;
          const hitY = this.boardY + ((node.hitRow ?? node.row) + 0.5) * this.cellSize;
          node.x = startX + (hitX - startX) * t;
          node.y = startY + (hitY - startY) * t;
        }
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }

    // Update trails
    for (let i = this.trails.length - 1; i >= 0; i--) {
      this.trails[i].alpha -= dt * 3.5;
      if (this.trails[i].alpha <= 0) this.trails.splice(i, 1);
    }

    // Update floating popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life += dt;
      pop.y -= 38 * dt;
      if (pop.life >= pop.maxLife) this.popups.splice(i, 1);
    }

    // Update port pulses
    for (const port of this.levelData.ports) {
      if (port.pulse > 0) port.pulse = Math.max(0, port.pulse - dt * 3);
    }
  }

  private findExitPort(node: EnergyNode): ExitPort | undefined {
    if (node.dir === 'UP') return this.levelData.ports.find((p) => p.side === 'TOP' && p.index === node.col);
    if (node.dir === 'DOWN') return this.levelData.ports.find((p) => p.side === 'BOTTOM' && p.index === node.col);
    if (node.dir === 'LEFT') return this.levelData.ports.find((p) => p.side === 'LEFT' && p.index === node.row);
    return this.levelData.ports.find((p) => p.side === 'RIGHT' && p.index === node.row);
  }

  private render(now: number): void {
    const ctx = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const skin = this.getSkin();

    ctx.clearRect(0, 0, w, h);

    ctx.save();
    if (now < this.shakeUntil) {
      const dx = (Math.random() - 0.5) * GAME_CONFIG.screenShakeIntensity * 2;
      const dy = (Math.random() - 0.5) * GAME_CONFIG.screenShakeIntensity * 2;
      ctx.translate(dx, dy);
    }

    // Board background
    ctx.fillStyle = skin.boardBg;
    this.roundRect(ctx, this.boardX - 6, this.boardY - 6, this.boardSize + 12, this.boardSize + 12, 16);
    ctx.fill();

    // Overclock glowing border
    if (this.overclock) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 16;
      this.roundRect(ctx, this.boardX - 6, this.boardY - 6, this.boardSize + 12, this.boardSize + 12, 16);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Grid cells
    const g = this.levelData.gridSize;
    for (let r = 0; r < g; r++) {
      for (let c = 0; c < g; c++) {
        const cx = this.boardX + c * this.cellSize;
        const cy = this.boardY + r * this.cellSize;
        ctx.fillStyle = skin.cellBg;
        this.roundRect(ctx, cx + 2, cy + 2, this.cellSize - 4, this.cellSize - 4, 8);
        ctx.fill();
      }
    }

    // Rotator floor tiles
    for (const rot of this.levelData.rotators) {
      const rx = this.boardX + (rot.col + 0.5) * this.cellSize;
      const ry = this.boardY + (rot.row + 0.5) * this.cellSize;
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, this.cellSize * 0.34, 0, Math.PI * 1.5);
      ctx.stroke();
    }

    // Exit Ports along outer border
    for (const port of this.levelData.ports) {
      const colInfo = skin.colors[port.color];
      const pw = this.cellSize * 0.52;
      const ph = 8 + port.pulse * 5;
      let px = 0;
      let py = 0;
      let rw = pw;
      let rh = ph;

      if (port.side === 'TOP') {
        px = this.boardX + (port.index + 0.5) * this.cellSize - pw / 2;
        py = this.boardY - ph - 6;
      } else if (port.side === 'BOTTOM') {
        px = this.boardX + (port.index + 0.5) * this.cellSize - pw / 2;
        py = this.boardY + this.boardSize + 6;
      } else if (port.side === 'LEFT') {
        rw = ph;
        rh = pw;
        px = this.boardX - ph - 6;
        py = this.boardY + (port.index + 0.5) * this.cellSize - pw / 2;
      } else {
        rw = ph;
        rh = pw;
        px = this.boardX + this.boardSize + 6;
        py = this.boardY + (port.index + 0.5) * this.cellSize - pw / 2;
      }

      ctx.fillStyle = colInfo.fill;
      ctx.shadowColor = colInfo.glow;
      ctx.shadowBlur = 6 + port.pulse * 12;
      this.roundRect(ctx, px, py, rw, rh, 4);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Trails
    for (const t of this.trails) {
      ctx.globalAlpha = Math.max(0, t.alpha);
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.arc(t.x, t.y, this.cellSize * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Energy Nodes
    for (const node of this.levelData.nodes) {
      if (node.state === 'cleared') continue;
      this.drawNode(ctx, node, skin);
    }

    // Particles
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 4-second Idle Hint Shimmer on a valid clearable node
    if (!this.isEnded && now - this.lastInputTime >= 4000) {
      const hintNode = this.findHintNode();
      if (hintNode) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.4 + pulse * 0.6})`;
        ctx.lineWidth = 3;
        const s = this.cellSize * (0.86 + pulse * 0.08);
        this.roundRect(ctx, hintNode.x - s / 2, hintNode.y - s / 2, s, s, 12);
        ctx.stroke();
      }
    }

    // Floating score / combo popups
    for (const pop of this.popups) {
      ctx.globalAlpha = Math.max(0, 1 - pop.life / pop.maxLife);
      ctx.fillStyle = pop.color;
      ctx.font = '900 15px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  private drawNode(ctx: CanvasRenderingContext2D, node: EnergyNode, skin: SkinTheme): void {
    const colInfo = skin.colors[node.color as NodeColor];
    const size = this.cellSize * 0.78;
    const half = size / 2;

    ctx.save();
    ctx.translate(node.x, node.y);

    // Node body with glossy neon bevel
    ctx.fillStyle = colInfo.fill;
    ctx.shadowColor = colInfo.glow;
    ctx.shadowBlur = 14;
    this.roundRect(ctx, -half, -half, size, size, 11);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Top glossy highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    this.roundRect(ctx, -half + 2, -half + 2, size - 4, size * 0.38, 8);
    ctx.fill();

    // Crisp directional arrow
    ctx.fillStyle = colInfo.arrow;
    ctx.save();
    if (node.dir === 'RIGHT') ctx.rotate(Math.PI / 2);
    else if (node.dir === 'DOWN') ctx.rotate(Math.PI);
    else if (node.dir === 'LEFT') ctx.rotate(-Math.PI / 2);

    const a = size * 0.24;
    ctx.beginPath();
    ctx.moveTo(0, -a);
    ctx.lineTo(a * 0.85, a * 0.65);
    ctx.lineTo(0, a * 0.25);
    ctx.lineTo(-a * 0.85, a * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Ice / Lock overlay (badge in top-right corner so arrow stays visible)
    if (node.iceHits > 0) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, -half, -half, size, size, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(half - 8, -half + 8, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.font = `bold ${Math.max(10, Math.floor(size * 0.24))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`❄${node.iceHits}`, half - 8, -half + 8);
    }

    ctx.restore();
  }

  private findHintNode(): EnergyNode | undefined {
    for (const node of this.levelData.nodes) {
      if (node.state !== 'idle' || node.iceHits > 0) continue;
      const { dr, dc } = dirDelta(node.dir);
      let cr = node.row + dr;
      let cc = node.col + dc;
      let blocked = false;
      while (cr >= 0 && cr < this.levelData.gridSize && cc >= 0 && cc < this.levelData.gridSize) {
        if (this.levelData.nodes.some((n) => n.state === 'idle' && n.row === cr && n.col === cc)) {
          blocked = true;
          break;
        }
        cr += dr;
        cc += dc;
      }
      if (!blocked) return node;
    }
    return undefined;
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
