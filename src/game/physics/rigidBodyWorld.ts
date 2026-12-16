import { PHYSICS, WORLD_HEIGHT, WORLD_WIDTH, ZONES } from '../../core/constants';
import type { ReturnItemSpec } from '../../data/itemCatalog';

export type BodyState = 'sealed' | 'revealed' | 'shredding' | 'refunding';

export interface DeskBody {
  uid: number;
  boxSpriteId: string;
  spec: ReturnItemSpec;
  state: BodyState;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  mass: number;
  invMass: number;
  radius: number;
  friction: number;
  restitution: number;
  // Tactile animation springs
  zHeight: number;
  zTarget: number;
  zVel: number;
  scaleX: number;
  scaleY: number;
  scaleVx: number;
  scaleVy: number;
  // Lifecycle & gameplay flags
  shredProgress: number;
  refundProgress: number;
  xrayProgress: number;
  xrayScanned: boolean;
  isGrabbed: boolean;
  grabLocalX: number;
  grabLocalY: number;
  age: number;
  quirkTimer: number;
  hitFlash: number;
  magnetized: boolean;
  trexExpanded: boolean;
  customCustomerName?: string;
  customExcuse?: string;
}

export interface PhysicsCallbacks {
  onCollision: (a: DeskBody, b: DeskBody, impactSpeed: number) => void;
  onEnterShredder: (body: DeskBody) => void;
  onEnterRefund: (body: DeskBody) => void;
  onCompleteShred: (body: DeskBody) => void;
  onCompleteRefund: (body: DeskBody) => void;
  onQuirkTick: (body: DeskBody) => void;
}

export class RigidBodyWorld {
  bodies: DeskBody[] = [];
  private nextUid = 1;
  private grabbedBody: DeskBody | null = null;
  private grabTargetX = 0;
  private grabTargetY = 0;
  private pointerHistory: Array<{ x: number; y: number; t: number }> = [];

  clear(): void {
    this.bodies = [];
    this.grabbedBody = null;
    this.pointerHistory = [];
  }

  spawnPackage(
    boxSpriteId: string,
    spec: ReturnItemSpec,
    x: number,
    y: number,
    options: {
      revealed?: boolean;
      customCustomerName?: string;
      customExcuse?: string;
    } = {}
  ): DeskBody {
    const revealed = options.revealed ?? false;
    const mass = revealed ? spec.mass : Math.max(1.2, spec.mass * 0.72);
    const body: DeskBody = {
      uid: this.nextUid++,
      boxSpriteId,
      spec,
      state: revealed ? 'revealed' : 'sealed',
      x,
      y,
      vx: 30,
      vy: 0,
      angle: (Math.random() - 0.5) * 0.14,
      omega: (Math.random() - 0.5) * 0.4,
      mass,
      invMass: 1 / Math.max(0.3, mass),
      radius: revealed ? spec.radius : 39,
      friction: revealed ? spec.friction : 0.46,
      restitution: revealed ? spec.restitution : 0.2,
      zHeight: 0.4,
      zTarget: 0,
      zVel: 0,
      scaleX: 0.78,
      scaleY: 1.24,
      scaleVx: 0,
      scaleVy: 0,
      shredProgress: 0,
      refundProgress: 0,
      xrayProgress: 0,
      xrayScanned: false,
      isGrabbed: false,
      grabLocalX: 0,
      grabLocalY: 0,
      age: 0,
      quirkTimer: 0.6 + Math.random() * 0.8,
      hitFlash: 0,
      magnetized: false,
      trexExpanded: false,
      customCustomerName: options.customCustomerName,
      customExcuse: options.customExcuse,
    };
    this.bodies.push(body);
    return body;
  }

  revealBody(body: DeskBody): void {
    if (body.state !== 'sealed') return;
    body.state = 'revealed';
    body.mass = body.spec.mass;
    body.invMass = 1 / Math.max(0.3, body.mass);
    body.radius = body.spec.radius;
    body.friction = body.spec.friction;
    body.restitution = body.spec.restitution;
    body.zHeight = 0.62;
    body.zVel = 2.4;
    body.scaleX = 1.32;
    body.scaleY = 0.72;
    body.hitFlash = 1.0;

    if (body.spec.quirk === 'trex_inflate' && !body.trexExpanded) {
      body.trexExpanded = true;
      body.radius = Math.round(body.spec.radius * 1.26);
      body.scaleX = 1.48;
      body.scaleY = 1.48;
    }
  }

  findBodyAt(x: number, y: number, extraPadding = 0): DeskBody | null {
    // Search top-most first
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.state === 'shredding' || b.state === 'refunding') continue;
      const dx = x - b.x;
      const dy = y - b.y;
      const r = b.radius + extraPadding;
      if (dx * dx + dy * dy <= r * r) {
        return b;
      }
    }
    return null;
  }

  startGrab(body: DeskBody, pointerX: number, pointerY: number, nowMs: number): void {
    this.releaseGrab(nowMs);
    this.grabbedBody = body;
    body.isGrabbed = true;
    body.zTarget = 1.0;
    body.scaleX = 1.14;
    body.scaleY = 0.88;
    const cos = Math.cos(-body.angle);
    const sin = Math.sin(-body.angle);
    const dx = pointerX - body.x;
    const dy = pointerY - body.y;
    body.grabLocalX = Math.max(-body.radius * 0.65, Math.min(body.radius * 0.65, dx * cos - dy * sin));
    body.grabLocalY = Math.max(-body.radius * 0.65, Math.min(body.radius * 0.65, dx * sin + dy * cos));

    this.grabTargetX = pointerX;
    this.grabTargetY = pointerY;
    this.pointerHistory = [{ x: pointerX, y: pointerY, t: nowMs }];

    // Bring grabbed body to top render layer
    const idx = this.bodies.indexOf(body);
    if (idx !== -1 && idx !== this.bodies.length - 1) {
      this.bodies.splice(idx, 1);
      this.bodies.push(body);
    }
  }

  moveGrab(pointerX: number, pointerY: number, nowMs: number): void {
    this.grabTargetX = pointerX;
    this.grabTargetY = pointerY;
    this.pointerHistory.push({ x: pointerX, y: pointerY, t: nowMs });
    while (this.pointerHistory.length > 7) {
      this.pointerHistory.shift();
    }
  }

  releaseGrab(nowMs: number): DeskBody | null {
    const body = this.grabbedBody;
    if (!body) return null;
    body.isGrabbed = false;
    body.zTarget = 0;

    // Compute smooth flick throw impulse from momentum ring buffer
    const recent = this.pointerHistory.filter((p) => nowMs - p.t <= 95);
    if (recent.length >= 2) {
      const first = recent[0];
      const last = recent[recent.length - 1];
      const dtSec = Math.max(0.016, (last.t - first.t) / 1000);
      const rawVx = (last.x - first.x) / dtSec;
      const rawVy = (last.y - first.y) / dtSec;
      // Heavier objects require slightly more oomph but carry momentum far!
      const massFactor = Math.max(0.58, 1.12 - body.mass * 0.045);
      let vx = rawVx * 0.85 * massFactor;
      let vy = rawVy * 0.85 * massFactor;
      const speed = Math.hypot(vx, vy);
      if (speed > PHYSICS.maxThrowSpeed) {
        const s = PHYSICS.maxThrowSpeed / speed;
        vx *= s;
        vy *= s;
      }
      body.vx = body.vx * 0.35 + vx * 0.65;
      body.vy = body.vy * 0.35 + vy * 0.65;
      body.omega += Math.max(-10, Math.min(10, (rawVx * 0.004 - rawVy * 0.002)));
    }

    this.grabbedBody = null;
    this.pointerHistory = [];
    return body;
  }

  getGrabbedBody(): DeskBody | null {
    return this.grabbedBody;
  }

  step(
    dt: number,
    conveyorSpeed: number,
    shredderSpeedMult: number,
    callbacks: PhysicsCallbacks
  ): void {
    const conv = ZONES.conveyor;
    const refund = ZONES.refundChute;
    const shred = ZONES.shredChute;

    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      b.age += dt;
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 4.5);

      // Update spring-damper Z-height
      const zForce = (b.zTarget - b.zHeight) * 240 - b.zVel * 22;
      b.zVel += zForce * dt;
      b.zHeight = Math.max(0, Math.min(1.25, b.zHeight + b.zVel * dt));

      // Update spring-damper squash & stretch
      const sxForce = (1 - b.scaleX) * 280 - b.scaleVx * 18;
      const syForce = (1 - b.scaleY) * 280 - b.scaleVy * 18;
      b.scaleVx += sxForce * dt;
      b.scaleVy += syForce * dt;
      b.scaleX = Math.max(0.55, Math.min(1.65, b.scaleX + b.scaleVx * dt));
      b.scaleY = Math.max(0.55, Math.min(1.65, b.scaleY + b.scaleVy * dt));

      // Active shredding state
      if (b.state === 'shredding') {
        const massDrag = Math.max(0.28, 1.15 - b.mass * 0.075);
        b.shredProgress += dt * 2.15 * massDrag * shredderSpeedMult;
        b.x += (526 - b.x) * Math.min(1, dt * 8);
        b.y += Math.sin(b.age * 55) * 2.4;
        b.angle += dt * (11 * massDrag);
        b.scaleX = Math.max(0.15, 1 - b.shredProgress * 0.75) + Math.sin(b.age * 65) * 0.08;
        b.scaleY = Math.max(0.2, 1 - b.shredProgress * 0.45);
        if (b.shredProgress >= 1) {
          this.bodies.splice(i, 1);
          callbacks.onCompleteShred(b);
        }
        continue;
      }

      // Active refunding chute slide
      if (b.state === 'refunding') {
        b.refundProgress += dt * 3.1;
        b.x += (38 - b.x) * Math.min(1, dt * 10);
        b.y += dt * 95;
        b.angle *= 0.9;
        b.scaleX = Math.max(0.2, 1 - b.refundProgress * 0.65);
        b.scaleY = Math.max(0.2, 1 - b.refundProgress * 0.65);
        if (b.refundProgress >= 1) {
          this.bodies.splice(i, 1);
          callbacks.onCompleteRefund(b);
        }
        continue;
      }

      // Grabbed spring joint with grab-offset pendulum torque
      if (b.isGrabbed) {
        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);
        const worldGrabX = b.x + b.grabLocalX * cos - b.grabLocalY * sin;
        const worldGrabY = b.y + b.grabLocalX * sin + b.grabLocalY * cos;
        const dx = this.grabTargetX - worldGrabX;
        const dy = this.grabTargetY - worldGrabY;

        const stiffness = PHYSICS.grabSpringK * Math.max(0.55, 1.1 - b.mass * 0.04);
        b.vx += (dx * stiffness - b.vx * PHYSICS.grabDamping) * dt;
        b.vy += (dy * stiffness - b.vy * PHYSICS.grabDamping) * dt;

        // Torque from offset grab point
        const rx = worldGrabX - b.x;
        const ry = worldGrabY - b.y;
        const torque = (rx * dy - ry * dx) * 0.09;
        b.omega += (torque - b.omega * 10) * dt;
      } else {
        // Conveyor belt propulsion when resting on belt
        const onConveyor =
          b.x >= conv.x - 10 &&
          b.x <= conv.x + conv.w + 10 &&
          b.y >= conv.y - 12 &&
          b.y <= conv.y + conv.h + 12 &&
          b.zHeight < 0.25;

        if (onConveyor) {
          // If the parcel is riding the belt normally (not thrown/punted fast) and reaches the right drop zone,
          // gently divert it down onto the green Cutting Mat so it never falls unopened into the Shredder!
          if (b.x > 345 && b.vx < 240 && b.vx > -140) {
            b.vx += (280 - b.x) * 2.2 * dt;
            b.vy += 320 * dt;
          } else if (Math.abs(b.vx) < 220) {
            const targetVx = conveyorSpeed;
            const grip = Math.max(2.2, b.friction * 10);
            b.vx += (targetVx - b.vx) * Math.min(1, grip * dt);
            const beltCenterY = conv.y + conv.h * 0.5;
            if (Math.abs(b.vy) < 45 && b.y < conv.y + conv.h - 14) {
              b.vy += (beltCenterY - b.y) * 1.1 * dt;
            }
          }
        } else {
          // Desk friction damping scaled by surface material (frozen fish slides like ice!)
          const damp = Math.exp(-(0.6 + b.friction * PHYSICS.linearDamping * 2.1) * dt);
          b.vx *= damp;
          b.vy *= damp;
        }

        // Angular damping
        b.omega *= Math.exp(-PHYSICS.angularDamping * dt);

        // Chute suction pull near left & right drop lips (only when moving toward or placed near the chute!)
        const inChuteY = b.y > refund.y + 12 && b.y < refund.y + refund.h - 12;
        if (inChuteY && b.x > PHYSICS.shredderSuctionX && b.vx > 20 && b.zHeight < 0.35) {
          const pull = ((b.x - PHYSICS.shredderSuctionX) / 48) * PHYSICS.shredderSuctionForce;
          b.vx += pull * dt;
        }
        if (inChuteY && b.x < PHYSICS.refundSuctionX && b.vx < -20 && b.zHeight < 0.35) {
          const pull = ((PHYSICS.refundSuctionX - b.x) / 48) * PHYSICS.refundSuctionForce;
          b.vx -= pull * dt;
        }

        // Alive item quirks!
        if (b.state === 'revealed') {
          b.quirkTimer -= dt;
          if (b.quirkTimer <= 0) {
            this.applyItemQuirk(b, callbacks);
          }
        }
      }

      // Integrate position & rotation
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.omega * dt;

      // Keep inside desk vertical & top/bottom steel frame bounds
      const minY = 178 + b.radius * 0.7;
      const maxY = 824 - b.radius * 0.7;
      if (b.y < minY) {
        b.y = minY;
        b.vy = Math.abs(b.vy) * b.restitution;
      } else if (b.y > maxY) {
        b.y = maxY;
        b.vy = -Math.abs(b.vy) * b.restitution;
      }

      // Clamp left/right walls outside chute mouth
      if (b.x < 16) {
        b.x = 16;
        b.vx = Math.abs(b.vx) * 0.3;
      } else if (b.x > WORLD_WIDTH - 16) {
        b.x = WORLD_WIDTH - 16;
        b.vx = -Math.abs(b.vx) * 0.3;
      }

      // Trigger chute capture (only when released or pushed deep into mouth)
      const inChuteY = b.y > refund.y + 8 && b.y < refund.y + refund.h - 8;
      if (inChuteY && !b.isGrabbed) {
        if (b.x >= shred.x + 14) {
          b.state = 'shredding';
          b.vx = 0;
          b.vy = 0;
          callbacks.onEnterShredder(b);
          continue;
        }
        if (b.x <= refund.x + refund.w - 14) {
          b.state = 'refunding';
          b.vx = 0;
          b.vy = 0;
          callbacks.onEnterRefund(b);
          continue;
        }
      }

      // Guard against runaway off-bounds
      if (b.y > WORLD_HEIGHT + 80 || b.y < -80) {
        this.bodies.splice(i, 1);
      }
    }

    // Rigid-body pairwise circle collision resolution
    for (let i = 0; i < this.bodies.length; i++) {
      const a = this.bodies[i];
      if (a.state === 'shredding' || a.state === 'refunding') continue;
      for (let j = i + 1; j < this.bodies.length; j++) {
        const b = this.bodies[j];
        if (b.state === 'shredding' || b.state === 'refunding') continue;
        // Lifted items fly cleanly over resting items!
        if (Math.abs(a.zHeight - b.zHeight) > 0.45) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const minDist = (a.radius + b.radius) * 0.88;
        if (distSq >= minDist * minDist || distSq < 0.0001) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        const totalInvMass = a.invMass + b.invMass;
        if (totalInvMass <= 0) continue;

        // Positional correction
        const corr = (overlap / totalInvMass) * 0.78;
        a.x -= nx * corr * a.invMass;
        a.y -= ny * corr * a.invMass;
        b.x += nx * corr * b.invMass;
        b.y += ny * corr * b.invMass;

        // Relative velocity along normal
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal > 0) continue;

        const e = Math.max(a.restitution, b.restitution);
        const jImp = (-(1 + e) * velAlongNormal) / totalInvMass;
        const ix = jImp * nx;
        const iy = jImp * ny;

        a.vx -= ix * a.invMass;
        a.vy -= iy * a.invMass;
        b.vx += ix * b.invMass;
        b.vy += iy * b.invMass;

        // Tangential spin impulse
        const tx = -ny;
        const ty = nx;
        const tangentVel = rvx * tx + rvy * ty;
        a.omega -= tangentVel * 0.008 * a.invMass;
        b.omega += tangentVel * 0.008 * b.invMass;

        const impactSpeed = Math.abs(velAlongNormal);
        if (impactSpeed > 75) {
          a.scaleX = 0.92;
          a.scaleY = 1.09;
          b.scaleX = 0.92;
          b.scaleY = 1.09;
          callbacks.onCollision(a, b, impactSpeed);
        }
      }
    }
  }

  private applyItemQuirk(b: DeskBody, callbacks: PhysicsCallbacks): void {
    switch (b.spec.quirk) {
      case 'raccoon_scamper': {
        const a = Math.random() * Math.PI * 2;
        b.vx += Math.cos(a) * 290;
        b.vy += Math.sin(a) * 290;
        b.omega += (Math.random() - 0.5) * 9;
        b.zVel = 2.0;
        b.scaleX = 1.24;
        b.scaleY = 0.8;
        b.quirkTimer = 0.75 + Math.random() * 0.65;
        callbacks.onQuirkTick(b);
        break;
      }
      case 'hopping_teeth': {
        const a = Math.random() * Math.PI * 2;
        b.vx += Math.cos(a) * 140;
        b.vy += Math.sin(a) * 140;
        b.zVel = 2.6;
        b.scaleX = 0.86;
        b.scaleY = 1.2;
        b.quirkTimer = 0.65;
        callbacks.onQuirkTick(b);
        break;
      }
      case 'frog_hop': {
        const a = Math.random() * Math.PI * 2;
        b.vx += Math.cos(a) * 175;
        b.vy += Math.sin(a) * 175;
        b.zVel = 3.1;
        b.scaleX = 0.82;
        b.scaleY = 1.26;
        b.quirkTimer = 1.7 + Math.random() * 1.1;
        callbacks.onQuirkTick(b);
        break;
      }
      case 'alarm_tick': {
        b.vx += (Math.random() - 0.5) * 90;
        b.vy += (Math.random() - 0.5) * 90;
        b.omega += (Math.random() - 0.5) * 12;
        b.scaleX = 1.15;
        b.scaleY = 0.88;
        b.quirkTimer = 1.1;
        callbacks.onQuirkTick(b);
        break;
      }
      case 'bowling_roll': {
        b.omega += b.vx * 0.015;
        b.quirkTimer = 0.4;
        break;
      }
      case 'genie_smoke':
      case 'doll_blink':
      case 'brick_phone_ring':
      case 'owl_hoot': {
        b.quirkTimer = 1.8 + Math.random() * 1.4;
        callbacks.onQuirkTick(b);
        break;
      }
      default:
        b.quirkTimer = 99;
        break;
    }
  }
}
