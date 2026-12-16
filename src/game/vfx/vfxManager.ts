import type { SpriteAtlas, VfxSpriteId } from '../../assets/spriteAtlasLoader';
import { PALETTE } from '../../core/palette';

const MAX_PARTICLES = 180;

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  omega: number;
  life: number;
  maxLife: number;
  color: string;
  stroke: boolean;
  shape: 'rect' | 'circle' | 'spark' | 'tape' | 'coin';
  gravity: number;
}

export interface SpriteBurst {
  id: VfxSpriteId;
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

export interface FloatingCallout {
  text: string;
  subtext?: string;
  x: number;
  y: number;
  vy: number;
  color: string;
  life: number;
  delay: number;
  maxLife: number;
  scale: number;
  fontSize: number;
  starburst: boolean;
  chromatic: boolean;
}

export interface LightningArc {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface InkSmudge {
  x: number;
  y: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

export class VfxManager {
  particles: Particle[] = [];
  bursts: SpriteBurst[] = [];
  callouts: FloatingCallout[] = [];
  lightningArcs: LightningArc[] = [];
  inkSmudges: InkSmudge[] = [];
  dustMotes: DustMote[] = [];

  constructor(worldW: number, worldH: number) {
    for (let i = 0; i < 24; i++) {
      this.dustMotes.push({
        x: Math.random() * worldW,
        y: Math.random() * worldH,
        vx: (Math.random() - 0.5) * 8,
        vy: 4 + Math.random() * 7,
        size: 1.2 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private pushParticle(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  spawnLightningArc(x0: number, y0: number, x1: number, y1: number, color = '#38BDF8'): void {
    this.lightningArcs.push({ x0, y0, x1, y1, life: 0, maxLife: 0.24, color });
  }

  spawnInkSmudge(x: number, y: number, color: string): void {
    if (this.inkSmudges.length >= 16) {
      this.inkSmudges.shift();
    }
    this.inkSmudges.push({
      x,
      y,
      radius: 9 + Math.random() * 8,
      color,
      life: 0,
      maxLife: 8.0,
    });
  }

  spawnCoinFountain(x: number, y: number, count = 16): void {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.9;
      const spd = 140 + Math.random() * 260;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        size: 8 + Math.random() * 4,
        angle: Math.random() * Math.PI * 2,
        omega: (Math.random() - 0.5) * 18,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.35,
        color: i % 3 === 0 ? '#FFF3B0' : PALETTE.hazardYellow,
        stroke: true,
        shape: 'coin',
        gravity: 420,
      });
    }
  }

  spawnBoxSliceBurst(x: number, y: number, sliceAngle: number): void {
    this.bursts.push({
      id: 'cardboard_burst',
      x,
      y,
      angle: (Math.random() - 0.5) * 0.5,
      life: 0,
      maxLife: 0.36,
      startScale: 0.5,
      endScale: 1.22,
    });
    this.bursts.push({
      id: 'slice_swoosh',
      x,
      y,
      angle: sliceAngle,
      life: 0,
      maxLife: 0.22,
      startScale: 0.72,
      endScale: 1.15,
    });

    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 210;
      const isTape = i % 3 === 0;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        size: isTape ? 12 + Math.random() * 8 : 6 + Math.random() * 6,
        angle: Math.random() * Math.PI * 2,
        omega: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 0.48 + Math.random() * 0.24,
        color: isTape ? '#E8DCC2' : PALETTE.cardboard,
        stroke: true,
        shape: isTape ? 'tape' : 'rect',
        gravity: 220,
      });
    }
  }

  spawnShredBurst(x: number, y: number, heavy: boolean, goldCoins = false, neonGreen = false): void {
    this.bursts.push({
      id: 'spark_explosion',
      x: x - 12,
      y,
      angle: (Math.random() - 0.5) * 0.8,
      life: 0,
      maxLife: heavy ? 0.44 : 0.32,
      startScale: heavy ? 0.7 : 0.48,
      endScale: heavy ? 1.45 : 1.05,
    });
    this.bursts.push({
      id: 'splatter_red',
      x: x - 18,
      y,
      angle: Math.random() * Math.PI * 2,
      life: 0,
      maxLife: 0.45,
      startScale: 0.55,
      endScale: 1.1,
    });

    const count = heavy ? 20 : 12;
    for (let i = 0; i < count; i++) {
      const a = Math.PI + (Math.random() - 0.5) * 1.9;
      const spd = 120 + Math.random() * (heavy ? 360 : 230);
      this.pushParticle({
        x: x - 8,
        y: y + (Math.random() - 0.5) * 28,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: goldCoins ? 9 : 4 + Math.random() * 5,
        angle: a,
        omega: (Math.random() - 0.5) * 16,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.3,
        color: neonGreen
          ? '#4ADE80'
          : goldCoins
            ? PALETTE.hazardYellow
            : i % 3 === 0
              ? PALETTE.shredRed
              : PALETTE.hazardYellow,
        stroke: goldCoins,
        shape: goldCoins ? 'coin' : 'spark',
        gravity: goldCoins ? 280 : 120,
      });
    }
  }

  spawnRefundBurst(x: number, y: number): void {
    this.bursts.push({
      id: 'splatter_green',
      x: x + 16,
      y,
      angle: Math.random() * Math.PI * 2,
      life: 0,
      maxLife: 0.42,
      startScale: 0.5,
      endScale: 1.1,
    });
    for (let i = 0; i < 10; i++) {
      const a = (Math.random() - 0.5) * 1.7;
      const spd = 90 + Math.random() * 190;
      this.pushParticle({
        x: x + 8,
        y: y + (Math.random() - 0.5) * 24,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 5 + Math.random() * 5,
        angle: Math.random() * Math.PI * 2,
        omega: (Math.random() - 0.5) * 10,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.25,
        color: i % 2 === 0 ? PALETTE.refundGreen : PALETTE.refundGlow,
        stroke: true,
        shape: 'circle',
        gravity: 90,
      });
    }
  }

  spawnDustPuff(x: number, y: number, colors: readonly string[], count = 8): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 95;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        size: 6 + Math.random() * 8,
        angle: Math.random() * Math.PI * 2,
        omega: (Math.random() - 0.5) * 4,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        color: colors[i % colors.length],
        stroke: false,
        shape: 'circle',
        gravity: -25,
      });
    }
  }

  spawnCallout(
    text: string,
    x: number,
    y: number,
    color: string,
    options: {
      subtext?: string;
      starburst?: boolean;
      scale?: number;
      fontSize?: number;
      delay?: number;
      chromatic?: boolean;
      maxLife?: number;
    } = {}
  ): void {
    if (this.callouts.length >= 24) {
      this.callouts.shift();
    }
    this.callouts.push({
      text,
      subtext: options.subtext,
      x: Math.max(82, Math.min(478, x)),
      y: Math.max(96, Math.min(890, y)),
      vy: -56,
      color,
      life: 0,
      delay: options.delay ?? 0,
      maxLife: options.maxLife ?? 1.05,
      scale: options.scale ?? 1,
      fontSize: options.fontSize ?? 28,
      starburst: options.starburst ?? false,
      chromatic: options.chromatic ?? false,
    });
  }

  update(dt: number, worldW: number, worldH: number, shredHeat: number, moltenGold = false): void {
    for (const m of this.dustMotes) {
      m.phase += dt * 1.4;
      m.x += (m.vx + Math.sin(m.phase) * 5) * dt;
      m.y += m.vy * dt;
      if (m.y > worldH) m.y = -4;
      if (m.x < 0) m.x = worldW;
      if (m.x > worldW) m.x = 0;
    }

    if (shredHeat > 0.25 && Math.random() < shredHeat * 0.38) {
      this.pushParticle({
        x: 506 + Math.random() * 38,
        y: 250 + Math.random() * 480,
        vx: -18 - Math.random() * 36,
        vy: -30 - Math.random() * 55,
        size: 2.5 + Math.random() * 3.5,
        angle: 0,
        omega: 0,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        color: moltenGold ? '#FDE047' : Math.random() < 0.5 ? PALETTE.hazardYellow : '#FF6B35',
        stroke: false,
        shape: 'circle',
        gravity: -40,
      });
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.angle += p.omega * dt;
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.bursts.splice(i, 1);
      }
    }

    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const arc = this.lightningArcs[i];
      arc.life += dt;
      if (arc.life >= arc.maxLife) {
        this.lightningArcs.splice(i, 1);
      }
    }

    for (let i = this.inkSmudges.length - 1; i >= 0; i--) {
      const s = this.inkSmudges[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.inkSmudges.splice(i, 1);
      }
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      if (c.delay > 0) {
        c.delay = Math.max(0, c.delay - dt);
        continue;
      }
      c.life += dt;
      if (c.life >= c.maxLife) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= 0.94;
    }
  }

  renderInkSmudges(ctx: CanvasRenderingContext2D): void {
    if (this.inkSmudges.length === 0) return;
    ctx.save();
    for (const s of this.inkSmudges) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife) * 0.32;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s.x + s.radius * 0.6, s.y - s.radius * 0.35, s.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  renderDust(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const m of this.dustMotes) {
      const alpha = 0.08 + 0.08 * Math.sin(m.phase);
      ctx.fillStyle = `rgba(255, 248, 224, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  render(ctx: CanvasRenderingContext2D, atlas: SpriteAtlas): void {
    // 1. Sprite bursts
    for (const b of this.bursts) {
      const t = b.life / b.maxLife;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const scale = b.startScale + (b.endScale - b.startScale) * easeOut;
      const alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
      const sprite = atlas.vfx[b.id];
      const drawSize = 112 * scale;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      ctx.drawImage(sprite.canvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
      ctx.restore();
    }

    // 2. Electric cyan Chain-Lightning arcs
    for (const arc of this.lightningArcs) {
      const alpha = Math.max(0, 1 - arc.life / arc.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const mx1 = arc.x0 + (arc.x1 - arc.x0) * 0.33 + (Math.random() - 0.5) * 20;
      const my1 = arc.y0 + (arc.y1 - arc.y0) * 0.33 + (Math.random() - 0.5) * 20;
      const mx2 = arc.x0 + (arc.x1 - arc.x0) * 0.66 + (Math.random() - 0.5) * 20;
      const my2 = arc.y0 + (arc.y1 - arc.y0) * 0.66 + (Math.random() - 0.5) * 20;

      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(arc.x0, arc.y0);
      ctx.lineTo(mx1, my1);
      ctx.lineTo(mx2, my2);
      ctx.lineTo(arc.x1, arc.y1);
      ctx.stroke();

      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // 3. Pooled particles
    for (const p of this.particles) {
      const t = p.life / p.maxLife;
      const alpha = Math.max(0, 1 - t * t);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;

      if (p.shape === 'spark') {
        ctx.beginPath();
        ctx.moveTo(-p.size * 1.4, 0);
        ctx.lineTo(0, -p.size * 0.45);
        ctx.lineTo(p.size * 1.6, 0);
        ctx.lineTo(0, p.size * 0.45);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'tape') {
        ctx.fillRect(-p.size * 0.7, -p.size * 0.25, p.size * 1.4, p.size * 0.5);
        if (p.stroke) ctx.strokeRect(-p.size * 0.7, -p.size * 0.25, p.size * 1.4, p.size * 0.5);
      } else if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
        if (p.stroke) ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
        if (p.stroke) ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Spring-popped comic typography callouts (supports staggered cascades & Mega Jackpot tiers)
    for (const c of this.callouts) {
      if (c.delay > 0) continue;
      const t = c.life / c.maxLife;
      const pop =
        t < 0.16
          ? 0.35 + (t / 0.16) * 0.9
          : t < 0.28
            ? 1.25 - ((t - 0.16) / 0.12) * 0.25
            : 1.0;
      const alpha = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;
      const s = pop * c.scale;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(c.x, c.y);
      ctx.scale(s, s);

      if (c.starburst) {
        const star = atlas.vfx.comic_starburst;
        ctx.drawImage(star.canvas, -64, -46, 128, 92);
      }

      ctx.font = `700 ${c.fontSize}px "Anton", Impact, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(5, c.fontSize * 0.2);
      ctx.strokeStyle = PALETTE.ink;
      ctx.strokeText(c.text, 0, 0);

      if (c.chromatic) {
        const grad = ctx.createLinearGradient(-45, -18, 45, 18);
        grad.addColorStop(0, '#F5B700');
        grad.addColorStop(0.5, '#FFF8D6');
        grad.addColorStop(1, '#4ADE80');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = c.color;
      }
      ctx.fillText(c.text, 0, 0);

      if (c.subtext) {
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.lineWidth = 4;
        ctx.strokeStyle = PALETTE.ink;
        ctx.strokeText(c.subtext, 0, Math.round(c.fontSize * 0.76));
        ctx.fillStyle = PALETTE.paper;
        ctx.fillText(c.subtext, 0, Math.round(c.fontSize * 0.76));
      }
      ctx.restore();
    }
  }
}
