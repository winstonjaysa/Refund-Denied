import type { SpriteAtlas } from '../../assets/spriteAtlasLoader';
import { SoundDirector } from '../../audio/soundDirector';
import {
  DAILY_RUSH_SECONDS,
  FIXED_DT,
  LIGHT_SOURCE,
  MAX_STRIKES,
  MAX_SUBSTEPS,
  PHYSICS,
  SCORING,
  SHIFT_DURATION_SECONDS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONES,
} from '../../core/constants';
import { PALETTE } from '../../core/palette';
import {
  type CustomReturnPayload,
  type SaveData,
  type UpgradeId,
  persistSaveData,
} from '../../core/saveManager';
import { SeededRng, getDailySeedInfo } from '../../core/seededRng';
import {
  ITEM_BY_ID,
  LEGIT_ITEMS,
  SCAM_ITEMS,
  SEALED_BOX_IDS,
  type ReturnItemSpec,
} from '../../data/itemCatalog';
import { UPGRADES_CATALOG, getUpgradeCost } from '../../data/upgradesCatalog';
import { VIP_DILEMMAS, type VipDilemma } from '../../data/vipDilemmas';
import { type DeskBody, RigidBodyWorld } from '../physics/rigidBodyWorld';
import { VfxManager } from '../vfx/vfxManager';

export type GameMode = 'career' | 'daily';

export type GamePhase =
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'VIP_DILEMMA'
  | 'SHIFT_RECEIPT';

export type TutorialStep =
  | 'none'
  | 'slice_legit'
  | 'refund_legit'
  | 'slice_scam'
  | 'shred_scam';

export interface ActiveInspectionInfo {
  itemId: string;
  name: string;
  customerName: string;
  excuse: string;
  category: ReturnItemSpec['category'];
  verdict: ReturnItemSpec['verdict'];
  value: number;
  mass: number;
  revealed: boolean;
  xrayScanned: boolean;
}

export interface ShiftReceiptSummary {
  mode: GameMode;
  dailyLabel?: string;
  shiftNumber: number;
  passed: boolean;
  reason: 'shift_complete' | 'fired_strikes' | 'quota_missed';
  shiftEarnings: number;
  quota: number;
  totalCash: number;
  itemsProcessed: number;
  scamsShredded: number;
  legitRefunded: number;
  mistakes: number;
  maxCombo: number;
  vipVerdicts: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'F';
  highlights: Array<{ name: string; action: string; delta: number }>;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  dailyLabel: string;
  shiftNumber: number;
  cash: number;
  shiftEarnings: number;
  quota: number;
  combo: number;
  maxCombo: number;
  timeRemaining: number;
  strikes: number;
  maxStrikes: number;
  shredHeat: number;
  activeItem: ActiveInspectionInfo | null;
  pendingVip: VipDilemma | null;
  receipt: ShiftReceiptSummary | null;
  save: SaveData;
  muted: boolean;
  bgmMuted: boolean;
  lastStampAction: { kind: 'refund' | 'shred'; seq: number } | null;
  tutorialStep: TutorialStep;
}

interface SwipePoint {
  x: number;
  y: number;
  life: number;
}

export class ReturnDeniedEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private atlas: SpriteAtlas;
  private sound: SoundDirector;
  private world = new RigidBodyWorld();
  private vfx = new VfxManager(WORLD_WIDTH, WORLD_HEIGHT);
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private physicsAccum = 0;
  private hudSyncTimer = 0;
  private hitstopTimer = 0;

  // Game state
  private phase: GamePhase = 'TITLE_MENU';
  private mode: GameMode = 'career';
  private dailyLabel = getDailySeedInfo().label;
  private rng = new SeededRng(Date.now());
  private save: SaveData;
  private pendingCustomReturn: CustomReturnPayload | null = null;

  // Shift counters
  private shiftEarnings = 0;
  private quota = 450;
  private combo = 0;
  private maxCombo = 0;
  private timeRemaining = SHIFT_DURATION_SECONDS;
  private strikes = 0;
  private itemsProcessed = 0;
  private scamsShredded = 0;
  private legitRefunded = 0;
  private mistakes = 0;
  private vipVerdicts = 0;
  private nextVipTime = 52;
  private pendingVip: VipDilemma | null = null;
  private receipt: ShiftReceiptSummary | null = null;
  private highlights: Array<{ name: string; action: string; delta: number }> = [];
  private tutorialStep: TutorialStep = 'none';

  // World ambiance & lighting state
  private beltOffset = 0;
  private teethPhase = 0;
  private elapsed = 0;
  private spawnTimer = 0.6;
  private attractTimer = 0.9;
  private refundFlash = 0;
  private shredFlash = 0;
  private lightDipTimer = 0;
  private bogdownTimer = 0;
  private shredHeat = 0;
  private shakeAmp = 0;
  private xrayBeacon: { state: 'idle' | 'clear' | 'scam'; timer: number } = {
    state: 'idle',
    timer: 0,
  };

  // Contraption animation states
  private springCooldown = 0;
  private springAnim = 0;
  private slicerCooldown = 0;
  private slicerTarget: { x: number; y: number; timer: number } | null = null;
  private magnetCooldown = 0;
  private magnetX = WORLD_WIDTH * 0.5;
  private magnetBeamTarget: DeskBody | null = null;

  // Pointer & gesture state
  private activePointerId: number | null = null;
  private pointerDownPos: { x: number; y: number; t: number } | null = null;
  private isSwiping = false;
  private swipeTrail: SwipePoint[] = [];
  private inspectedBodyUid: number | null = null;
  private lastStampSeq = 0;
  private lastStampAction: { kind: 'refund' | 'shred'; seq: number } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    atlas: SpriteAtlas,
    sound: SoundDirector,
    initialSave: SaveData,
    customReturn: CustomReturnPayload | null,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.atlas = atlas;
    this.sound = sound;
    this.save = initialSave;
    this.pendingCustomReturn = customReturn;
    this.onHudUpdate = onHudUpdate;
    this.sound.setMuted(initialSave.muted);
    this.sound.setBgmMuted(initialSave.bgmMuted);
    this.sound.setBgmMode('idle', 0);

    this.bindInputEvents();
    this.seedAttractDesk();
    this.emitHud();
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;
      this.update(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindInputEvents();
  }

  // =========================================================================
  // PUBLIC CONTROLS FOR DIEGETIC UI
  // =========================================================================
  startShift(mode: GameMode): void {
    this.sound.unlock();
    this.sound.playServiceBell();

    this.mode = mode;
    this.phase = 'PLAYING';
    this.world.clear();
    this.vfx.particles = [];
    this.vfx.bursts = [];
    this.vfx.callouts = [];
    this.swipeTrail = [];

    if (mode === 'daily') {
      const daily = getDailySeedInfo();
      this.dailyLabel = daily.label;
      this.rng = new SeededRng(daily.seed);
      this.timeRemaining = DAILY_RUSH_SECONDS;
      this.quota = 1200;
      this.nextVipTime = 125;
    } else {
      this.rng = new SeededRng((Date.now() ^ (this.save.shiftNumber * 7919)) >>> 0);
      this.timeRemaining = SHIFT_DURATION_SECONDS;
      this.quota = 420 + (this.save.shiftNumber - 1) * 240;
      this.nextVipTime = 50;
    }

    this.shiftEarnings = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.strikes = 0;
    this.itemsProcessed = 0;
    this.scamsShredded = 0;
    this.legitRefunded = 0;
    this.mistakes = 0;
    this.vipVerdicts = 0;
    this.pendingVip = null;
    this.receipt = null;
    this.highlights = [];
    this.spawnTimer = 0.25;
    this.shredHeat = 0;
    this.bogdownTimer = 0;
    this.inspectedBodyUid = null;

    // Launch guided 2-box interactive onboarding automatically for brand-new players on Career Shift 1!
    if (mode === 'career' && this.save.shiftNumber === 1 && this.save.totalProcessed < 2) {
      this.beginInteractiveTutorial();
    } else {
      this.tutorialStep = 'none';
      this.spawnNextParcel(true);
    }
    this.emitHud();
  }

  startTutorial(): void {
    this.sound.unlock();
    this.sound.playServiceBell();
    this.mode = 'career';
    this.phase = 'PLAYING';
    this.world.clear();
    this.vfx.particles = [];
    this.vfx.bursts = [];
    this.vfx.callouts = [];
    this.swipeTrail = [];
    this.timeRemaining = SHIFT_DURATION_SECONDS;
    this.quota = 420 + (this.save.shiftNumber - 1) * 240;
    this.shiftEarnings = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.strikes = 0;
    this.itemsProcessed = 0;
    this.scamsShredded = 0;
    this.legitRefunded = 0;
    this.mistakes = 0;
    this.vipVerdicts = 0;
    this.nextVipTime = 50;
    this.pendingVip = null;
    this.receipt = null;
    this.highlights = [];
    this.beginInteractiveTutorial();
    this.emitHud();
  }

  private beginInteractiveTutorial(): void {
    this.world.clear();
    this.tutorialStep = 'slice_legit';
    const toaster = ITEM_BY_ID.toaster ?? LEGIT_ITEMS[0];
    const body = this.world.spawnPackage('box_small', toaster, WORLD_WIDTH * 0.5, 645, {
      revealed: false,
    });
    body.vx = 0;
    body.vy = 0;
    this.inspectedBodyUid = body.uid;
  }

  private spawnTutorialScamBox(): void {
    this.tutorialStep = 'slice_scam';
    const brick = ITEM_BY_ID.clay_brick ?? SCAM_ITEMS[0];
    const body = this.world.spawnPackage('box_duct_tape', brick, WORLD_WIDTH * 0.5, 645, {
      revealed: false,
    });
    body.vx = 0;
    body.vy = 0;
    this.inspectedBodyUid = body.uid;
  }

  skipTutorial(): void {
    if (this.tutorialStep === 'none') return;
    this.tutorialStep = 'none';
    this.spawnTimer = 0.4;
    if (this.world.bodies.length === 0) {
      this.spawnNextParcel(true);
    }
    this.vfx.spawnCallout('SHIFT LIVE!', WORLD_WIDTH * 0.5, 360, PALETTE.hazardYellow, {
      starburst: true,
    });
    this.emitHud();
  }

  returnToTitle(): void {
    this.phase = 'TITLE_MENU';
    this.pendingVip = null;
    this.receipt = null;
    this.seedAttractDesk();
    this.emitHud();
  }

  togglePause(): void {
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      this.emitHud();
    } else if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.emitHud();
    }
  }

  toggleMute(): void {
    this.save = { ...this.save, muted: !this.save.muted };
    this.sound.setMuted(this.save.muted);
    persistSaveData(this.save);
    this.emitHud();
  }

  toggleBgmMute(): void {
    this.sound.unlock();
    this.save = { ...this.save, bgmMuted: !this.save.bgmMuted };
    this.sound.setBgmMuted(this.save.bgmMuted);
    persistSaveData(this.save);
    this.emitHud();
  }

  ringServiceBell(): void {
    this.sound.unlock();
    this.sound.playServiceBell();
    this.shakeAmp = Math.max(this.shakeAmp, 4);
    if (this.phase === 'PLAYING' && this.world.bodies.length < 7) {
      this.spawnNextParcel(false);
      this.vfx.spawnCallout('RUSH ORDER!', WORLD_WIDTH * 0.5, 290, PALETTE.hazardYellow, {
        scale: 0.9,
      });
    }
  }

  buyUpgrade(id: UpgradeId): boolean {
    const spec = UPGRADES_CATALOG.find((u) => u.id === id);
    if (!spec) return false;
    const current = this.save.upgrades[id] ?? 0;
    if (current >= spec.maxLevel) return false;
    const cost = getUpgradeCost(spec, current);
    if (this.save.cash < cost) {
      this.sound.playWrongBuzzer();
      return false;
    }

    this.sound.unlock();
    this.sound.playUpgradeBuy();
    this.save = {
      ...this.save,
      cash: this.save.cash - cost,
      upgrades: {
        ...this.save.upgrades,
        [id]: current + 1,
      },
    };
    persistSaveData(this.save);
    this.vfx.spawnCallout(`${spec.name.toUpperCase()} LV.${current + 1}`, WORLD_WIDTH * 0.5, 265, PALETTE.hazardYellow, {
      starburst: true,
      scale: 0.85,
    });
    this.emitHud();
    return true;
  }

  replaceSaveData(nextSave: SaveData): void {
    this.save = nextSave;
    this.sound.setMuted(nextSave.muted);
    this.sound.setBgmMuted(nextSave.bgmMuted);
    persistSaveData(this.save);
    this.emitHud();
  }

  queueCustomReturn(payload: CustomReturnPayload): void {
    this.pendingCustomReturn = payload;
    if (this.phase === 'PLAYING') {
      this.spawnNextParcel(false);
    }
  }

  slicePriorityBox(): void {
    if (this.phase !== 'PLAYING') return;
    this.sound.unlock();
    const sealed = this.world.bodies.find((b) => b.state === 'sealed');
    if (sealed) {
      this.sliceBody(sealed, -0.35);
    }
  }

  stampVerdict(kind: 'refund' | 'shred'): void {
    if (this.phase !== 'PLAYING') return;
    this.sound.unlock();
    this.sound.playStampSlam(kind);
    this.lastStampAction = { kind, seq: ++this.lastStampSeq };

    // Choose best candidate: inspected revealed body -> revealed on mat -> any revealed -> oldest sealed
    const candidates = this.world.bodies.filter(
      (b) => b.state === 'revealed' || b.state === 'sealed'
    );
    if (candidates.length === 0) {
      this.emitHud();
      return;
    }

    const revealed = candidates.filter((b) => b.state === 'revealed');
    let target: DeskBody | undefined;
    if (this.inspectedBodyUid !== null) {
      target = revealed.find((b) => b.uid === this.inspectedBodyUid);
    }
    if (!target) {
      target =
        revealed.find(
          (b) =>
            b.y >= ZONES.cuttingMat.y - 24 &&
            b.y <= ZONES.cuttingMat.y + ZONES.cuttingMat.h + 24
        ) ??
        revealed[0] ??
        candidates[0];
    }

    // If still sealed, slice it open first so player sees what they stamped!
    if (target.state === 'sealed') {
      this.sliceBody(target, 0.2);
    }

    // Launch cleanly into the stamped chute with dramatic squash & ink splatter!
    const dir = kind === 'refund' ? -1 : 1;
    target.vx = dir * 920;
    target.vy = (WORLD_HEIGHT * 0.52 - target.y) * 1.4;
    target.omega = dir * 8.5;
    target.zHeight = 0.72;
    target.zVel = 1.6;
    target.scaleX = 1.3;
    target.scaleY = 0.72;
    this.shakeAmp = Math.max(this.shakeAmp, 7);

    if (kind === 'refund') {
      this.vfx.spawnRefundBurst(target.x, target.y);
      this.vfx.spawnCallout('REFUND!', target.x, target.y - 26, PALETTE.refundGreen, {
        scale: 0.9,
      });
    } else {
      this.vfx.spawnShredBurst(target.x + 12, target.y, false);
      this.vfx.spawnCallout('DENIED!', target.x, target.y - 26, PALETTE.shredRed, {
        scale: 0.9,
      });
    }
    this.emitHud();
  }

  resolveVipDilemma(choice: 'refund' | 'shred'): void {
    if (this.phase !== 'VIP_DILEMMA' || !this.pendingVip) return;
    const vip = this.pendingVip;
    this.sound.unlock();
    this.sound.playStampSlam(choice);

    const reward = choice === 'refund' ? vip.refundReward : vip.shredReward;
    this.shiftEarnings += reward;
    this.itemsProcessed += 1;
    this.vipVerdicts += 1;
    if (choice === 'refund') {
      this.legitRefunded += 1;
      this.sound.playRefundChime(this.combo + 2);
      this.refundFlash = 1;
    } else {
      this.scamsShredded += 1;
      this.sound.playShredCrunch(4.5, false);
      this.shredFlash = 1;
    }

    this.save = {
      ...this.save,
      cash: this.save.cash + reward,
      totalProcessed: this.save.totalProcessed + 1,
      discoveredItems: this.save.discoveredItems.includes(vip.itemId)
        ? this.save.discoveredItems
        : [...this.save.discoveredItems, vip.itemId],
      vipHistory: {
        ...this.save.vipHistory,
        [vip.id]: choice,
      },
    };
    persistSaveData(this.save);

    this.highlights.unshift({
      name: `VIP: ${vip.customerName}`,
      action: choice === 'refund' ? 'REFUNDED' : 'SHREDDED',
      delta: reward,
    });
    if (this.highlights.length > 6) this.highlights.pop();

    this.vfx.spawnCallout(
      `+$${reward}`,
      WORLD_WIDTH * 0.5,
      460,
      choice === 'refund' ? PALETTE.refundGreen : PALETTE.hazardYellow,
      { subtext: 'VIP VERDICT', starburst: true, scale: 1.15 }
    );
    this.shakeAmp = Math.max(this.shakeAmp, 9);
  }

  resumeFromVip(): void {
    if (this.phase !== 'VIP_DILEMMA') return;
    this.pendingVip = null;
    this.phase = 'PLAYING';
    this.emitHud();
  }

  // =========================================================================
  // CORE SIMULATION LOOP
  // =========================================================================
  private update(dt: number): void {
    this.elapsed += dt;

    // Decay screen flashes, camera shake & fluorescent dip
    this.refundFlash = Math.max(0, this.refundFlash - dt * 3.5);
    this.shredFlash = Math.max(0, this.shredFlash - dt * 3.0);
    this.lightDipTimer = Math.max(0, this.lightDipTimer - dt);
    this.bogdownTimer = Math.max(0, this.bogdownTimer - dt);
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 32);
    this.springAnim = Math.max(0, this.springAnim - dt * 4.5);
    if (this.xrayBeacon.timer > 0) {
      this.xrayBeacon.timer = Math.max(0, this.xrayBeacon.timer - dt);
      if (this.xrayBeacon.timer === 0) this.xrayBeacon.state = 'idle';
    }
    if (this.slicerTarget) {
      this.slicerTarget.timer -= dt;
      if (this.slicerTarget.timer <= 0) this.slicerTarget = null;
    }

    // Fade razor swipe trail
    for (let i = this.swipeTrail.length - 1; i >= 0; i--) {
      this.swipeTrail[i].life -= dt;
      if (this.swipeTrail[i].life <= 0) this.swipeTrail.splice(i, 1);
    }

    // Pause simulation during modal overlays (except dust motes for living world!)
    if (this.phase === 'PAUSED' || this.phase === 'VIP_DILEMMA' || this.phase === 'SHIFT_RECEIPT') {
      this.vfx.update(dt * 0.35, WORLD_WIDTH, WORLD_HEIGHT, 0);
      return;
    }

    // Brief 30-75ms hitstop freeze on heavy impacts
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.vfx.update(dt * 0.25, WORLD_WIDTH, WORLD_HEIGHT, this.shredHeat);
      return;
    }

    const turboLvl = this.mode === 'daily' ? 1 : this.save.upgrades.turbo_belt;
    const shredLvl = this.mode === 'daily' ? 1 : this.save.upgrades.shredder_overdrive;
    const conveyorSpeed =
      PHYSICS.baseConveyorSpeed *
      (1 + turboLvl * 0.16) *
      (this.phase === 'PLAYING' ? 1 + (this.save.shiftNumber - 1) * 0.05 : 0.9);
    const shredderSpeedMult =
      (this.bogdownTimer > 0 && shredLvl < 2 ? 0.36 : 1) * (1 + shredLvl * 0.25);

    this.beltOffset = (this.beltOffset + conveyorSpeed * dt) % 36;
    this.teethPhase += dt * (this.bogdownTimer > 0 && shredLvl < 2 ? 2.4 : 8.5 + shredLvl * 2.5);
    this.shredHeat = Math.max(0, this.shredHeat - dt * 0.12);

    // Fixed-timestep 120Hz rigid-body physics accumulator
    this.physicsAccum += dt;
    let substeps = 0;
    while (this.physicsAccum >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      this.world.step(FIXED_DT, conveyorSpeed, shredderSpeedMult, {
        onCollision: (a, b, impactSpeed) => this.handleCollision(a, b, impactSpeed),
        onEnterShredder: (body) => this.handleEnterShredder(body),
        onEnterRefund: (body) => this.handleEnterRefund(body),
        onCompleteShred: (body) => this.handleCompleteShred(body),
        onCompleteRefund: (body) => this.handleCompleteRefund(body),
        onQuirkTick: (body) => this.handleQuirkTick(body),
      });
      this.physicsAccum -= FIXED_DT;
      substeps++;
    }

    // Contraptions (active in Playing + subtle demo in Title Attract Mode!)
    this.updateContraptions(dt);

    // VFX & ambient dust motes
    this.vfx.update(dt, WORLD_WIDTH, WORLD_HEIGHT, this.shredHeat);

    // Spawner & shift timer
    if (this.phase === 'TITLE_MENU') {
      this.updateAttractMode(dt);
    } else if (this.phase === 'PLAYING') {
      // During the 2-box interactive onboarding tutorial, pause countdown and hold spawner so new players learn stress-free!
      if (this.tutorialStep !== 'none') {
        if (this.world.bodies.length === 0) {
          if (this.tutorialStep === 'slice_legit' || this.tutorialStep === 'refund_legit') {
            this.beginInteractiveTutorial();
          } else {
            this.spawnTutorialScamBox();
          }
        }
      } else {
        this.timeRemaining = Math.max(0, this.timeRemaining - dt);

        // Trigger VIP dilemma mid-shift
        if (
          this.timeRemaining <= this.nextVipTime &&
          this.timeRemaining > 12 &&
          !this.pendingVip
        ) {
          this.triggerVipDilemma();
          return;
        }

        // Dynamic parcel spawn cadence
        this.spawnTimer -= dt;
        const maxActive = Math.min(8, 5 + Math.floor(this.save.shiftNumber / 2));
        if (this.spawnTimer <= 0 && this.world.bodies.length < maxActive) {
          this.spawnNextParcel(false);
          const baseInterval = Math.max(
            1.35,
            2.75 - (this.save.shiftNumber - 1) * 0.14 - turboLvl * 0.15
          );
          this.spawnTimer = baseInterval * this.rng.range(0.85, 1.15);
        }

        if (this.timeRemaining <= 0) {
          this.finishShift(this.shiftEarnings >= this.quota ? 'shift_complete' : 'quota_missed');
          return;
        }
      }
    }

    // Throttled HUD snapshots (~12 Hz) so React never bottlenecks 120fps physics
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.08) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private seedAttractDesk(): void {
    this.world.clear();
    this.spawnAttractParcel(185, 376, false);
    this.spawnAttractParcel(320, 645, true);
    this.attractTimer = 1.4;
  }

  private spawnAttractParcel(x: number, y: number, revealed: boolean): void {
    const spec = Math.random() < 0.35 ? this.rng.pick(LEGIT_ITEMS) : this.rng.pick(SCAM_ITEMS);
    const boxId = this.rng.pick(SEALED_BOX_IDS);
    this.world.spawnPackage(boxId, spec, x, y, { revealed });
  }

  private updateAttractMode(dt: number): void {
    this.attractTimer -= dt;
    if (this.attractTimer <= 0 && this.world.bodies.length < 4) {
      this.spawnAttractParcel(128, 376 + (Math.random() - 0.5) * 40, false);
      this.attractTimer = 2.4;
    }
    // Auto-slice boxes near mid-belt and flick them for lively background motion
    for (const b of this.world.bodies) {
      if (b.state === 'sealed' && b.x > 295) {
        this.world.revealBody(b);
        this.vfx.spawnBoxSliceBurst(b.x, b.y, -0.35);
      } else if (b.state === 'revealed' && b.x > 360 && b.y < 460) {
        const dir = b.spec.verdict === 'refund' ? -1 : 1;
        b.vx = dir * 560;
        b.vy = 110;
      }
    }
  }

  private spawnNextParcel(firstOfShift: boolean): void {
    let spec: ReturnItemSpec;
    let customCustomerName: string | undefined;
    let customExcuse: string | undefined;

    if (this.pendingCustomReturn) {
      const custom = this.pendingCustomReturn;
      this.pendingCustomReturn = null;
      spec = ITEM_BY_ID[custom.itemId] ?? this.rng.pick(SCAM_ITEMS);
      customCustomerName = custom.customerName;
      customExcuse = custom.excuse;
    } else if (firstOfShift) {
      spec = this.rng.pick(SCAM_ITEMS);
    } else {
      // Balanced mix (~38% legit refunds, ~62% scams/cursed/hazards)
      const isLegit = this.rng.next() < 0.38;
      spec = isLegit ? this.rng.pick(LEGIT_ITEMS) : this.rng.pick(SCAM_ITEMS);
    }

    const boxId =
      spec.mass >= 5
        ? 'box_duct_tape'
        : spec.material === 'glass' || spec.material === 'ceramic'
          ? 'box_fragile'
          : this.rng.pick(SEALED_BOX_IDS);

    const y = ZONES.conveyor.y + 42 + this.rng.range(0, ZONES.conveyor.h - 84);
    const body = this.world.spawnPackage(boxId, spec, ZONES.conveyor.x + 26, y, {
      revealed: false,
      customCustomerName,
      customExcuse,
    });
    body.vx = 95;
  }

  private updateContraptions(dt: number): void {
    const xrayLvl = this.phase === 'TITLE_MENU' ? 1 : this.mode === 'daily' ? 1 : this.save.upgrades.xray_arch;
    const springLvl = this.phase === 'TITLE_MENU' ? 0 : this.save.upgrades.spring_kicker;
    const slicerLvl = this.phase === 'TITLE_MENU' ? 0 : this.save.upgrades.auto_slicer;
    const magnetLvl = this.phase === 'TITLE_MENU' ? 0 : this.save.upgrades.magnet_crane;

    // 1. X-Ray Arch scanline sweep over belt x = 220..305
    if (xrayLvl > 0) {
      for (const b of this.world.bodies) {
        if (b.state !== 'sealed') continue;
        const underArch =
          b.x >= 198 && b.x <= 322 && b.y >= ZONES.conveyor.y - 16 && b.y <= ZONES.conveyor.y + ZONES.conveyor.h + 16;
        if (underArch) {
          b.xrayProgress = Math.min(1, b.xrayProgress + dt * (1.8 + xrayLvl * 0.6));
          if (!b.xrayScanned && b.xrayProgress >= 0.45) {
            b.xrayScanned = true;
            const isScam = b.spec.verdict === 'shred';
            this.xrayBeacon = { state: isScam ? 'scam' : 'clear', timer: 1.1 };
            if (this.phase === 'PLAYING') {
              this.sound.playXrayPing(isScam);
            }
          }
        }
      }
    }

    // 2. Auto-Slicer IK Arm
    if (slicerLvl > 0 && this.phase === 'PLAYING') {
      this.slicerCooldown = Math.max(0, this.slicerCooldown - dt);
      if (this.slicerCooldown <= 0) {
        const target = this.world.bodies.find(
          (b) => b.state === 'sealed' && b.x >= 210 && b.x <= 415 && !b.isGrabbed
        );
        if (target) {
          this.slicerTarget = { x: target.x, y: target.y, timer: 0.32 };
          this.sliceBody(target, -0.45);
          this.slicerCooldown = Math.max(1.2, 4.4 - slicerLvl * 0.78);
        }
      }
    }

    // 3. Spring Kicker punts revealed scams on belt/upper mat toward Shredder
    if (springLvl > 0 && this.phase === 'PLAYING') {
      this.springCooldown = Math.max(0, this.springCooldown - dt);
      if (this.springCooldown <= 0) {
        const scam = this.world.bodies.find(
          (b) =>
            b.state === 'revealed' &&
            b.spec.verdict === 'shred' &&
            !b.isGrabbed &&
            b.x >= 120 &&
            b.x <= 360 &&
            b.y <= 540
        );
        if (scam) {
          this.springAnim = 1;
          this.springCooldown = Math.max(1.4, 5.2 - springLvl * 0.9);
          scam.vx = 780;
          scam.vy = (390 - scam.y) * 0.7;
          scam.omega = 10;
          scam.zHeight = 0.85;
          scam.zVel = 2.4;
          this.sound.playSpringKick();
          this.vfx.spawnCallout('PUNT!', scam.x, scam.y - 24, PALETTE.hazardYellow, { scale: 0.8 });
        }
      }
    }

    // 4. Magnet Crane pulls metallic scams smoothly toward Shredder
    if (magnetLvl > 0 && this.phase === 'PLAYING') {
      this.magnetCooldown = Math.max(0, this.magnetCooldown - dt);
      if (this.magnetBeamTarget) {
        const t = this.magnetBeamTarget;
        if (!this.world.bodies.includes(t) || t.state !== 'revealed' || t.isGrabbed) {
          this.magnetBeamTarget = null;
        } else {
          this.magnetX += (Math.min(445, t.x + 65) - this.magnetX) * Math.min(1, dt * 6);
          t.vx += (485 - t.x) * 4.5 * dt;
          t.vy += (430 - t.y) * 3.5 * dt;
          t.zTarget = 0.75;
        }
      } else if (this.magnetCooldown <= 0) {
        const metalScam = this.world.bodies.find(
          (b) =>
            b.state === 'revealed' &&
            b.spec.verdict === 'shred' &&
            b.spec.magnetic &&
            !b.isGrabbed
        );
        if (metalScam) {
          this.magnetBeamTarget = metalScam;
          this.magnetCooldown = Math.max(2.0, 6.2 - magnetLvl * 1.0);
        }
      }
    }
  }

  private sliceBody(body: DeskBody, sliceAngle: number): void {
    if (body.state !== 'sealed') return;
    this.world.revealBody(body);
    this.inspectedBodyUid = body.uid;
    this.sound.playTapeSlice();
    this.vfx.spawnBoxSliceBurst(body.x, body.y, sliceAngle);
    this.shakeAmp = Math.max(this.shakeAmp, 5);

    // Mark discovered in 64-item encyclopedia
    if (!this.save.discoveredItems.includes(body.spec.id)) {
      this.save = {
        ...this.save,
        discoveredItems: [...this.save.discoveredItems, body.spec.id],
      };
      persistSaveData(this.save);
    }

    // Trigger opening quirks
    if (body.spec.quirk === 'trex_inflate') {
      this.vfx.spawnCallout('INFLATING!', body.x, body.y - 36, PALETTE.refundGreen, { scale: 0.85 });
    } else if (body.spec.quirk === 'raccoon_scamper') {
      this.vfx.spawnCallout('LOOSE RACCOON!', body.x, body.y - 36, PALETTE.shredRed, { scale: 0.9 });
      this.sound.playQuirk('raccoon_scamper');
    } else if (body.spec.quirk === 'brick_bogdown') {
      this.vfx.spawnCallout('SCAM BRICK!', body.x, body.y - 36, PALETTE.shredRed, { scale: 0.92 });
    }

    // Advance guided 2-box onboarding step on slice
    if (this.tutorialStep === 'slice_legit') {
      this.tutorialStep = 'refund_legit';
    } else if (this.tutorialStep === 'slice_scam') {
      this.tutorialStep = 'shred_scam';
    }

    this.emitHud();
  }

  private handleCollision(a: DeskBody, b: DeskBody, impactSpeed: number): void {
    if (this.phase === 'PLAYING') {
      const heavier = a.mass >= b.mass ? a : b;
      this.sound.playImpact(heavier.spec.material, impactSpeed, heavier.mass);
    }

    for (const body of [a, b]) {
      if (body.state !== 'revealed') continue;
      if (body.spec.quirk === 'protein_powder') {
        this.vfx.spawnDustPuff(body.x, body.y, ['#F9A8D4', '#FBCFE8', '#FFF1F2'], 7);
      } else if (body.spec.quirk === 'eyeshadow_cloud') {
        this.vfx.spawnDustPuff(body.x, body.y, ['#C084FC', '#F472B6', '#60A5FA', '#FDE047'], 9);
      } else if (body.spec.quirk === 'cactus_crumbs') {
        this.vfx.spawnDustPuff(body.x, body.y, ['#C26D43', '#8B4513'], 6);
      } else if (body.spec.quirk === 'rubber_chicken' && impactSpeed > 150) {
        this.sound.playQuirk('rubber_chicken');
      } else if (body.spec.quirk === 'roller_spin') {
        body.omega += (Math.random() < 0.5 ? -1 : 1) * 14;
      }
    }
  }

  private handleQuirkTick(body: DeskBody): void {
    if (this.phase !== 'PLAYING') return;
    if (body.spec.quirk === 'genie_smoke') {
      this.vfx.spawnDustPuff(body.x - 16, body.y - 16, ['#22C55E', '#4ADE80'], 3);
      return;
    }
    this.sound.playQuirk(body.spec.quirk);
  }

  private handleEnterShredder(body: DeskBody): void {
    const heavy = body.mass >= 6.0;
    const overdrive = this.save.upgrades.shredder_overdrive;
    if (heavy && overdrive < 2) {
      this.bogdownTimer = 0.65;
      this.lightDipTimer = 0.22; // Overhead fluorescent power dip flicker!
    }
    this.hitstopTimer = heavy ? 0.065 : 0.032;
    this.shakeAmp = Math.max(this.shakeAmp, heavy ? 13 : 7);
    this.shredFlash = 1;

    if (this.phase === 'PLAYING') {
      this.sound.playShredCrunch(body.mass, heavy && overdrive < 2);
    }
    this.vfx.spawnShredBurst(
      body.x,
      body.y,
      heavy,
      body.spec.quirk === 'coins_burst'
    );
  }

  private handleEnterRefund(body: DeskBody): void {
    this.refundFlash = 1;
    this.vfx.spawnRefundBurst(body.x, body.y);
  }

  private handleCompleteShred(body: DeskBody): void {
    if (this.phase !== 'PLAYING') return;

    // Gentle correction during tutorial if player shreds the training toaster
    if (this.tutorialStep === 'slice_legit' || this.tutorialStep === 'refund_legit') {
      this.sound.playWrongBuzzer();
      this.vfx.spawnCallout('TRY LEFT!', WORLD_WIDTH * 0.5, 520, PALETTE.refundGreen, {
        subtext: 'CLEAN TOASTER GOES TO REFUND',
      });
      this.beginInteractiveTutorial();
      this.emitHud();
      return;
    }

    const correct = body.spec.verdict === 'shred';
    if (body.spec.quirk === 'coins_burst') {
      this.vfx.spawnShredBurst(520, body.y, true, true);
    }

    if (correct) {
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.shredHeat = Math.min(1, this.shredHeat + 0.24);
      const mult = Math.min(
        SCORING.maxComboMultiplier,
        1 + (this.combo - 1) * SCORING.comboStepMultiplier
      );
      const turboBonus = 1 + this.save.upgrades.turbo_belt * 0.15;
      const shredBonus = 1 + this.save.upgrades.shredder_overdrive * 0.2;
      const earned = Math.round((body.spec.value + SCORING.scamShredBonus) * mult * turboBonus * shredBonus);

      this.shiftEarnings += earned;
      this.itemsProcessed += 1;
      this.scamsShredded += 1;
      this.recordCash(earned, true);

      const isJackpot = body.spec.quirk === 'safe_jackpot' || earned >= 300;
      this.vfx.spawnCallout(
        `+$${earned}`,
        420,
        body.y,
        isJackpot ? PALETTE.hazardYellow : PALETTE.refundGlow,
        {
          subtext: isJackpot ? 'VAULT JACKPOT!' : this.combo >= 3 ? `CRUNCH x${this.combo}!` : 'SCAM SHREDDED',
          starburst: isJackpot || this.combo >= 4,
          scale: isJackpot ? 1.18 : 1.0,
        }
      );

      this.highlights.unshift({
        name: body.spec.name,
        action: 'SHREDDED',
        delta: earned,
      });

      if (this.tutorialStep === 'shred_scam') {
        this.tutorialStep = 'none';
        this.spawnTimer = 0.65;
        this.vfx.spawnCallout('YOU GOT IT!', WORLD_WIDTH * 0.5, 420, PALETTE.hazardYellow, {
          subtext: 'SHIFT CLOCK RUNNING!',
          starburst: true,
          scale: 1.1,
        });
      }
    } else {
      this.applyMistake(body, 'LEGIT ITEM SHREDDED!', 415, body.y);
    }

    if (this.highlights.length > 6) this.highlights.pop();
    this.emitHud();
  }

  private handleCompleteRefund(body: DeskBody): void {
    if (this.phase !== 'PLAYING') return;

    // Gentle correction during tutorial if player refunds the training scam brick
    if (this.tutorialStep === 'slice_scam' || this.tutorialStep === 'shred_scam') {
      this.sound.playWrongBuzzer();
      this.vfx.spawnCallout('TRY RIGHT!', WORLD_WIDTH * 0.5, 520, PALETTE.shredRed, {
        subtext: 'SCAM BRICK GOES TO SHRED',
      });
      this.spawnTutorialScamBox();
      this.emitHud();
      return;
    }

    const correct = body.spec.verdict === 'refund' && body.state !== 'sealed';
    if (correct) {
      this.combo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const mult = Math.min(
        SCORING.maxComboMultiplier,
        1 + (this.combo - 1) * SCORING.comboStepMultiplier
      );
      const turboBonus = 1 + this.save.upgrades.turbo_belt * 0.15;
      const earned = Math.round((body.spec.value + SCORING.legitRefundBonus) * mult * turboBonus);

      this.shiftEarnings += earned;
      this.itemsProcessed += 1;
      this.legitRefunded += 1;
      this.recordCash(earned, false);
      this.sound.playRefundChime(this.combo);

      this.vfx.spawnCallout(`+$${earned}`, 142, body.y, PALETTE.refundGreen, {
        subtext: this.combo >= 3 ? `CLEAN x${this.combo}!` : 'VALID REFUND',
        starburst: this.combo >= 4,
      });

      this.highlights.unshift({
        name: body.spec.name,
        action: 'REFUNDED',
        delta: earned,
      });

      if (this.tutorialStep === 'refund_legit') {
        this.spawnTutorialScamBox();
      }
    } else {
      const label =
        body.state === 'sealed' ? 'UNCHECKED BOX!' : 'SCAM REFUNDED!';
      this.applyMistake(body, label, 150, body.y);
    }

    if (this.highlights.length > 6) this.highlights.pop();
    this.emitHud();
  }

  private recordCash(earned: number, isShred: boolean): void {
    this.save = {
      ...this.save,
      cash: this.save.cash + earned,
      totalProcessed: this.save.totalProcessed + 1,
      totalScamsShredded: this.save.totalScamsShredded + (isShred ? 1 : 0),
      totalLegitRefunded: this.save.totalLegitRefunded + (isShred ? 0 : 1),
      bestCombo: Math.max(this.save.bestCombo, this.combo),
    };
    persistSaveData(this.save);
  }

  private applyMistake(body: DeskBody, reason: string, x: number, y: number): void {
    this.combo = 0;
    this.strikes += 1;
    this.mistakes += 1;
    const penalty = SCORING.wrongPenalty;
    this.shiftEarnings = Math.max(0, this.shiftEarnings - penalty);
    this.save = {
      ...this.save,
      cash: Math.max(0, this.save.cash - penalty),
    };
    persistSaveData(this.save);

    this.sound.playWrongBuzzer();
    this.shakeAmp = Math.max(this.shakeAmp, 12);
    this.vfx.spawnCallout(`-$${penalty}`, x, y, PALETTE.shredRed, {
      subtext: reason,
      scale: 1.05,
    });

    this.highlights.unshift({
      name: body.spec.name,
      action: 'MISTAKE',
      delta: -penalty,
    });

    if (this.strikes >= MAX_STRIKES) {
      this.finishShift('fired_strikes');
    }
  }

  private triggerVipDilemma(): void {
    this.nextVipTime = -999; // Once per shift for tight pacing
    const vip = this.rng.pick(VIP_DILEMMAS);
    this.pendingVip = vip;
    this.phase = 'VIP_DILEMMA';
    this.sound.playServiceBell();
    this.emitHud();
  }

  private finishShift(reason: ShiftReceiptSummary['reason']): void {
    this.phase = 'SHIFT_RECEIPT';
    this.sound.playPrinterWhir();

    const passed = reason === 'shift_complete';
    const ratio = this.shiftEarnings / Math.max(1, this.quota);
    let grade: ShiftReceiptSummary['grade'] = 'F';
    if (!passed) {
      grade = 'F';
    } else if (ratio >= 1.8 && this.mistakes === 0) {
      grade = 'S';
    } else if (ratio >= 1.35) {
      grade = 'A';
    } else if (ratio >= 1.05) {
      grade = 'B';
    } else {
      grade = 'C';
    }

    const finishedShiftNumber = this.save.shiftNumber;
    if (this.mode === 'career' && passed) {
      this.save = {
        ...this.save,
        shiftNumber: this.save.shiftNumber + 1,
      };
      persistSaveData(this.save);
    } else if (this.mode === 'daily') {
      if (this.shiftEarnings > this.save.bestDailyScore) {
        this.save = {
          ...this.save,
          bestDailyScore: this.shiftEarnings,
          bestDailyDate: this.dailyLabel,
        };
        persistSaveData(this.save);
      }
    }

    this.receipt = {
      mode: this.mode,
      dailyLabel: this.mode === 'daily' ? this.dailyLabel : undefined,
      shiftNumber: finishedShiftNumber,
      passed,
      reason,
      shiftEarnings: this.shiftEarnings,
      quota: this.quota,
      totalCash: this.save.cash,
      itemsProcessed: this.itemsProcessed,
      scamsShredded: this.scamsShredded,
      legitRefunded: this.legitRefunded,
      mistakes: this.mistakes,
      maxCombo: this.maxCombo,
      vipVerdicts: this.vipVerdicts,
      grade,
      highlights: [...this.highlights],
    };

    this.emitHud();
  }

  // =========================================================================
  // MULTI-PASS STUDIO RENDERER (LIGHTING, Z-SHADOWS, X-RAY, PAPER GRAIN)
  // =========================================================================
  private render(): void {
    const ctx = this.ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(WORLD_WIDTH * dpr);
    const targetH = Math.round(WORLD_HEIGHT * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Camera shake offset
    if (this.shakeAmp > 0.2) {
      const sx = (Math.random() * 2 - 1) * this.shakeAmp;
      const sy = (Math.random() * 2 - 1) * this.shakeAmp;
      ctx.translate(sx, sy);
    }

    // PASS 1: Industrial Steel Desk Layout + Animated Belt + Rotating Shredder Teeth
    ctx.drawImage(this.atlas.deskImage, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.renderConveyorAnimation(ctx);
    this.renderShredderTeethAnimation(ctx);
    this.renderDeskContraptionsUnder(ctx);

    // PASS 2: Dedicated Dynamic Z-Elevation Shadow Pass (BEFORE sprites!)
    this.renderShadowsPass(ctx);

    // PASS 3: All Packages & Revealed Items (with X-Ray scanline beam & quirks!)
    this.renderBodiesPass(ctx);

    // PASS 4: Overhead Contraptions (X-Ray Arch Bridge, Auto-Slicer Arm, Magnet Crane)
    this.renderDeskContraptionsOver(ctx);

    // PASS 5: Chute Spill Lighting, Overhead Fluorescent Pool & Ballast Dip Flicker
    this.renderStudioLightingPass(ctx);

    // PASS 6: Swipe Trail Ribbon, VFX Bursts, Particles, Dust Motes, Callouts, Tutorial Coach & Paper Grain
    this.renderSwipeTrail(ctx);
    this.vfx.renderDust(ctx);
    this.vfx.render(ctx, this.atlas);
    this.renderTutorialCoachOverlay(ctx);
    this.renderPaperGrain(ctx);

    ctx.restore();
  }

  private renderTutorialCoachOverlay(ctx: CanvasRenderingContext2D): void {
    if (this.phase !== 'PLAYING' || this.tutorialStep === 'none') return;
    const target = this.world.bodies[0];
    if (!target) return;

    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 7);
    ctx.save();

    if (this.tutorialStep === 'slice_legit' || this.tutorialStep === 'slice_scam') {
      // Pulsing highlight ring around sealed box + animated cyan swipe line
      ctx.strokeStyle = PALETTE.hazardYellow;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.radius + 16 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Animated diagonal cut arrow across box
      const sweep = (this.elapsed * 1.4) % 1;
      const sx = target.x - 42 + sweep * 84;
      const sy = target.y - 36 + sweep * 72;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(target.x - 42, target.y - 36);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.fillStyle = '#F3EED9';
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (this.tutorialStep === 'refund_legit') {
      // Animated glowing green directional arrow pointing LEFT into REFUND chute
      const ax = target.x - 56 - pulse * 26;
      const ay = target.y;
      ctx.strokeStyle = PALETTE.ink;
      ctx.fillStyle = PALETTE.refundGreen;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ax - 38, ay);
      ctx.lineTo(ax - 8, ay - 26);
      ctx.lineTo(ax - 8, ay - 11);
      ctx.lineTo(ax + 30, ay - 11);
      ctx.lineTo(ax + 30, ay + 11);
      ctx.lineTo(ax - 8, ay + 11);
      ctx.lineTo(ax - 8, ay + 26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.tutorialStep === 'shred_scam') {
      // Animated glowing red directional arrow pointing RIGHT into SHRED chute
      const ax = target.x + 56 + pulse * 26;
      const ay = target.y;
      ctx.strokeStyle = PALETTE.ink;
      ctx.fillStyle = PALETTE.shredRed;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ax + 38, ay);
      ctx.lineTo(ax + 8, ay - 26);
      ctx.lineTo(ax + 8, ay - 11);
      ctx.lineTo(ax - 30, ay - 11);
      ctx.lineTo(ax - 30, ay + 11);
      ctx.lineTo(ax + 8, ay + 11);
      ctx.lineTo(ax + 8, ay + 26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderConveyorAnimation(ctx: CanvasRenderingContext2D): void {
    const conv = ZONES.conveyor;
    const turboLvl = this.mode === 'daily' ? 1 : this.save.upgrades.turbo_belt;

    ctx.save();
    ctx.beginPath();
    ctx.rect(conv.x + 2, conv.y + 4, conv.w - 4, conv.h - 8);
    ctx.clip();

    // Subtle moving rubber conveyor ribs with micro-grain contrast
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 3;
    for (let x = conv.x - 36 + this.beltOffset; x < conv.x + conv.w + 36; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, conv.y + 6);
      ctx.lineTo(x, conv.y + conv.h - 6);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.moveTo(x + 3, conv.y + 6);
      ctx.lineTo(x + 3, conv.y + conv.h - 6);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
    }

    // Glowing amber chevrons when Turbo Belt is active
    if (turboLvl > 0) {
      const cy = conv.y + conv.h * 0.5;
      ctx.strokeStyle = `rgba(245, 183, 0, ${0.22 + turboLvl * 0.08})`;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let x = conv.x - 54 + (this.beltOffset * 1.5) % 54; x < conv.x + conv.w + 54; x += 54) {
        ctx.beginPath();
        ctx.moveTo(x - 10, cy - 18);
        ctx.lineTo(x + 8, cy);
        ctx.lineTo(x - 10, cy + 18);
        ctx.stroke();
      }
    }

    // Subtle rubber belt top/bottom depth vignette
    const grad = ctx.createLinearGradient(0, conv.y, 0, conv.y + conv.h);
    grad.addColorStop(0, 'rgba(0,0,0,0.34)');
    grad.addColorStop(0.14, 'rgba(0,0,0,0)');
    grad.addColorStop(0.86, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(conv.x, conv.y, conv.w, conv.h);
    ctx.restore();
  }

  private renderShredderTeethAnimation(ctx: CanvasRenderingContext2D): void {
    const t = ZONES.shredderTeeth;
    const shredLvl = this.save.upgrades.shredder_overdrive;
    ctx.save();
    ctx.beginPath();
    ctx.rect(t.x, t.y, t.w, t.h);
    ctx.clip();

    // Animated metallic glint sweeping down rotating teeth
    const pitch = 22;
    const offset = (this.teethPhase * 8) % pitch;
    for (let y = t.y - pitch + offset; y < t.y + t.h + pitch; y += pitch) {
      ctx.fillStyle = shredLvl > 0 ? 'rgba(245, 183, 0, 0.24)' : 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(t.x + 2, y, t.w - 4, 4);
      ctx.fillStyle = 'rgba(20, 22, 26, 0.42)';
      ctx.fillRect(t.x + 2, y + 6, t.w - 4, 5);
    }

    // Inner red-orange furnace heat behind teeth
    const heatAlpha = 0.1 + this.shredHeat * 0.32 + this.shredFlash * 0.3;
    const heatGrad = ctx.createLinearGradient(t.x, 0, t.x + t.w, 0);
    heatGrad.addColorStop(0, 'rgba(230, 57, 70, 0)');
    heatGrad.addColorStop(1, `rgba(245, 120, 0, ${Math.min(0.65, heatAlpha).toFixed(3)})`);
    ctx.fillStyle = heatGrad;
    ctx.fillRect(t.x, t.y, t.w, t.h);
    ctx.restore();
  }

  private renderDeskContraptionsUnder(ctx: CanvasRenderingContext2D): void {
    // Spring Kicker mounted on Pad 01
    if (this.save.upgrades.spring_kicker > 0) {
      const mount = ZONES.conveyorMounts[0];
      const sprite = this.atlas.upgrades.spring_kicker;
      const ext = Math.sin(this.springAnim * Math.PI) * 24;
      ctx.save();
      ctx.translate(mount.x, mount.y + 8 + ext * 0.5);
      ctx.scale(1, 1 + ext * 0.012);
      ctx.drawImage(sprite.canvas, -34, -34, 68, 68);
      ctx.restore();
    }

    // Shredder Overdrive twin-gear emblem mounted on upper right lip
    if (this.save.upgrades.shredder_overdrive > 0) {
      const sprite = this.atlas.upgrades.shredder_overdrive;
      ctx.save();
      ctx.translate(506, 224);
      ctx.drawImage(sprite.canvas, -30, -30, 60, 60);
      ctx.restore();
    }
  }

  private renderShadowsPass(ctx: CanvasRenderingContext2D): void {
    for (const b of this.world.bodies) {
      const spriteId = b.state === 'sealed' ? b.boxSpriteId : b.spec.id;
      const sprite = this.atlas.items[spriteId];
      const shadow = this.atlas.itemShadows[spriteId];
      if (!sprite || !shadow) continue;

      const z = b.zHeight;
      // Radial projection away from overhead fluorescent light (0.48W, 0.22H)
      const lx = b.x - LIGHT_SOURCE.x;
      const ly = b.y - LIGHT_SOURCE.y;
      const lDist = Math.max(1, Math.hypot(lx, ly));
      const radialX = (lx / lDist) * (3 + z * 15);
      const radialY = (ly / lDist) * (3 + z * 15);

      const offX = 4 + z * 14 + radialX * 0.35;
      const offY = 7 + z * 22 + radialY * 0.35;

      // Darken shadow deeper over recessed Refund or Shredder chute mouths
      const overChute = b.x < 110 || b.x > 450;
      const baseAlpha = (0.34 - z * 0.16) * (overChute ? 1.32 : 1);
      const shadowScale = 1 - z * 0.04;
      const drawDim = b.radius * 2.34 * shadowScale;
      const aspect = sprite.width / Math.max(1, sprite.height);
      const drawW = aspect >= 1 ? drawDim : drawDim * aspect;
      const drawH = aspect >= 1 ? drawDim / aspect : drawDim;

      ctx.save();
      ctx.translate(b.x + offX, b.y + offY);
      ctx.rotate(b.angle);
      ctx.scale(b.scaleX, b.scaleY);
      ctx.globalAlpha = Math.max(0.08, Math.min(0.46, baseAlpha));
      ctx.drawImage(shadow, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }
  }

  private renderBodiesPass(ctx: CanvasRenderingContext2D): void {
    const xrayLvl = this.phase === 'TITLE_MENU' ? 1 : this.mode === 'daily' ? 1 : this.save.upgrades.xray_arch;

    for (const b of this.world.bodies) {
      const isSealed = b.state === 'sealed';
      const sprite = isSealed ? this.atlas.items[b.boxSpriteId] : this.atlas.items[b.spec.id];
      if (!sprite) continue;

      const liftScale = 1 + b.zHeight * 0.14;
      const drawDim = b.radius * 2.38 * liftScale;
      const aspect = sprite.width / Math.max(1, sprite.height);
      const drawW = aspect >= 1 ? drawDim : drawDim * aspect;
      const drawH = aspect >= 1 ? drawDim / aspect : drawDim;

      // Subtle velocity lean tilt when flicked
      const velTilt = Math.max(-0.22, Math.min(0.22, b.vx * 0.00022));

      ctx.save();
      ctx.translate(b.x, b.y - b.zHeight * 12);

      // Ambient toxic green floor glow for Glowing Pickles
      if (!isSealed && b.spec.quirk === 'pickle_glow') {
        const g = ctx.createRadialGradient(0, 0, 6, 0, 0, b.radius * 1.5);
        g.addColorStop(0, 'rgba(34, 197, 94, 0.34)');
        g.addColorStop(1, 'rgba(34, 197, 94, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle RGB cycle glow for Snapped Mechanical Keyboard
      if (!isSealed && b.spec.quirk === 'rgb_glow') {
        const hue = (this.elapsed * 140) % 360;
        const g = ctx.createRadialGradient(0, 0, 6, 0, 0, b.radius * 1.35);
        g.addColorStop(0, `hsla(${hue}, 90%, 60%, 0.28)`);
        g.addColorStop(1, `hsla(${hue}, 90%, 60%, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 1.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // VHS 1-frame static jitter quirk
      let jitterX = 0;
      if (!isSealed && b.spec.quirk === 'vhs_jitter' && Math.sin(this.elapsed * 19 + b.uid) > 0.92) {
        jitterX = (Math.random() - 0.5) * 6;
      }

      ctx.translate(jitterX, 0);
      ctx.rotate(b.angle + velTilt);
      ctx.scale(b.scaleX, b.scaleY);

      // Draw primary comic sprite
      const showXrayBeam =
        isSealed &&
        xrayLvl > 0 &&
        b.x >= 186 &&
        b.x <= 334 &&
        b.y >= ZONES.conveyor.y - 20 &&
        b.y <= ZONES.conveyor.y + ZONES.conveyor.h + 20;

      if (showXrayBeam) {
        // Cross-fade opaque cardboard to 32% translucent wireframe + glowing radiographic silhouette!
        ctx.globalAlpha = 0.34;
        ctx.drawImage(sprite.canvas, -drawW / 2, -drawH / 2, drawW, drawH);

        ctx.globalAlpha = 0.96;
        const xrayCanvas = this.atlas.itemXray[b.spec.id];
        if (xrayCanvas) {
          const xAspect = xrayCanvas.width / Math.max(1, xrayCanvas.height);
          const xDim = drawDim * 0.78;
          const xw = xAspect >= 1 ? xDim : xDim * xAspect;
          const xh = xAspect >= 1 ? xDim / xAspect : xDim;
          ctx.drawImage(xrayCanvas, -xw / 2, -xh / 2, xw, xh);
        }

        // Cyan scanline sweep bar across box rect
        const sweepY = -drawH / 2 + ((this.elapsed * 2.2) % 1) * drawH;
        ctx.strokeStyle = PALETTE.xrayCyan;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-drawW / 2 + 2, -drawH / 2 + 2, drawW - 4, drawH - 4);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.fillRect(-drawW / 2 + 2, sweepY - 3, drawW - 4, 6);
      } else {
        ctx.drawImage(sprite.canvas, -drawW / 2, -drawH / 2, drawW, drawH);
      }

      // Live ticking hands directly inside the cleaned alarm clock dial on the physical desk!
      if (!isSealed && b.spec.id === 'alarm_clock') {
        const dial = this.atlas.alarmClockDial;
        const cx = -drawW / 2 + dial.cx * drawW;
        const cy = -drawH / 2 + dial.cy * drawH;
        const r = dial.r * Math.min(drawW, drawH);
        const secAngle = ((this.elapsed * 0.65) % (Math.PI * 2)) - Math.PI / 2;
        const minAngle = ((1.9 + this.elapsed * 0.055) % (Math.PI * 2)) - Math.PI / 2;
        const hrAngle = ((5.3 + this.elapsed * 0.005) % (Math.PI * 2)) - Math.PI / 2;

        ctx.save();
        ctx.lineCap = 'round';
        // Hour hand
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = Math.max(2, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(hrAngle) * r * 0.44, cy + Math.sin(hrAngle) * r * 0.44);
        ctx.stroke();
        // Minute hand
        ctx.lineWidth = Math.max(1.5, r * 0.1);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(minAngle) * r * 0.65, cy + Math.sin(minAngle) * r * 0.65);
        ctx.stroke();
        // Sweeping red second hand
        ctx.strokeStyle = '#D62828';
        ctx.lineWidth = Math.max(1.1, r * 0.065);
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(secAngle) * r * 0.15, cy - Math.sin(secAngle) * r * 0.15);
        ctx.lineTo(cx + Math.cos(secAngle) * r * 0.68, cy + Math.sin(secAngle) * r * 0.68);
        ctx.stroke();
        // Center pin
        ctx.fillStyle = '#D62828';
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(1.8, r * 0.1), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Highlight inspected / active item with subtle dashed corner reticle
      if (this.inspectedBodyUid === b.uid && !isSealed && this.phase === 'PLAYING') {
        ctx.strokeStyle =
          b.spec.verdict === 'refund' ? 'rgba(34, 197, 94, 0.7)' : 'rgba(230, 57, 70, 0.7)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Brief white impact hit-flash ring
      if (b.hitFlash > 0.05) {
        ctx.globalAlpha = b.hitFlash * 0.55;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }

      // X-Ray scanned verdict stamp rim (only shown AFTER passing through X-Ray Arch)
      if (isSealed && !showXrayBeam && b.xrayScanned) {
        ctx.strokeStyle = b.spec.verdict === 'shred' ? PALETTE.shredRed : PALETTE.refundGreen;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(-drawW * 0.44, -drawH * 0.44, drawW * 0.88, drawH * 0.88);
        ctx.setLineDash([]);
      }

      ctx.restore();
    }
  }

  private renderDeskContraptionsOver(ctx: CanvasRenderingContext2D): void {
    const xrayLvl = this.phase === 'TITLE_MENU' ? 1 : this.mode === 'daily' ? 1 : this.save.upgrades.xray_arch;

    // 1. X-Ray Arch spanning the conveyor belt
    if (xrayLvl > 0) {
      const sprite = this.atlas.upgrades.xray_arch;
      const ax = 260;
      const ay = 342;
      ctx.save();
      // Glowing cyan scan curtain across belt
      const scanGrad = ctx.createLinearGradient(ax - 52, 0, ax + 52, 0);
      scanGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      scanGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.24)');
      scanGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = scanGrad;
      ctx.fillRect(ax - 52, ZONES.conveyor.y + 4, 104, ZONES.conveyor.h - 8);

      ctx.drawImage(sprite.canvas, ax - 70, ay - 64, 140, 92);

      // Diegetic CLEAR / SCAM LED beacon pulse on arch housing
      if (this.xrayBeacon.state !== 'idle') {
        const isScam = this.xrayBeacon.state === 'scam';
        ctx.fillStyle = isScam ? PALETTE.shredRed : PALETTE.refundGreen;
        ctx.beginPath();
        ctx.arc(isScam ? ax - 44 : ax + 44, ay - 42, 11, 0, Math.PI * 2);
        ctx.globalAlpha = 0.55 + Math.sin(this.elapsed * 26) * 0.3;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = PALETTE.ink;
        const label = isScam ? 'SCAM!' : 'CLEAR';
        ctx.strokeText(label, ax, ay - 56);
        ctx.fillStyle = isScam ? PALETTE.shredRed : PALETTE.refundGlow;
        ctx.fillText(label, ax, ay - 56);
      }
      ctx.restore();
    }

    // 2. Auto-Slicer IK Arm on Pad 03
    if (this.save.upgrades.auto_slicer > 0) {
      const mount = ZONES.conveyorMounts[2];
      const sprite = this.atlas.upgrades.auto_slicer;
      ctx.save();
      ctx.translate(mount.x + 12, mount.y + 12);
      if (this.slicerTarget) {
        const ang = Math.atan2(this.slicerTarget.y - mount.y, this.slicerTarget.x - mount.x);
        ctx.rotate(ang * 0.35);
      } else {
        ctx.rotate(Math.sin(this.elapsed * 2.2) * 0.08);
      }
      ctx.drawImage(sprite.canvas, -36, -30, 74, 74);
      ctx.restore();
    }

    // 3. Overhead Magnet Crane Gantry
    if (this.save.upgrades.magnet_crane > 0) {
      const sprite = this.atlas.upgrades.magnet_crane;
      const gx = this.magnetX;
      const gy = 486;
      ctx.save();
      // Subtle gantry rail line
      ctx.fillStyle = 'rgba(30, 27, 24, 0.55)';
      ctx.fillRect(102, gy - 20, 356, 7);
      ctx.drawImage(sprite.canvas, gx - 42, gy - 32, 84, 72);

      // Electric magnetic arc when pulling metal contraband
      if (this.magnetBeamTarget) {
        ctx.strokeStyle = PALETTE.hazardYellow;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(gx, gy + 24);
        ctx.lineTo(
          (gx + this.magnetBeamTarget.x) * 0.5 + (Math.random() - 0.5) * 14,
          (gy + 24 + this.magnetBeamTarget.y) * 0.5 + (Math.random() - 0.5) * 14
        );
        ctx.lineTo(this.magnetBeamTarget.x, this.magnetBeamTarget.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private renderStudioLightingPass(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // 1. Left Refund Chute breathing mint-green spill uplight + 280ms flash wave
    const mintPulse = 0.14 + Math.sin(this.elapsed * 2.4) * 0.04 + this.refundFlash * 0.34;
    const mintReach = 135 + this.refundFlash * 110;
    const mintGrad = ctx.createRadialGradient(
      72,
      WORLD_HEIGHT * 0.5,
      14,
      72,
      WORLD_HEIGHT * 0.5,
      mintReach
    );
    mintGrad.addColorStop(0, `rgba(34, 197, 94, ${Math.min(0.6, mintPulse).toFixed(3)})`);
    mintGrad.addColorStop(1, 'rgba(34, 197, 94, 0)');
    ctx.fillStyle = mintGrad;
    ctx.fillRect(0, 160, mintReach + 80, 680);

    // 2. Right Shredder Chute warm hazard red/amber furnace rim glow
    const redPulse = 0.16 + this.shredHeat * 0.24 + this.shredFlash * 0.32;
    const redReach = 140 + this.shredHeat * 75 + this.shredFlash * 90;
    const redGrad = ctx.createRadialGradient(
      WORLD_WIDTH - 68,
      WORLD_HEIGHT * 0.5,
      12,
      WORLD_WIDTH - 68,
      WORLD_HEIGHT * 0.5,
      redReach
    );
    redGrad.addColorStop(0, `rgba(230, 57, 70, ${Math.min(0.62, redPulse).toFixed(3)})`);
    redGrad.addColorStop(0.55, `rgba(245, 183, 0, ${(redPulse * 0.45).toFixed(3)})`);
    redGrad.addColorStop(1, 'rgba(230, 57, 70, 0)');
    ctx.fillStyle = redGrad;
    ctx.fillRect(WORLD_WIDTH - redReach - 80, 160, redReach + 80, 680);

    // 3. Overhead industrial warm-white warehouse fluorescent pool
    const lightGrad = ctx.createRadialGradient(
      LIGHT_SOURCE.x,
      LIGHT_SOURCE.y,
      30,
      LIGHT_SOURCE.x,
      LIGHT_SOURCE.y + 120,
      WORLD_HEIGHT * 0.72
    );
    lightGrad.addColorStop(0, 'rgba(255, 250, 232, 0.13)');
    lightGrad.addColorStop(0.6, 'rgba(255, 248, 224, 0.02)');
    lightGrad.addColorStop(1, 'rgba(14, 16, 20, 0.24)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // 4. Fluorescent ballast power-dip flicker during heavy shredder bogdown!
    if (this.lightDipTimer > 0) {
      const flicker = Math.sin(this.elapsed * 95) > -0.2 ? 0.16 : 0.07;
      ctx.fillStyle = `rgba(12, 14, 18, ${flicker})`;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    ctx.restore();
  }

  private renderSwipeTrail(ctx: CanvasRenderingContext2D): void {
    if (this.swipeTrail.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < this.swipeTrail.length; i++) {
      const p0 = this.swipeTrail[i - 1];
      const p1 = this.swipeTrail[i];
      const t = Math.max(0, p1.life / 0.18);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3 + t * 9;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(186, 230, 253, ${t.toFixed(3)})`;
      ctx.lineWidth = 1.5 + t * 5.5;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderPaperGrain(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalAlpha = 0.045;
    ctx.globalCompositeOperation = 'soft-light';
    const pat = ctx.createPattern(this.atlas.paperGrain, 'repeat');
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }
    ctx.restore();
  }

  // =========================================================================
  // POINTER & RAZOR-SWIPE / FLICK INPUT DISAMBIGUATION
  // =========================================================================
  private clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * WORLD_WIDTH,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * WORLD_HEIGHT,
    };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'PLAYING') return;
    this.sound.unlock();
    if (this.activePointerId !== null) return;

    this.activePointerId = e.pointerId;
    this.canvas.setPointerCapture(e.pointerId);
    const pos = this.clientToWorld(e.clientX, e.clientY);
    const pad = e.pointerType === 'touch' ? PHYSICS.touchHitPadding : 6;
    const hit = this.world.findBodyAt(pos.x, pos.y, pad);

    this.pointerDownPos = { x: pos.x, y: pos.y, t: performance.now() };
    this.isSwiping = !hit;

    if (hit) {
      this.world.startGrab(hit, pos.x, pos.y, performance.now());
      this.inspectedBodyUid = hit.uid;
      this.sound.playGrab(hit.mass);

      if (hit.state === 'revealed') {
        if (hit.spec.quirk === 'rubber_chicken') this.sound.playQuirk('rubber_chicken');
        else if (hit.spec.quirk === 'bubble_wrap') this.sound.playQuirk('bubble_wrap');
        else if (hit.spec.quirk === 'cat_heavy_friction') this.sound.playQuirk('cat_heavy_friction');
      }
      this.emitHud();
    } else {
      this.swipeTrail.push({ x: pos.x, y: pos.y, life: 0.18 });
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'PLAYING' || this.activePointerId !== e.pointerId) return;
    const pos = this.clientToWorld(e.clientX, e.clientY);
    const now = performance.now();

    if (this.isSwiping) {
      const prev = this.swipeTrail[this.swipeTrail.length - 1];
      this.swipeTrail.push({ x: pos.x, y: pos.y, life: 0.18 });
      const pad = e.pointerType === 'touch' ? PHYSICS.touchHitPadding : 8;
      const hit = this.world.findBodyAt(pos.x, pos.y, pad);
      if (hit && hit.state === 'sealed') {
        const angle = prev ? Math.atan2(pos.y - prev.y, pos.x - prev.x) : -0.35;
        this.sliceBody(hit, angle);
      }
    } else if (this.world.getGrabbedBody()) {
      this.world.moveGrab(pos.x, pos.y, now);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    const pos = this.clientToWorld(e.clientX, e.clientY);
    const now = performance.now();
    const released = this.world.releaseGrab(now);

    // Quick tap on a sealed box slices it cleanly open!
    if (released && released.state === 'sealed' && this.pointerDownPos) {
      const dist = Math.hypot(pos.x - this.pointerDownPos.x, pos.y - this.pointerDownPos.y);
      const elapsedMs = now - this.pointerDownPos.t;
      if (dist < 22 && elapsedMs < 240) {
        this.sliceBody(released, -0.35);
      }
    }

    this.activePointerId = null;
    this.pointerDownPos = null;
    this.isSwiping = false;
  };

  private handleWindowBlur = (): void => {
    this.world.releaseGrab(performance.now());
    this.activePointerId = null;
    this.isSwiping = false;
  };

  private bindInputEvents(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  private unbindInputEvents(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('blur', this.handleWindowBlur);
  }

  private getInspectedInfo(): ActiveInspectionInfo | null {
    let target: DeskBody | undefined;
    if (this.inspectedBodyUid !== null) {
      target = this.world.bodies.find((b) => b.uid === this.inspectedBodyUid);
    }
    if (!target) {
      target =
        this.world.bodies.find((b) => b.state === 'revealed') ??
        this.world.bodies.find((b) => b.xrayScanned);
    }
    if (!target) return null;
    return {
      itemId: target.spec.id,
      name: target.state === 'revealed' || target.xrayScanned ? target.spec.name : 'Sealed Mystery Parcel',
      customerName: target.customCustomerName ?? target.spec.customerName,
      excuse: target.customExcuse ?? target.spec.excuse,
      category: target.spec.category,
      verdict: target.spec.verdict,
      value: target.spec.value,
      mass: target.spec.mass,
      revealed: target.state === 'revealed',
      xrayScanned: target.xrayScanned,
    };
  }

  private emitHud(): void {
    // Keep dynamic studio BGM in sync with game phase and combo energy
    const bgmMode =
      this.phase === 'PLAYING'
        ? 'playing'
        : this.phase === 'TITLE_MENU'
          ? 'idle'
          : 'ducked';
    this.sound.setBgmMode(bgmMode, this.combo);

    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      dailyLabel: this.dailyLabel,
      shiftNumber: this.save.shiftNumber,
      cash: this.save.cash,
      shiftEarnings: this.shiftEarnings,
      quota: this.quota,
      combo: this.combo,
      maxCombo: this.maxCombo,
      timeRemaining: this.timeRemaining,
      strikes: this.strikes,
      maxStrikes: MAX_STRIKES,
      shredHeat: this.shredHeat,
      activeItem: this.getInspectedInfo(),
      pendingVip: this.pendingVip,
      receipt: this.receipt,
      save: this.save,
      muted: this.save.muted,
      bgmMuted: this.save.bgmMuted,
      lastStampAction: this.lastStampAction,
      tutorialStep: this.tutorialStep,
    });
  }
}
