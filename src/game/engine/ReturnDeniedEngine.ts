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
import { getCorporateRank } from '../../data/corporateLadder';
import {
  ITEM_BY_ID,
  LEGIT_ITEMS,
  SCAM_ITEMS,
  SEALED_BOX_IDS,
  type ReturnItemSpec,
} from '../../data/itemCatalog';
import {
  type ShiftPerkId,
  type ShiftPerkSpec,
  draftThreePerks,
} from '../../data/shiftPerks';
import { UPGRADES_CATALOG, getUpgradeCost } from '../../data/upgradesCatalog';
import { VIP_DILEMMAS, type VipDilemma } from '../../data/vipDilemmas';
import { type DeskBody, type ItemRarity, RigidBodyWorld } from '../physics/rigidBodyWorld';
import { type ActiveBribeOffer, BribeEventController } from '../systems/bribeEventController';
import { FrenzyDirector } from '../systems/frenzyDirector';
import { QuestTracker, type ShiftQuest } from '../systems/questTracker';
import { VfxManager } from '../vfx/vfxManager';

export type GameMode = 'career' | 'daily';

export type GamePhase =
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'VIP_DILEMMA'
  | 'PERK_DRAFT'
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
  frenzyGauge: number;
  frenzyActive: boolean;
  frenzyTimeRemaining: number;
  activePerks: Partial<Record<ShiftPerkId, number>>;
  perkDraftOptions: ShiftPerkSpec[];
  activeBribe: ActiveBribeOffer | null;
  shredderLocked: boolean;
  shredderLockRemaining: number;
  quests: ShiftQuest[];
  inTheZone: boolean;
  overflowTimer: number;
  bellHeat: number;
  corporateRankLevel: number;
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

  // Compulsion engine directors & states
  private frenzy = new FrenzyDirector();
  private bribeCtrl = new BribeEventController();
  private questTracker = new QuestTracker();
  private activePerks: Partial<Record<ShiftPerkId, number>> = {};
  private perkDraftOptions: ShiftPerkSpec[] = [];
  private nextPerkDraftTime = 56;
  private shadyInsuranceUsed = false;

  // Multi-slice, Bell spam, Overflow Desk Phone & Trophy shelf bounce
  private recentSlices: number[] = [];
  private bellTapTimes: number[] = [];
  private bellHeat = 0;
  private overflowTimer = 0;
  private phoneRingCooldown = 0;
  private sweepBarX = -120;
  private trophyBounce: Record<string, number> = {};
  private dollEyeFlashTimer = 0;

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

    // Reset Compulsion Engine systems for a fresh shift
    this.frenzy.reset();
    this.bribeCtrl.reset(mode === 'daily' ? 42 : 48);
    this.questTracker.resetForShift(() => this.rng.next());
    this.activePerks = {};
    this.perkDraftOptions = [];
    this.nextPerkDraftTime = mode === 'daily' ? DAILY_RUSH_SECONDS * 0.5 : 32;
    this.shadyInsuranceUsed = false;
    this.recentSlices = [];
    this.bellTapTimes = [];
    this.bellHeat = 0;
    this.overflowTimer = 0;
    this.sweepBarX = -120;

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
    if (this.phase !== 'PLAYING') return;

    const now = this.elapsed;
    this.bellTapTimes.push(now);
    this.bellTapTimes = this.bellTapTimes.filter((t) => now - t <= 3.5);
    this.bellHeat = Math.min(1, this.bellTapTimes.length / 5);

    if (this.bellTapTimes.length >= 5) {
      // Impatient Brass Bell Spam! Rapid-fire 3-box wave!
      this.bellTapTimes = [];
      this.bellHeat = 1;
      for (let i = 0; i < 3; i++) {
        if (this.world.bodies.length < 10) {
          this.spawnNextParcel(false);
        }
      }
      this.shakeAmp = Math.max(this.shakeAmp, 10);
      this.vfx.spawnCallout('ALRIGHT, ALRIGHT, CALM DOWN!', WORLD_WIDTH * 0.5, 290, PALETTE.shredRed, {
        subtext: 'TRIPLE RUSH DROP!',
        starburst: true,
        fontSize: 24,
      });
      this.emitHud();
      return;
    }

    if (this.world.bodies.length < 9) {
      this.spawnNextParcel(false);
      // Instant +$10 Rush Tip
      this.shiftEarnings += 10;
      this.save = { ...this.save, cash: this.save.cash + 10 };
      persistSaveData(this.save);
      this.vfx.spawnCallout('+$10 RUSH TIP', WORLD_WIDTH * 0.5, 286, PALETTE.hazardYellow, {
        fontSize: 22,
      });
      this.emitHud();
    }
  }

  pickShiftPerk(perkId: ShiftPerkId): void {
    if (this.phase !== 'PERK_DRAFT') return;
    this.sound.unlock();
    this.sound.playStickyNoteSlap();
    this.activePerks = {
      ...this.activePerks,
      [perkId]: (this.activePerks[perkId] ?? 0) + 1,
    };
    const chosen = this.perkDraftOptions.find((p) => p.id === perkId);
    this.perkDraftOptions = [];
    this.phase = 'PLAYING';
    if (chosen) {
      this.vfx.spawnCallout(chosen.shortTag, WORLD_WIDTH * 0.5, 430, PALETTE.hazardYellow, {
        subtext: `${chosen.name.toUpperCase()} ACTIVE!`,
        starburst: true,
        fontSize: 30,
      });
    }
    this.emitHud();
  }

  acceptActiveBribe(): void {
    const offer = this.bribeCtrl.activeOffer;
    if (!offer || this.phase !== 'PLAYING') return;
    const crate = this.world.bodies.find((b) => b.uid === offer.bodyUid);
    this.sound.unlock();
    this.sound.playStampSlam('refund');
    const amount = this.bribeCtrl.acceptDirtyCash();
    if (crate) {
      crate.isBribeCrate = false;
      crate.state = 'refunding';
      crate.vx = 0;
      crate.vy = 0;
      // Mark special so handleCompleteRefund knows it was an accepted bribe
      crate.customExcuse = '__BRIBE_ACCEPTED__';
      this.handleEnterRefund(crate);
    }
    this.shiftEarnings += amount;
    this.save = { ...this.save, cash: this.save.cash + amount };
    persistSaveData(this.save);
    this.vfx.spawnCoinFountain(WORLD_WIDTH * 0.5, 460, 14);
    this.vfx.spawnCallout(`+$${amount} DIRTY CASH`, WORLD_WIDTH * 0.5, 410, PALETTE.hazardYellow, {
      subtext: 'POCKETED UNDER THE TABLE...',
      starburst: true,
      fontSize: 30,
    });
    this.emitHud();
  }

  sliceActiveBribe(): void {
    const offer = this.bribeCtrl.activeOffer;
    if (!offer || this.phase !== 'PLAYING') return;
    const crate = this.world.bodies.find((b) => b.uid === offer.bodyUid);
    if (crate && crate.state === 'sealed') {
      this.sliceBody(crate, -0.4);
    } else {
      this.bribeCtrl.dismissOffer();
      this.emitHud();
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
    const hushLevel = this.activePerks.vip_hush_money ?? 0;
    const hushBonus = choice === 'shred' && hushLevel > 0 ? 150 * hushLevel : 0;
    const totalVip = reward + hushBonus;
    this.shiftEarnings += totalVip;
    this.itemsProcessed += 1;
    this.vipVerdicts += 1;
    if (choice === 'refund') {
      this.legitRefunded += 1;
      this.sound.playPentatonicPayout(this.combo + 2, 1);
      this.refundFlash = 1;
    } else {
      this.scamsShredded += 1;
      this.sound.playShredCrunch(4.5, false);
      this.shredFlash = 1;
      if (hushBonus > 0) {
        this.vfx.spawnCoinFountain(WORLD_WIDTH * 0.5, 520, 12);
      }
    }

    this.save = {
      ...this.save,
      cash: this.save.cash + totalVip,
      totalProcessed: this.save.totalProcessed + 1,
      lifetimeShreddedValue:
        this.save.lifetimeShreddedValue + (choice === 'shred' ? totalVip : 0),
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
      delta: totalVip,
    });
    if (this.highlights.length > 6) this.highlights.pop();

    this.vfx.spawnCallout(
      `+$${totalVip}`,
      WORLD_WIDTH * 0.5,
      460,
      choice === 'refund' ? PALETTE.refundGreen : PALETTE.hazardYellow,
      {
        subtext: hushBonus > 0 ? `VIP + $${hushBonus} HUSH MONEY!` : 'VIP VERDICT',
        starburst: true,
        fontSize: 34,
      }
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

    // Decay screen flashes, camera shake, bell heat, trophy bounces & sweep bar
    this.refundFlash = Math.max(0, this.refundFlash - dt * 3.5);
    this.shredFlash = Math.max(0, this.shredFlash - dt * 3.0);
    this.lightDipTimer = Math.max(0, this.lightDipTimer - dt);
    this.bogdownTimer = Math.max(0, this.bogdownTimer - dt);
    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 32);
    this.springAnim = Math.max(0, this.springAnim - dt * 4.5);
    this.bellHeat = Math.max(0, this.bellHeat - dt * 0.28);
    this.dollEyeFlashTimer = Math.max(0, this.dollEyeFlashTimer - dt);
    if (this.sweepBarX > -100) {
      this.sweepBarX += dt * 1150;
      if (this.sweepBarX > WORLD_WIDTH + 90) this.sweepBarX = -120;
    }
    for (const key of Object.keys(this.trophyBounce)) {
      this.trophyBounce[key] = Math.max(0, this.trophyBounce[key] - dt * 3.4);
      if (this.trophyBounce[key] <= 0) delete this.trophyBounce[key];
    }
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

    // Pause simulation during modal overlays (except ambient dust motes!)
    if (
      this.phase === 'PAUSED' ||
      this.phase === 'VIP_DILEMMA' ||
      this.phase === 'PERK_DRAFT' ||
      this.phase === 'SHIFT_RECEIPT'
    ) {
      this.vfx.update(dt * 0.35, WORLD_WIDTH, WORLD_HEIGHT, 0);
      return;
    }

    // Brief 25-75ms hitstop freeze on heavy / jackpot impacts
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.vfx.update(dt * 0.25, WORLD_WIDTH, WORLD_HEIGHT, this.shredHeat);
      return;
    }

    const turboLvl = this.mode === 'daily' ? 1 : this.save.upgrades.turbo_belt;
    const shredLvl = this.mode === 'daily' ? 1 : this.save.upgrades.shredder_overdrive;
    const frenzySpeedBoost = this.frenzy.active ? 2.6 : 1;
    const conveyorSpeed =
      PHYSICS.baseConveyorSpeed *
      (1 + turboLvl * 0.16) *
      (this.phase === 'PLAYING' ? 1 + (this.save.shiftNumber - 1) * 0.05 : 0.9) *
      frenzySpeedBoost;
    const shredderSpeedMult =
      (this.bogdownTimer > 0 && shredLvl < 2 && !this.frenzy.active ? 0.36 : 1) *
      (1 + shredLvl * 0.25) *
      (this.frenzy.active ? 1.65 : 1);

    this.beltOffset = (this.beltOffset + conveyorSpeed * dt) % 36;
    this.teethPhase +=
      dt *
      (this.bribeCtrl.isShredderLocked()
        ? 0
        : this.bogdownTimer > 0 && shredLvl < 2 && !this.frenzy.active
          ? 2.4
          : (8.5 + shredLvl * 2.5) * (this.frenzy.active ? 1.8 : 1));
    this.shredHeat = Math.max(this.frenzy.gauge / 100, this.shredHeat - dt * 0.14);

    // Fixed-timestep 120Hz rigid-body physics accumulator
    this.physicsAccum += dt;
    let substeps = 0;
    const stepOpts = {
      conveyorSpeed,
      shredderSpeedMult,
      shredderVortexLevel: this.activePerks.shredder_vortex ?? 0,
      pinballActive: (this.activePerks.pinball_loss_prevention ?? 0) > 0,
      shredderLocked: this.bribeCtrl.isShredderLocked(),
      frenzyActive: this.frenzy.active,
    };
    while (this.physicsAccum >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      this.world.step(FIXED_DT, stepOpts, {
        onCollision: (a, b, impactSpeed) => this.handleCollision(a, b, impactSpeed),
        onWallBounce: (body, impactSpeed, wall) => this.handleWallBounce(body, impactSpeed, wall),
        onEnterShredder: (body) => this.handleEnterShredder(body),
        onEnterRefund: (body) => this.handleEnterRefund(body),
        onCompleteShred: (body) => this.handleCompleteShred(body),
        onCompleteRefund: (body) => this.handleCompleteRefund(body),
        onQuirkTick: (body) => this.handleQuirkTick(body),
      });
      this.physicsAccum -= FIXED_DT;
      substeps++;
    }

    // Explosive Alarm Clocks (Perk #8 or Chaos Trap fuse)
    if (this.phase === 'PLAYING') {
      const explosiveLvl = this.activePerks.explosive_alarm_clocks ?? 0;
      const toDetonate: DeskBody[] = [];
      for (const b of this.world.bodies) {
        if (b.state !== 'revealed' || b.spec.id !== 'alarm_clock') continue;
        if (b.alarmFuse < 0 && explosiveLvl > 0) {
          b.alarmFuse = 3.0;
        }
        if (b.alarmFuse > 0) {
          b.alarmFuse -= dt;
          if (b.alarmFuse <= 0) {
            toDetonate.push(b);
          }
        }
      }
      for (const clockBody of toDetonate) {
        this.detonateAlarmClock(clockBody);
      }
    }

    // Contraptions (active in Playing + subtle demo in Title Attract Mode!)
    this.updateContraptions(dt);

    // VFX & ambient dust motes
    this.vfx.update(dt, WORLD_WIDTH, WORLD_HEIGHT, this.shredHeat);

    // Spawner, Frenzy, Bribes, Overflow Phone & Shift Timer
    if (this.phase === 'TITLE_MENU') {
      this.updateAttractMode(dt);
    } else if (this.phase === 'PLAYING') {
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

        // 1. Black Friday Frenzy gauge tick & 12s finisher
        const unsortedBodies = this.world.bodies.filter(
          (b) => b.state === 'sealed' || b.state === 'revealed'
        );
        const frenzyRes = this.frenzy.update(dt);
        if (frenzyRes.finished) {
          this.triggerFrenzyFinisher(frenzyRes.finishedPayout);
        }

        // 2. Shady Bribe Envelope & Surprise Audit tick
        const bribeTick = this.bribeCtrl.update(dt, () => this.rng.next());
        if (
          bribeTick.shouldSpawnBribe &&
          !this.frenzy.active &&
          this.timeRemaining > 14 &&
          this.world.bodies.length < 7
        ) {
          this.spawnBribeCrate();
        }
        if (bribeTick.audit.auditResolved && bribeTick.audit.caught) {
          if (bribeTick.audit.penalty > 0) {
            this.shiftEarnings = Math.max(0, this.shiftEarnings - bribeTick.audit.penalty);
            this.save = {
              ...this.save,
              cash: Math.max(0, this.save.cash - bribeTick.audit.penalty),
            };
            persistSaveData(this.save);
          }
          this.sound.playWrongBuzzer();
          this.sound.playDeskPhoneRing();
          this.shakeAmp = Math.max(this.shakeAmp, 11);
          this.vfx.spawnCallout('SURPRISE AUDIT!', WORLD_WIDTH * 0.5, 360, PALETTE.shredRed, {
            subtext: `FINED -$${bribeTick.audit.penalty} · SHREDDER LOCKED 4s!`,
            starburst: true,
            fontSize: 30,
          });
          this.emitHud();
        }

        // 3. Near-Miss Adrenaline: Conveyor Overflow Desk Phone (7+ unsorted items)
        if (unsortedBodies.length >= 7 && !this.frenzy.active) {
          this.overflowTimer += dt;
          this.phoneRingCooldown -= dt;
          if (this.phoneRingCooldown <= 0) {
            this.sound.playDeskPhoneRing();
            this.phoneRingCooldown = 0.85;
          }
          if (this.overflowTimer >= 3.5) {
            this.triggerOverflowSweep();
          }
        } else if (this.overflowTimer > 0) {
          if (unsortedBodies.length < 5) {
            // Clutch Save if player cleared the belt with < 1.0s left on the phone!
            if (this.overflowTimer >= 2.5) {
              this.hitstopTimer = 0.025;
              this.shiftEarnings += 250;
              this.save = { ...this.save, cash: this.save.cash + 250 };
              persistSaveData(this.save);
              this.addFrenzyHeat(25);
              this.recordQuest('clutch_save', 1);
              this.sound.playPentatonicPayout(9, 2);
              this.vfx.spawnCoinFountain(WORLD_WIDTH * 0.5, 320, 14);
              this.vfx.spawnCallout('CLUTCH SAVE! +$250', WORLD_WIDTH * 0.5, 300, PALETTE.hazardYellow, {
                subtext: '+25% FRENZY HEAT!',
                starburst: true,
                fontSize: 32,
              });
            }
            this.overflowTimer = 0;
            this.phoneRingCooldown = 0;
          } else {
            this.overflowTimer = Math.max(0, this.overflowTimer - dt * 0.6);
          }
        }

        // 4. Mid-shift 3-Sticky-Note Roguelite Perk Draft
        if (
          this.timeRemaining <= this.nextPerkDraftTime &&
          this.timeRemaining > 18 &&
          !this.pendingVip &&
          !this.bribeCtrl.activeOffer &&
          !this.frenzy.active
        ) {
          this.triggerPerkDraft();
          return;
        }

        // 5. VIP dilemma mid-shift
        if (
          this.timeRemaining <= this.nextVipTime &&
          this.timeRemaining > 12 &&
          !this.pendingVip &&
          !this.bribeCtrl.activeOffer &&
          !this.frenzy.active
        ) {
          this.triggerVipDilemma();
          return;
        }

        // 6. Dynamic parcel spawn cadence (faster + golden scams during Frenzy!)
        this.spawnTimer -= dt;
        const maxActive = this.frenzy.active
          ? 10
          : Math.min(8, 5 + Math.floor(this.save.shiftNumber / 2));
        if (this.spawnTimer <= 0 && this.world.bodies.length < maxActive) {
          this.spawnNextParcel(false);
          const baseInterval = this.frenzy.active
            ? 0.52
            : Math.max(1.3, 2.7 - (this.save.shiftNumber - 1) * 0.14 - turboLvl * 0.15);
          this.spawnTimer = baseInterval * this.rng.range(0.82, 1.12);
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

  private rollItemRarity(): ItemRarity {
    const feverLvl = this.activePerks.golden_tape_fever ?? 0;
    const goldChance = 0.03 + feverLvl * 0.06;
    const foilChance = 0.09 + feverLvl * 0.19;
    const r = this.rng.next();
    if (r < goldChance) return 'solid_gold';
    if (r < goldChance + foilChance) return 'cursed_foil';
    return 'standard';
  }

  private spawnBribeCrate(): void {
    const spec = this.rng.pick(SCAM_ITEMS);
    const y = ZONES.conveyor.y + ZONES.conveyor.h * 0.5;
    const body = this.world.spawnPackage('box_duct_tape', spec, ZONES.conveyor.x + 165, y, {
      revealed: false,
      isBribeCrate: true,
      rarity: 'cursed_foil',
      customCustomerName: 'Shady Courier',
      customExcuse: '"Do NOT open this. Sign it & pocket $400."',
    });
    body.vx = 18;
    body.vy = 0;
    this.bribeCtrl.openOffer(body.uid, () => this.rng.next());
    this.sound.playStickyNoteSlap();
    this.vfx.spawnCallout('SHADY BRIBE!', body.x, body.y - 46, PALETTE.hazardYellow, {
      subtext: 'TAKE $400 OR SLICE OPEN!',
      starburst: true,
      fontSize: 26,
    });
    this.emitHud();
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
    for (const b of this.world.bodies) {
      if (b.state === 'sealed' && b.x > 295) {
        this.world.revealBody(b, this.elapsed);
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
    let rarity: ItemRarity = this.rollItemRarity();

    if (this.pendingCustomReturn) {
      const custom = this.pendingCustomReturn;
      this.pendingCustomReturn = null;
      spec = ITEM_BY_ID[custom.itemId] ?? this.rng.pick(SCAM_ITEMS);
      customCustomerName = custom.customerName;
      customExcuse = custom.excuse;
    } else if (this.frenzy.active) {
      // Black Friday Frenzy: rapid Golden-Taped Scams & Pinball Raccoons!
      spec =
        this.rng.next() < 0.25
          ? ITEM_BY_ID.live_raccoon ?? this.rng.pick(SCAM_ITEMS)
          : this.rng.pick(SCAM_ITEMS);
      rarity = this.rng.next() < 0.22 ? 'solid_gold' : 'cursed_foil';
    } else if (firstOfShift) {
      spec = this.rng.pick(SCAM_ITEMS);
    } else {
      const isLegit = this.rng.next() < 0.38;
      spec = isLegit ? this.rng.pick(LEGIT_ITEMS) : this.rng.pick(SCAM_ITEMS);
    }

    const boxId =
      spec.mass >= 5 || this.frenzy.active
        ? 'box_duct_tape'
        : spec.material === 'glass' || spec.material === 'ceramic'
          ? 'box_fragile'
          : this.rng.pick(SEALED_BOX_IDS);

    const y = ZONES.conveyor.y + 42 + this.rng.range(0, ZONES.conveyor.h - 84);
    const body = this.world.spawnPackage(boxId, spec, ZONES.conveyor.x + 26, y, {
      revealed: false,
      rarity,
      customCustomerName,
      customExcuse,
    });
    body.vx = this.frenzy.active ? 190 : 95;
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

  private sliceBody(body: DeskBody, sliceAngle: number, isChainArc = false): void {
    if (body.state !== 'sealed') return;
    const wasBribe = body.isBribeCrate;
    const wasDuctTape = body.boxSpriteId === 'box_duct_tape';

    this.world.revealBody(body, this.elapsed);
    this.inspectedBodyUid = body.uid;
    this.sound.playTapeSlice();
    this.vfx.spawnBoxSliceBurst(body.x, body.y, sliceAngle);
    this.shakeAmp = Math.max(this.shakeAmp, 5);

    // Track multi-slice bursts within 0.65s
    this.recentSlices.push(this.elapsed);
    this.recentSlices = this.recentSlices.filter((t) => this.elapsed - t <= 0.65);
    if (this.recentSlices.length >= 2) {
      this.addFrenzyHeat(15);
      this.recordQuest('multi_slice', 1);
      if (this.recentSlices.length === 2) {
        this.vfx.spawnCallout('MULTI-SLICE!', body.x, body.y - 48, '#38BDF8', {
          subtext: '+15% FRENZY HEAT',
          fontSize: 24,
        });
      }
    }

    // Shady Bribe Crate sliced open anyway! 50% Jackpot Contraband vs 50% Chaos Trap
    if (wasBribe) {
      this.bribeCtrl.dismissOffer();
      if (this.rng.next() < 0.5) {
        body.spec = ITEM_BY_ID.diamond_ring ?? LEGIT_ITEMS[0];
        body.rarity = 'solid_gold';
        this.sound.playGoldFanfare();
        this.vfx.spawnCoinFountain(body.x, body.y, 18);
        this.vfx.spawnCallout('JACKPOT CONTRABAND!', body.x, body.y - 42, PALETTE.hazardYellow, {
          subtext: 'SOLID GOLD $1,200 VALUE!',
          starburst: true,
          fontSize: 28,
        });
      } else {
        // Chaos Trap: 2 panicked Raccoons + 1 Alarm Clock!
        body.spec = ITEM_BY_ID.alarm_clock ?? SCAM_ITEMS[0];
        body.alarmFuse = 3.0;
        const raccoon = ITEM_BY_ID.live_raccoon ?? SCAM_ITEMS[0];
        for (let i = 0; i < 2; i++) {
          const r = this.world.spawnPackage('box_duct_tape', raccoon, body.x + (i === 0 ? -36 : 36), body.y + 18, {
            revealed: true,
          });
          r.revealedAt = this.elapsed;
          r.vx = (i === 0 ? -1 : 1) * 260;
          r.vy = -120;
        }
        this.sound.playQuirk('raccoon_scamper');
        this.vfx.spawnCallout('CHAOS TRAP!', body.x, body.y - 42, PALETTE.shredRed, {
          subtext: '2 RACCOONS + ALARM CLOCK!',
          starburst: true,
          fontSize: 28,
        });
      }
    } else {
      // Rarity unboxing audio & permanent Gold Collection unlock
      if (body.rarity === 'solid_gold') {
        this.sound.playGoldFanfare();
        this.vfx.spawnCoinFountain(body.x, body.y, 10);
        this.vfx.spawnCallout('SOLID GOLD LEGEND!', body.x, body.y - 46, PALETTE.hazardYellow, {
          subtext: '6.0x PAYOUT!',
          starburst: true,
          fontSize: 26,
        });
        if (!this.save.goldCollection.includes(body.spec.id)) {
          this.save = {
            ...this.save,
            goldCollection: [...this.save.goldCollection, body.spec.id],
          };
          persistSaveData(this.save);
        }
      } else if (body.rarity === 'cursed_foil') {
        this.sound.playCursedHum();
        this.vfx.spawnCallout('CURSED FOIL!', body.x, body.y - 44, '#C084FC', {
          subtext: '2.5x SHRED BOUNTY',
          fontSize: 23,
        });
      }
    }

    // Perk #3: DOUBLE-STUFFED SCAMS (duct-taped boxes burst into 2 scams!)
    if (
      !wasBribe &&
      wasDuctTape &&
      body.spec.verdict === 'shred' &&
      (this.activePerks.double_stuffed_scams ?? 0) > 0 &&
      this.world.bodies.length < 11
    ) {
      const bonusSpec = this.rng.pick(SCAM_ITEMS);
      const clone = this.world.spawnPackage('box_duct_tape', bonusSpec, body.x + 28, body.y + 12, {
        revealed: true,
        rarity: this.rollItemRarity(),
      });
      clone.revealedAt = this.elapsed;
      clone.vx = 180;
      clone.vy = -85;
      clone.zVel = 2.1;
      this.vfx.spawnCallout('DOUBLE-STUFFED!', body.x, body.y - 26, '#F472B6', { fontSize: 22 });
    }

    // Perk #2: CHAIN-LIGHTNING BOX CUTTER (or Black Friday Frenzy auto-chain!)
    const chainLvl = this.activePerks.chain_lightning_cutter ?? 0;
    if (!isChainArc && (chainLvl > 0 || this.frenzy.active)) {
      const maxRange = chainLvl > 0 ? 140 : 110;
      const maxTargets = chainLvl > 0 ? Math.min(4, chainLvl * 2) : 2;
      const nearby = this.world.bodies
        .filter(
          (other) =>
            other.uid !== body.uid &&
            other.state === 'sealed' &&
            Math.hypot(other.x - body.x, other.y - body.y) <= maxRange
        )
        .slice(0, maxTargets);
      if (nearby.length > 0) {
        this.sound.playChainLightning();
        for (const target of nearby) {
          this.vfx.spawnLightningArc(body.x, body.y, target.x, target.y, '#38BDF8');
          this.sliceBody(target, sliceAngle, true);
        }
      }
    }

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

  private detonateAlarmClock(clockBody: DeskBody): void {
    const idx = this.world.bodies.indexOf(clockBody);
    if (idx !== -1) this.world.bodies.splice(idx, 1);
    this.sound.playFrenzyBassDrop();
    this.shakeAmp = Math.max(this.shakeAmp, 14);
    this.vfx.spawnShredBurst(clockBody.x, clockBody.y, true, true);
    this.vfx.spawnCallout('ALARM BLAST x2!', clockBody.x, clockBody.y - 24, PALETTE.hazardYellow, {
      starburst: true,
      fontSize: 32,
    });

    const openScams = this.world.bodies.filter(
      (b) => b.state === 'revealed' && b.spec.verdict === 'shred'
    );
    for (const scam of openScams) {
      this.vfx.spawnLightningArc(clockBody.x, clockBody.y, scam.x, scam.y, PALETTE.hazardYellow);
      const sIdx = this.world.bodies.indexOf(scam);
      if (sIdx !== -1) this.world.bodies.splice(sIdx, 1);
      this.awardPayout(scam, 'shred', 2.0, 'ALARM BLAST');
    }
    this.emitHud();
  }

  private handleWallBounce(
    body: DeskBody,
    impactSpeed: number,
    wall: 'top' | 'bottom' | 'left' | 'right'
  ): void {
    if (this.phase !== 'PLAYING') return;
    this.sound.playImpact(body.spec.material, impactSpeed, body.mass);

    // Accidental fading ink smudges when items slam near bottom counter stamp rest area
    if (wall === 'bottom') {
      if (body.x < WORLD_WIDTH * 0.42) {
        this.vfx.spawnInkSmudge(body.x, body.y + 8, PALETTE.refundGreen);
      } else if (body.x > WORLD_WIDTH * 0.58) {
        this.vfx.spawnInkSmudge(body.x, body.y + 8, PALETTE.shredRed);
      }
    }

    // Perk #1: PINBALL LOSS PREVENTION — live critters pay +$35 gold coins on every wall ricochet!
    const pinballLvl = this.activePerks.pinball_loss_prevention ?? 0;
    if (
      pinballLvl > 0 &&
      body.state === 'revealed' &&
      (body.spec.quirk === 'raccoon_scamper' ||
        body.spec.quirk === 'frog_hop' ||
        body.spec.quirk === 'hopping_teeth')
    ) {
      const bonus = 35 * pinballLvl;
      this.shiftEarnings += bonus;
      this.save = { ...this.save, cash: this.save.cash + bonus };
      persistSaveData(this.save);
      this.sound.playBankShotPing();
      this.vfx.spawnCoinFountain(body.x, body.y, 6);
      this.vfx.spawnCallout(`+$${bonus} PINBALL!`, body.x, body.y - 20, PALETTE.hazardYellow, {
        fontSize: 22,
      });
    } else if (body.wasThrown && impactSpeed > 150) {
      this.sound.playBankShotPing();
    }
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
    if (heavy && overdrive < 2 && !this.frenzy.active) {
      this.bogdownTimer = 0.65;
      this.lightDipTimer = 0.22;
    }
    this.hitstopTimer = heavy && !this.frenzy.active ? 0.065 : 0.032;
    this.shakeAmp = Math.max(this.shakeAmp, heavy ? 13 : 7);
    this.shredFlash = 1;

    if (this.phase === 'PLAYING') {
      this.sound.playShredCrunch(body.mass, heavy && overdrive < 2 && !this.frenzy.active);
    }
    const xrayOvercharged = body.xrayScanned && (this.activePerks.xray_overcharge ?? 0) > 0;
    this.vfx.spawnShredBurst(
      body.x,
      body.y,
      heavy,
      body.spec.quirk === 'coins_burst' || body.rarity === 'solid_gold',
      xrayOvercharged
    );

    // Perk #7: MAGNETIC OVERLOAD radial shockwave blasts lightweight scams straight right!
    if ((this.activePerks.magnetic_overload ?? 0) > 0 && body.spec.magnetic) {
      this.sound.playChainLightning();
      for (const other of this.world.bodies) {
        if (other.uid === body.uid || other.state !== 'revealed') continue;
        if (other.spec.verdict === 'shred' && other.mass < 5.0) {
          other.vx += 720;
          other.vy += (WORLD_HEIGHT * 0.5 - other.y) * 0.9;
          this.vfx.spawnLightningArc(body.x, body.y, other.x, other.y, PALETTE.hazardYellow);
        }
      }
    }
  }

  private handleEnterRefund(body: DeskBody): void {
    this.refundFlash = 1;
    this.vfx.spawnRefundBurst(body.x, body.y);
  }

  private addFrenzyHeat(pct: number): void {
    const triggered = this.frenzy.addHeat(pct);
    this.shredHeat = Math.max(this.shredHeat, this.frenzy.gauge / 100);
    if (triggered) {
      this.sound.playFrenzySiren();
      this.shakeAmp = Math.max(this.shakeAmp, 14);
      this.vfx.spawnCallout('BLACK FRIDAY FRENZY!', WORLD_WIDTH * 0.5, 360, PALETTE.hazardYellow, {
        subtext: '3.0x PAYOUTS · CHAIN SLICE · 12 SECONDS!',
        starburst: true,
        fontSize: 36,
        chromatic: true,
        maxLife: 1.4,
      });
      this.recordQuest('frenzy_trigger', 1);
      this.emitHud();
    }
  }

  private triggerFrenzyFinisher(frenzyPayout: number): void {
    this.sound.playFrenzyBassDrop();
    this.hitstopTimer = 0.06;
    this.shakeAmp = 18;
    let bonusTotal = frenzyPayout;

    // Launch every remaining box on the belt straight into the shredder in one explosion!
    const remaining = this.world.bodies.filter(
      (b) => b.state === 'sealed' || b.state === 'revealed'
    );
    for (const b of remaining) {
      this.vfx.spawnShredBurst(b.x, b.y, true, true);
      const val = Math.round(b.spec.value * 3);
      bonusTotal += val;
      this.shiftEarnings += val;
      this.save = {
        ...this.save,
        cash: this.save.cash + val,
        lifetimeShreddedValue: this.save.lifetimeShreddedValue + val,
      };
    }
    this.world.clear();
    persistSaveData(this.save);
    this.vfx.spawnCoinFountain(WORLD_WIDTH * 0.5, 480, 26);
    this.vfx.spawnCallout(
      `FRENZY PAYOUT: +$${bonusTotal.toLocaleString()}`,
      WORLD_WIDTH * 0.5,
      440,
      PALETTE.hazardYellow,
      {
        subtext: 'DESK VAPORIZED!',
        starburst: true,
        fontSize: 36,
        chromatic: true,
        maxLife: 1.8,
      }
    );
    this.emitHud();
  }

  private triggerOverflowSweep(): void {
    this.overflowTimer = 0;
    this.sweepBarX = -20;
    this.sound.playManagerGarble();
    const dock = Math.round(this.shiftEarnings * 0.15);
    this.shiftEarnings = Math.max(0, this.shiftEarnings - dock);
    this.shakeAmp = Math.max(this.shakeAmp, 12);
    // Clear excess oldest items so play flows cleanly without soft-locking
    while (this.world.bodies.length > 3) {
      const removed = this.world.bodies.shift();
      if (removed) {
        this.vfx.spawnDustPuff(removed.x, removed.y, ['#9CA3AF', PALETTE.cardboard], 5);
      }
    }
    this.vfx.spawnCallout('OVERFLOW SWEEP!', WORLD_WIDTH * 0.5, 340, PALETTE.shredRed, {
      subtext: dock > 0 ? `MANAGER DOCKED -$${dock}` : 'DESK CLEARED!',
      starburst: true,
      fontSize: 30,
    });
    this.emitHud();
  }

  private triggerPerkDraft(): void {
    this.nextPerkDraftTime = Math.max(0, this.nextPerkDraftTime - 60);
    if (this.nextPerkDraftTime <= 15) this.nextPerkDraftTime = -999;
    this.perkDraftOptions = draftThreePerks(() => this.rng.next());
    this.phase = 'PERK_DRAFT';
    this.sound.playStickyNoteSlap();
    this.emitHud();
  }

  private recordQuest(kind: Parameters<QuestTracker['record']>[0], amount: number, isAbsolute = false): void {
    const completed = this.questTracker.record(kind, amount, this.elapsed, isAbsolute);
    for (const q of completed) {
      this.shiftEarnings += q.reward;
      this.save = { ...this.save, cash: this.save.cash + q.reward };
      persistSaveData(this.save);
      this.sound.playQuestScratch();
      this.vfx.spawnCoinFountain(WORLD_WIDTH * 0.5, 240, 10);
      this.vfx.spawnCallout(`QUEST DONE! +$${q.reward}`, WORLD_WIDTH * 0.5, 220, PALETTE.refundGlow, {
        subtext: q.label.toUpperCase(),
        starburst: true,
        fontSize: 26,
      });
    }
  }

  /**
   * 4-Stage Balatro-style Multiplicative Scoring Cascade:
   * TOTAL = (Base Value + Speed Bonus) * Streak Mult * Shredder Heat * Badge Synergy
   */
  private awardPayout(
    body: DeskBody,
    action: 'refund' | 'shred',
    extraMult = 1,
    customTag?: string
  ): void {
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.recordQuest('streak_reach', this.combo, true);

    const sortDuration = body.revealedAt >= 0 ? this.elapsed - body.revealedAt : 9;
    const isBlitz = sortDuration <= 1.2;
    const isFast = sortDuration <= 1.4;
    if (isFast) this.recordQuest('fast_sort', 1);

    const fastHandsLvl = this.activePerks.fast_hands_bonus ?? 0;
    const speedBonus = isBlitz ? 30 : isFast ? 15 : 0;
    const baseStage =
      body.spec.value +
      (action === 'shred' ? SCORING.scamShredBonus : SCORING.legitRefundBonus) +
      speedBonus;

    // Stage 2: Streak multiplier (1.0x up to 5.0x)
    const streakMult = Number(Math.min(5.0, 1 + (this.combo - 1) * 0.25).toFixed(2));

    // Stage 3: Shredder Heat / Black Friday Frenzy multiplier
    const heatMult = this.frenzy.getHeatMultiplier();

    // Stage 4: Synergy & Rarity multipliers
    let badgeMult = extraMult;
    const tags: string[] = [];
    if (customTag) tags.push(customTag);

    if (body.rarity === 'solid_gold') {
      badgeMult *= 6.0;
      tags.push('GOLD 6x');
      this.recordQuest('rare_sort', 1);
    } else if (body.rarity === 'cursed_foil') {
      badgeMult *= action === 'shred' ? 2.5 : 1.5;
      tags.push('FOIL 2.5x');
      this.recordQuest('rare_sort', 1);
    }

    if (isBlitz && fastHandsLvl > 0) {
      badgeMult *= Math.pow(2, fastHandsLvl);
      tags.push('BLITZ x2');
      if (this.frenzy.active) this.frenzy.extendTimer(1.5 * fastHandsLvl);
    }

    if (action === 'shred' && body.xrayScanned && (this.activePerks.xray_overcharge ?? 0) > 0) {
      badgeMult *= Math.pow(2.5, this.activePerks.xray_overcharge ?? 1);
      tags.push('X-RAY 2.5x');
    }

    const activeCount = this.world.bodies.filter(
      (b) => b.state === 'sealed' || b.state === 'revealed'
    ).length;
    if ((this.activePerks.overflow_adrenaline ?? 0) > 0 && activeCount >= 5) {
      badgeMult *= Math.pow(2.0, this.activePerks.overflow_adrenaline ?? 1);
      tags.push('CHAOS 2x');
    }

    // Bank shot trick-shot bonus!
    let bankBonus = 0;
    if (body.wasThrown && body.wallBounces > 0) {
      bankBonus = 50;
      tags.push('BANK SHOT +$50');
      this.recordQuest('bank_shot', 1);
    }

    const upgradeMult =
      (1 + this.save.upgrades.turbo_belt * 0.15) *
      (action === 'shred' ? 1 + this.save.upgrades.shredder_overdrive * 0.2 : 1);

    const earned = Math.round(baseStage * streakMult * heatMult * badgeMult * upgradeMult) + bankBonus;

    this.shiftEarnings += earned;
    this.itemsProcessed += 1;
    if (action === 'shred') {
      this.scamsShredded += 1;
      if (body.mass >= 6.0) this.recordQuest('heavy_shred', 1);
      // Charge Black Friday Frenzy gauge (+8% normal, +18% heavy!)
      this.addFrenzyHeat(body.mass >= 6.0 ? 18 : 8);
      // Unlock confiscated trophy for weird/cursed/hazard/rare items
      if (
        (body.spec.category === 'hazard' ||
          body.spec.category === 'vip' ||
          body.rarity !== 'standard') &&
        !this.save.trophies.includes(body.spec.id)
      ) {
        this.save = {
          ...this.save,
          trophies: [...this.save.trophies, body.spec.id].slice(-12),
        };
      }
    } else {
      this.legitRefunded += 1;
    }

    this.frenzy.recordFrenzyEarnings(earned);
    this.recordCash(earned, action === 'shred');

    // Determine visual escalation tier (<$100, $100-$499, $500-$2499, $2500+ MEGA JACKPOT)
    const tier: 0 | 1 | 2 | 3 =
      earned >= 2500 ? 3 : earned >= 500 ? 2 : earned >= 100 ? 1 : 0;

    // C-Major Pentatonic Pitch-Climb Chime!
    this.sound.playPentatonicPayout(this.combo, tier);

    const calloutX = action === 'shred' ? 416 : 146;
    const calloutY = Math.max(210, Math.min(720, body.y));

    // Rhythmic 70ms staggered math cascade when multipliers stack!
    if (this.combo >= 2 || badgeMult > 1.05 || this.frenzy.active) {
      this.vfx.spawnCallout(`$${baseStage} × ${streakMult}x`, calloutX, calloutY + 34, PALETTE.paper, {
        fontSize: 18,
        delay: 0,
        maxLife: 0.65,
      });
      if (heatMult > 1.05 || badgeMult > 1.05) {
        this.vfx.spawnCallout(
          `×${(heatMult * badgeMult).toFixed(1)} ${tags[0] ?? 'HEAT'}`,
          calloutX,
          calloutY + 14,
          '#38BDF8',
          {
            fontSize: 19,
            delay: 0.07,
            maxLife: 0.72,
          }
        );
      }
    }

    // Final Total Tier Callout
    const totalDelay = this.combo >= 2 || badgeMult > 1.05 ? 0.14 : 0;
    const color =
      tier === 3
        ? PALETTE.hazardYellow
        : tier === 2
          ? PALETTE.shredRed
          : tier === 1
            ? PALETTE.hazardYellow
            : PALETTE.paper;
    const fontSize = tier === 3 ? 44 : tier === 2 ? 36 : tier === 1 ? 28 : 22;
    const subtext =
      tier === 3
        ? 'MEGA JACKPOT!!'
        : this.combo >= 10
          ? `IN THE ZONE x${this.combo}!`
          : tags.length > 0
            ? tags.join(' · ')
            : action === 'shred'
              ? 'SCAM SHREDDED'
              : 'VALID REFUND';

    this.vfx.spawnCallout(`+$${earned.toLocaleString()}`, calloutX, calloutY - 12, color, {
      subtext,
      starburst: tier >= 2 || this.combo >= 5,
      fontSize,
      delay: totalDelay,
      chromatic: tier === 3,
      maxLife: tier >= 2 ? 1.3 : 1.05,
    });

    if (tier === 1) {
      this.vfx.spawnCoinFountain(calloutX, calloutY, 6);
    } else if (tier === 2) {
      this.shakeAmp = Math.max(this.shakeAmp, 6);
      this.vfx.spawnCoinFountain(calloutX, calloutY, 12);
    } else if (tier === 3) {
      this.hitstopTimer = 0.045;
      this.shakeAmp = Math.max(this.shakeAmp, 15);
      this.vfx.spawnCoinFountain(WORLD_WIDTH * 0.5, 420, 24);
    }

    this.highlights.unshift({
      name: body.spec.name,
      action: action === 'shred' ? 'SHREDDED' : 'REFUNDED',
      delta: earned,
    });
    if (this.highlights.length > 6) this.highlights.pop();
  }

  private handleCompleteShred(body: DeskBody): void {
    if (this.phase !== 'PLAYING') return;

    if (this.tutorialStep === 'slice_legit' || this.tutorialStep === 'refund_legit') {
      this.sound.playWrongBuzzer();
      this.vfx.spawnCallout('TRY LEFT!', WORLD_WIDTH * 0.5, 520, PALETTE.refundGreen, {
        subtext: 'CLEAN TOASTER GOES TO REFUND',
      });
      this.beginInteractiveTutorial();
      this.emitHud();
      return;
    }

    if (body.isBribeCrate) {
      this.bribeCtrl.dismissOffer();
    }

    const correct = body.spec.verdict === 'shred' || this.frenzy.active;
    if (body.spec.quirk === 'coins_burst') {
      this.vfx.spawnShredBurst(520, body.y, true, true);
    }

    if (correct) {
      this.awardPayout(body, 'shred');
      if (this.tutorialStep === 'shred_scam') {
        this.tutorialStep = 'none';
        this.spawnTimer = 0.65;
        this.vfx.spawnCallout('YOU GOT IT!', WORLD_WIDTH * 0.5, 420, PALETTE.hazardYellow, {
          subtext: 'SHIFT CLOCK RUNNING!',
          starburst: true,
          fontSize: 32,
        });
      }
    } else {
      this.applyMistake(body, 'LEGIT ITEM SHREDDED!', 415, body.y);
    }

    this.emitHud();
  }

  private handleCompleteRefund(body: DeskBody): void {
    if (this.phase !== 'PLAYING') return;

    // Bribe accepted directly via flicking the sealed black crate left!
    if (body.customExcuse === '__BRIBE_ACCEPTED__') {
      this.emitHud();
      return;
    }
    if (body.isBribeCrate && this.bribeCtrl.activeOffer?.bodyUid === body.uid) {
      const amt = this.bribeCtrl.acceptDirtyCash();
      this.shiftEarnings += amt;
      this.save = { ...this.save, cash: this.save.cash + amt };
      persistSaveData(this.save);
      this.vfx.spawnCoinFountain(150, body.y, 14);
      this.vfx.spawnCallout(`+$${amt} DIRTY CASH`, 175, body.y, PALETTE.hazardYellow, {
        subtext: 'BRIBE POCKETED!',
        starburst: true,
        fontSize: 28,
      });
      this.emitHud();
      return;
    }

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
      this.awardPayout(body, 'refund');
      if (this.tutorialStep === 'refund_legit') {
        this.spawnTutorialScamBox();
      }
    } else {
      const label = body.state === 'sealed' ? 'UNCHECKED BOX!' : 'SCAM REFUNDED!';
      this.applyMistake(body, label, 150, body.y);
    }

    this.emitHud();
  }

  private recordCash(earned: number, isShred: boolean): void {
    this.save = {
      ...this.save,
      cash: this.save.cash + earned,
      totalProcessed: this.save.totalProcessed + 1,
      totalScamsShredded: this.save.totalScamsShredded + (isShred ? 1 : 0),
      totalLegitRefunded: this.save.totalLegitRefunded + (isShred ? 0 : 1),
      lifetimeShreddedValue: this.save.lifetimeShreddedValue + (isShred ? earned : 0),
      bestCombo: Math.max(this.save.bestCombo, this.combo),
    };
    persistSaveData(this.save);
  }

  private applyMistake(body: DeskBody, reason: string, x: number, y: number): void {
    // Perk #11: SHADY INSURANCE — waives first mistake, saves streak & pays +$100!
    if ((this.activePerks.shady_insurance ?? 0) > 0 && !this.shadyInsuranceUsed) {
      this.shadyInsuranceUsed = true;
      this.shiftEarnings += 100;
      this.save = { ...this.save, cash: this.save.cash + 100 };
      persistSaveData(this.save);
      this.sound.playStampSlam('refund');
      this.vfx.spawnCallout('INTERNAL AUDIT WAIVED!', WORLD_WIDTH * 0.5, 420, PALETTE.refundGlow, {
        subtext: 'STREAK SAVED · +$100 INSURANCE!',
        starburst: true,
        fontSize: 28,
      });
      return;
    }

    const hadStreak = this.combo >= 3;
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

    if (hadStreak) {
      this.sound.playStreakBreakTapeJam();
    } else {
      this.sound.playWrongBuzzer();
    }
    this.shakeAmp = Math.max(this.shakeAmp, 12);
    this.vfx.spawnCallout(`-$${penalty}`, x, y, PALETTE.shredRed, {
      subtext: reason,
      fontSize: 30,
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
    this.nextVipTime = -999;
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

    // PASS 1: Industrial Steel Desk Layout + Corporate Ladder Skin + Animated Belt + Shredder Teeth
    ctx.drawImage(this.atlas.deskImage, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.renderCorporateDeskTheme(ctx);
    this.renderConveyorAnimation(ctx);
    this.renderShredderTeethAnimation(ctx);
    this.renderDeskContraptionsUnder(ctx);
    this.vfx.renderInkSmudges(ctx);

    // PASS 2: Dedicated Dynamic Z-Elevation Shadow Pass (BEFORE sprites!)
    this.renderShadowsPass(ctx);

    // PASS 3: All Packages & Revealed Items (Rarity Sheen, Bribe Padlock, X-Ray, Aim Preview)
    this.renderAimPreviewDots(ctx);
    this.renderBodiesPass(ctx);

    // PASS 4: Overhead Contraptions + Brass Frenzy Gauge + Overflow Desk Phone + Sweep Bar + Trophy Shelf
    this.renderDeskContraptionsOver(ctx);
    this.renderFrenzyGaugeAndPhone(ctx);
    this.renderTrophyShelf(ctx);

    // PASS 5: Chute Spill Lighting, Black Friday Frenzy Amber & Beacons, Fluorescent Pool
    this.renderStudioLightingPass(ctx);

    // PASS 6: Swipe Trail Ribbon, VFX Bursts, Lightning, Particles, Callouts, Tutorial Coach & Paper Grain
    this.renderSwipeTrail(ctx);
    this.vfx.renderDust(ctx);
    this.vfx.render(ctx, this.atlas);
    this.renderTutorialCoachOverlay(ctx);
    this.renderPaperGrain(ctx);

    ctx.restore();
  }

  private renderCorporateDeskTheme(ctx: CanvasRenderingContext2D): void {
    const rank = getCorporateRank(this.save.lifetimeShreddedValue).current.level;
    const conv = ZONES.conveyor;
    const mat = ZONES.cuttingMat;
    ctx.save();

    // Rank 2+: Coffee stain ring & tiny counter sticker on steel apron
    if (rank >= 2) {
      ctx.strokeStyle = 'rgba(92, 54, 24, 0.28)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(146, 854, 17, 0.3, Math.PI * 1.9);
      ctx.stroke();

      ctx.save();
      ctx.translate(414, 856);
      ctx.rotate(-0.14);
      ctx.fillStyle = PALETTE.hazardYellow;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.fillRect(-24, -10, 48, 20);
      ctx.strokeRect(-24, -10, 48, 20);
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '800 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NO REFUNDS', 0, 3);
      ctx.restore();
    }

    // Rank 3+: Neon-green LED edge strips along conveyor rails
    if (rank >= 3) {
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.65)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(conv.x + 6, conv.y + 3);
      ctx.lineTo(conv.x + conv.w - 6, conv.y + 3);
      ctx.moveTo(conv.x + 6, conv.y + conv.h - 3);
      ctx.lineTo(conv.x + conv.w - 6, conv.y + conv.h - 3);
      ctx.stroke();
    }

    // Rank 4+: Brass Shredder trim + red alignment laser sightline across belt
    if (rank >= 4) {
      ctx.strokeStyle = '#D99B26';
      ctx.lineWidth = 4;
      ctx.strokeRect(ZONES.shredderTeeth.x - 4, ZONES.shredderTeeth.y - 4, ZONES.shredderTeeth.w + 8, ZONES.shredderTeeth.h + 8);
      ctx.strokeStyle = 'rgba(230, 57, 70, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(conv.x + 12, conv.y + conv.h * 0.5);
      ctx.lineTo(ZONES.shredderTeeth.x, conv.y + conv.h * 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Rank 5+: Midnight Overtime cool indigo ambient desk tint
    if (rank >= 5) {
      ctx.fillStyle = 'rgba(18, 24, 52, 0.14)';
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    // Rank 6+: Executive marble inlay frame around the cutting mat
    if (rank >= 6) {
      ctx.strokeStyle = 'rgba(243, 238, 217, 0.45)';
      ctx.lineWidth = 3;
      ctx.strokeRect(mat.x + 4, mat.y + 4, mat.w - 8, mat.h - 8);
    }

    // Rank 7: Executive Solid Gold Shredder Teeth sheen
    if (rank >= 7) {
      ctx.fillStyle = 'rgba(245, 183, 0, 0.24)';
      ctx.fillRect(ZONES.shredderTeeth.x, ZONES.shredderTeeth.y, ZONES.shredderTeeth.w, ZONES.shredderTeeth.h);
    }

    ctx.restore();
  }

  private renderTrophyShelf(ctx: CanvasRenderingContext2D): void {
    const trophies = this.save.trophies;
    ctx.save();

    // Brushed steel shelf ledge bolted across top 34px
    const grad = ctx.createLinearGradient(0, 0, 0, 34);
    grad.addColorStop(0, '#3A3F47');
    grad.addColorStop(0.82, '#2B2E33');
    grad.addColorStop(1, '#1E1B18');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_WIDTH, 34);

    // Subtle steel bottom lip & bolts
    ctx.fillStyle = '#525864';
    ctx.fillRect(0, 30, WORLD_WIDTH, 2);
    ctx.fillStyle = '#1E1B18';
    ctx.fillRect(0, 32, WORLD_WIDTH, 2.5);

    if (trophies.length === 0) {
      ctx.fillStyle = 'rgba(243, 238, 217, 0.42)';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CONFISCATED TROPHY LEDGE · SHRED CURSED & RARE SCAMS', WORLD_WIDTH * 0.5, 21);
      ctx.restore();
      return;
    }

    const slotW = 42;
    const totalW = trophies.length * slotW;
    const startX = Math.max(24, (WORLD_WIDTH - totalW) * 0.5) + slotW * 0.5;

    for (let i = 0; i < trophies.length; i++) {
      const id = trophies[i];
      const sprite = this.atlas.items[id];
      if (!sprite) continue;
      const cx = startX + i * slotW;
      const bounce = this.trophyBounce[id] ?? 0;
      const hopY = Math.sin(bounce * Math.PI) * 9;
      const tilt = Math.sin(bounce * Math.PI * 2) * 0.18;

      ctx.save();
      ctx.translate(cx, 18 - hopY);
      ctx.rotate(tilt);
      ctx.drawImage(sprite.canvas, -14, -14, 28, 28);

      // Porcelain doll red glowing eyes Easter egg!
      if (id === 'porcelain_doll' && this.dollEyeFlashTimer > 0) {
        ctx.fillStyle = '#FF2A3C';
        ctx.beginPath();
        ctx.arc(-3.5, -4, 2.2, 0, Math.PI * 2);
        ctx.arc(3.5, -4, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private renderFrenzyGaugeAndPhone(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // 1. Worn yellow-and-black MAX CAPACITY LINE when conveyor gets crowded
    const unsortedCount = this.world.bodies.filter(
      (b) => b.state === 'sealed' || b.state === 'revealed'
    ).length;
    if (unsortedCount >= 5 || this.overflowTimer > 0) {
      const lx = ZONES.conveyor.x + 12;
      const pulse = 0.55 + 0.45 * Math.sin(this.elapsed * 12);
      ctx.save();
      ctx.globalAlpha = this.overflowTimer > 0 ? 0.92 : 0.48;
      ctx.strokeStyle = PALETTE.hazardYellow;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(lx, ZONES.conveyor.y + 4);
      ctx.lineTo(lx, ZONES.conveyor.y + ZONES.conveyor.h - 4);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = this.overflowTimer > 0 ? PALETTE.shredRed : PALETTE.hazardYellow;
      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      const warnTxt =
        this.overflowTimer > 0
          ? `OVERFLOW! ${(3.5 - this.overflowTimer).toFixed(1)}s`
          : `CAPACITY ${unsortedCount}/7`;
      ctx.strokeText(warnTxt, lx + 6, ZONES.conveyor.y + 16);
      ctx.fillText(warnTxt, lx + 6, ZONES.conveyor.y + 16);
      ctx.globalAlpha = pulse;
      ctx.restore();
    }

    // 2. Physical Brass Analog Frenzy Pressure Gauge mounted on Shredder housing (x=504, y=156)
    const gx = 504;
    const gy = 156;
    const gr = 32;
    const pct = this.frenzy.active ? this.frenzy.timeRemaining / 12 : this.frenzy.gauge / 100;
    const jitter =
      this.frenzy.active || pct > 0.72
        ? (Math.sin(this.elapsed * 52) * 0.08 + (Math.random() - 0.5) * 0.05)
        : 0;

    // Outer brass bezel
    ctx.fillStyle = this.frenzy.active ? '#F5B700' : '#B8893A';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner cream dial face
    ctx.fillStyle = this.frenzy.active ? '#FFF3C4' : '#F3EED9';
    ctx.beginPath();
    ctx.arc(gx, gy, gr - 5, 0, Math.PI * 2);
    ctx.fill();

    // Danger red arc (75%-100%)
    ctx.strokeStyle = PALETTE.shredRed;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(gx, gy, gr - 9, -Math.PI * 0.15, Math.PI * 0.25);
    ctx.stroke();

    // Active gauge fill arc
    ctx.strokeStyle = this.frenzy.active ? '#F5B700' : '#E63946';
    ctx.lineWidth = 3.5;
    const startAng = Math.PI * 0.75;
    const sweepAng = Math.PI * 1.5;
    ctx.beginPath();
    ctx.arc(gx, gy, gr - 13, startAng, startAng + sweepAng * Math.max(0.02, Math.min(1, pct)));
    ctx.stroke();

    // Trembling red needle
    const needleAng = startAng + sweepAng * Math.max(0, Math.min(1, pct)) + jitter;
    ctx.strokeStyle = PALETTE.shredRed;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(needleAng) * (gr - 10), gy + Math.sin(needleAng) * (gr - 10));
    ctx.stroke();

    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(gx, gy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Mini brass label plaque below gauge
    ctx.fillStyle = this.frenzy.active ? PALETTE.shredRed : PALETTE.ink;
    ctx.fillRect(gx - 30, gy + gr - 2, 60, 14);
    ctx.fillStyle = this.frenzy.active ? PALETTE.hazardYellow : '#F3EED9';
    ctx.font = '800 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      this.frenzy.active ? `FRENZY ${Math.ceil(this.frenzy.timeRemaining)}s` : `HEAT ${Math.round(this.frenzy.gauge)}%`,
      gx,
      gy + gr + 8
    );

    // 3. Bolted Red Wall Desk Phone (upper-right steel trim, x=504, y=82)
    const px = 504;
    const py = 82;
    const ringing = this.overflowTimer > 0;
    const rx = ringing ? Math.sin(this.elapsed * 65) * 3.5 : 0;
    const ry = ringing ? Math.cos(this.elapsed * 55) * 2.5 : 0;

    ctx.save();
    ctx.translate(px + rx, py + ry);
    if (ringing) {
      // Urgency countdown halo ring (3.5s grace period)
      const rem = Math.max(0, 1 - this.overflowTimer / 3.5);
      ctx.strokeStyle = PALETTE.shredRed;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rem);
      ctx.stroke();
    }
    // Phone body
    ctx.fillStyle = ringing ? '#FF3B4E' : '#B91C1C';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-16, -12, 32, 26, 5);
    ctx.fill();
    ctx.stroke();
    // Handset bar on top
    ctx.fillStyle = ringing ? '#FF5566' : '#DC2626';
    ctx.beginPath();
    ctx.roundRect(-21, -18, 42, 9, 4);
    ctx.fill();
    ctx.stroke();
    // Rotary dial plate
    ctx.fillStyle = '#F3EED9';
    ctx.beginPath();
    ctx.arc(0, 2, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 4. Surprise Audit Lockout Hazard Bars over Shredder Chute
    if (this.bribeCtrl.isShredderLocked()) {
      const t = ZONES.shredderTeeth;
      ctx.fillStyle = 'rgba(20, 22, 26, 0.72)';
      ctx.fillRect(t.x - 10, t.y, t.w + 20, t.h);
      ctx.strokeStyle = PALETTE.hazardYellow;
      ctx.lineWidth = 5;
      for (let y = t.y + 18; y < t.y + t.h - 10; y += 34) {
        ctx.beginPath();
        ctx.moveTo(t.x - 8, y);
        ctx.lineTo(t.x + t.w + 8, y + 14);
        ctx.stroke();
      }
      ctx.fillStyle = PALETTE.shredRed;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3;
      ctx.fillRect(t.x - 36, t.y + t.h * 0.5 - 22, 96, 44);
      ctx.strokeRect(t.x - 36, t.y + t.h * 0.5 - 22, 96, 44);
      ctx.fillStyle = '#F3EED9';
      ctx.font = '800 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('AUDIT LOCK', t.x + 12, t.y + t.h * 0.5 - 3);
      ctx.fillText(`${this.bribeCtrl.shredderLockTimer.toFixed(1)}s`, t.x + 12, t.y + t.h * 0.5 + 14);
    }

    // 5. Animated Steel Sweep Pusher Bar when Manager Overflow triggers
    if (this.sweepBarX > -100) {
      ctx.fillStyle = PALETTE.hazardYellow;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 3.5;
      ctx.fillRect(this.sweepBarX, ZONES.conveyor.y - 12, 22, ZONES.conveyor.h + 24);
      ctx.strokeRect(this.sweepBarX, ZONES.conveyor.y - 12, 22, ZONES.conveyor.h + 24);
    }

    // 6. Shredder Vortex subtle wind suction lines when perk active
    if ((this.activePerks.shredder_vortex ?? 0) > 0 && !this.bribeCtrl.isShredderLocked()) {
      ctx.strokeStyle = 'rgba(245, 183, 0, 0.25)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const y = 300 + i * 115 + Math.sin(this.elapsed * 4 + i) * 10;
        const offset = ((this.elapsed * 160 + i * 40) % 130);
        ctx.beginPath();
        ctx.moveTo(350 + offset, y);
        ctx.lineTo(395 + offset, y);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private renderAimPreviewDots(ctx: CanvasRenderingContext2D): void {
    const grabbed = this.world.getGrabbedBody();
    if (!grabbed || grabbed.state !== 'revealed') return;
    const vel = this.world.getThrowPreviewVelocity(performance.now());
    if (!vel) return;

    ctx.save();
    for (let i = 1; i <= 4; i++) {
      const t = i * 0.075;
      const px = grabbed.x + vel.vx * t;
      const py = grabbed.y + vel.vy * t;
      ctx.globalAlpha = Math.max(0.18, 0.85 - i * 0.16);
      ctx.fillStyle = PALETTE.paper;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 6 - i * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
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

      // Streak 10+ "IN THE ZONE" golden aura around grabbed items!
      if (this.combo >= 10 && b.isGrabbed) {
        ctx.strokeStyle = PALETTE.hazardYellow;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 9, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Rare Variant Auras: Cursed Foil (purple-cyan shimmer) & Solid Gold Legend (gleaming gold glint)
      if (!isSealed && b.rarity === 'cursed_foil') {
        const g = ctx.createRadialGradient(0, 0, 6, 0, 0, b.radius * 1.45);
        g.addColorStop(0, 'rgba(192, 132, 252, 0.38)');
        g.addColorStop(0.65, 'rgba(56, 189, 248, 0.22)');
        g.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 1.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (!isSealed && b.rarity === 'solid_gold') {
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, b.radius * 1.55);
        g.addColorStop(0, 'rgba(245, 183, 0, 0.5)');
        g.addColorStop(0.7, 'rgba(254, 240, 138, 0.24)');
        g.addColorStop(1, 'rgba(245, 183, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 1.55, 0, Math.PI * 2);
        ctx.fill();
      }

      // Padlocked Black Duct-Tape Shady Bribe Crate visual stencil!
      if (isSealed && b.isBribeCrate) {
        ctx.fillStyle = 'rgba(20, 22, 26, 0.72)';
        ctx.strokeStyle = PALETTE.hazardYellow;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-drawW * 0.44, -drawH * 0.44, drawW * 0.88, drawH * 0.88, 6);
        ctx.fill();
        ctx.stroke();

        // Brass padlock icon drawn in crisp ink geometry
        ctx.strokeStyle = PALETTE.hazardYellow;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -10, 8, Math.PI, 0);
        ctx.stroke();
        ctx.fillStyle = PALETTE.hazardYellow;
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2;
        ctx.fillRect(-11, -9, 22, 16);
        ctx.strokeRect(-11, -9, 22, 16);

        ctx.fillStyle = PALETTE.paper;
        ctx.font = '800 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('BRIBE $400', 0, 20);
      }

      // Solid Gold rotating 4-point star glint
      if (!isSealed && b.rarity === 'solid_gold') {
        const gx = Math.cos(this.elapsed * 3 + b.uid) * (b.radius * 0.55);
        const gy = Math.sin(this.elapsed * 3 + b.uid) * (b.radius * 0.45);
        const s = 6 + Math.sin(this.elapsed * 9) * 2.5;
        ctx.fillStyle = '#FFFBEB';
        ctx.beginPath();
        ctx.moveTo(gx, gy - s);
        ctx.lineTo(gx + s * 0.3, gy - s * 0.3);
        ctx.lineTo(gx + s, gy);
        ctx.lineTo(gx + s * 0.3, gy + s * 0.3);
        ctx.lineTo(gx, gy + s);
        ctx.lineTo(gx - s * 0.3, gy + s * 0.3);
        ctx.lineTo(gx - s, gy);
        ctx.lineTo(gx - s * 0.3, gy - s * 0.3);
        ctx.closePath();
        ctx.fill();
      }

      // Explosive Alarm Clock fuse countdown arc!
      if (!isSealed && b.alarmFuse > 0) {
        const rem = Math.max(0, b.alarmFuse / 3.0);
        ctx.strokeStyle = PALETTE.shredRed;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rem);
        ctx.stroke();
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

    // 4. Black Friday Frenzy warm amber atmosphere (14%) + spinning red hazard beacons on both chutes!
    if (this.frenzy.active) {
      ctx.fillStyle = 'rgba(245, 183, 0, 0.14)';
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

      const beacons = [
        { x: 52, y: 215 },
        { x: WORLD_WIDTH - 52, y: 215 },
      ];
      for (const b of beacons) {
        const ang = this.elapsed * 9;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        const cone = ctx.createLinearGradient(0, 0, 80, 0);
        cone.addColorStop(0, 'rgba(230, 57, 70, 0.65)');
        cone.addColorStop(1, 'rgba(230, 57, 70, 0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 82, -0.35, 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = PALETTE.shredRed;
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 5. Fluorescent ballast power-dip flicker during heavy shredder bogdown!
    if (this.lightDipTimer > 0) {
      const flicker = Math.sin(this.elapsed * 95) > -0.2 ? 0.16 : 0.07;
      ctx.fillStyle = `rgba(12, 14, 18, ${flicker})`;
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    ctx.restore();
  }

  private renderSwipeTrail(ctx: CanvasRenderingContext2D): void {
    if (this.swipeTrail.length < 2) return;
    const inTheZone = this.combo >= 10;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < this.swipeTrail.length; i++) {
      const p0 = this.swipeTrail[i - 1];
      const p1 = this.swipeTrail[i];
      const t = Math.max(0, p1.life / 0.18);
      ctx.strokeStyle = inTheZone ? PALETTE.hazardYellow : PALETTE.ink;
      ctx.lineWidth = (inTheZone ? 5 : 3) + t * 9;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      ctx.strokeStyle = inTheZone
        ? `rgba(254, 240, 138, ${t.toFixed(3)})`
        : `rgba(186, 230, 253, ${t.toFixed(3)})`;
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

  private popBubbleWrap(body: DeskBody): void {
    if (body.bubblePops >= 8) return;
    const isBubbleTarget =
      (body.state === 'revealed' && body.spec.quirk === 'bubble_wrap') ||
      (body.state === 'sealed' && body.rarity !== 'standard');
    if (!isBubbleTarget) return;

    body.bubblePops += 1;
    this.shiftEarnings += 2;
    this.save = { ...this.save, cash: this.save.cash + 2 };
    persistSaveData(this.save);
    this.sound.playBubblePop();
    this.vfx.spawnDustPuff(body.x, body.y, ['#E0F2FE', '#FFFFFF'], 4);
    this.vfx.spawnCallout('+$2', body.x + (Math.random() - 0.5) * 26, body.y - 24, '#BAE6FD', {
      fontSize: 16,
      maxLife: 0.55,
    });
  }

  private handleTrophyShelfTap(worldX: number): boolean {
    const trophies = this.save.trophies;
    if (trophies.length === 0) return false;
    const slotW = 42;
    const totalW = trophies.length * slotW;
    const startX = Math.max(24, (WORLD_WIDTH - totalW) * 0.5) + slotW * 0.5;
    let bestId: string | null = null;
    let bestDist = 28;
    for (let i = 0; i < trophies.length; i++) {
      const cx = startX + i * slotW;
      const d = Math.abs(worldX - cx);
      if (d < bestDist) {
        bestDist = d;
        bestId = trophies[i];
      }
    }
    if (!bestId) return false;
    this.trophyBounce[bestId] = 1;
    const spec = ITEM_BY_ID[bestId];
    if (bestId === 'porcelain_doll') {
      this.dollEyeFlashTimer = 1.6;
      this.sound.playCursedHum();
    } else if (spec) {
      this.sound.playQuirk(spec.quirk);
    }
    this.vfx.spawnCallout(spec?.name ?? 'TROPHY', worldX, 52, PALETTE.hazardYellow, {
      fontSize: 16,
      maxLife: 0.65,
    });
    return true;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'PLAYING') return;
    this.sound.unlock();
    if (this.activePointerId !== null) return;

    const pos = this.clientToWorld(e.clientX, e.clientY);

    // Interactive Confiscated Trophy Shelf along top 34px steel bar
    if (pos.y <= 38 && this.handleTrophyShelfTap(pos.x)) {
      return;
    }

    this.activePointerId = e.pointerId;
    this.canvas.setPointerCapture(e.pointerId);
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
        else if (hit.spec.quirk === 'bubble_wrap') this.popBubbleWrap(hit);
        else if (hit.spec.quirk === 'cat_heavy_friction') this.sound.playQuirk('cat_heavy_friction');
      } else if (hit.rarity !== 'standard') {
        this.popBubbleWrap(hit);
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
      } else if (hit && hit.state === 'revealed' && hit.spec.quirk === 'bubble_wrap') {
        this.popBubbleWrap(hit);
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
    // Keep dynamic studio BGM in sync with game phase, Black Friday Frenzy & combo energy
    const bgmMode =
      this.phase === 'PLAYING' && this.frenzy.active
        ? 'frenzy'
        : this.phase === 'PLAYING'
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
      frenzyGauge: this.frenzy.gauge,
      frenzyActive: this.frenzy.active,
      frenzyTimeRemaining: this.frenzy.timeRemaining,
      activePerks: { ...this.activePerks },
      perkDraftOptions: this.perkDraftOptions,
      activeBribe: this.bribeCtrl.activeOffer,
      shredderLocked: this.bribeCtrl.isShredderLocked(),
      shredderLockRemaining: this.bribeCtrl.shredderLockTimer,
      quests: this.questTracker.quests.map((q) => ({ ...q })),
      inTheZone: this.combo >= 10,
      overflowTimer: this.overflowTimer,
      bellHeat: this.bellHeat,
      corporateRankLevel: getCorporateRank(this.save.lifetimeShreddedValue).current.level,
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
