export const WORLD_WIDTH = 560;
export const WORLD_HEIGHT = 995;

export const FIXED_DT = 1 / 120;
export const MAX_SUBSTEPS = 4;

export const LIGHT_SOURCE = {
  x: WORLD_WIDTH * 0.48,
  y: WORLD_HEIGHT * 0.22,
};

export const ZONES = {
  refundChute: { x: 0, y: 194, w: 98, h: 618 },
  shredChute: { x: 462, y: 194, w: 98, h: 618 },
  conveyor: { x: 96, y: 302, w: 368, h: 150 },
  cuttingMat: { x: 112, y: 524, w: 336, h: 268 },
  printerSlot: { x: 25, y: 846, w: 138, h: 114 },
  topMount: { x: 25, y: 30, w: 138, h: 135 },
  conveyorMounts: [
    { x: 156, y: 268 },
    { x: 239, y: 268 },
    { x: 322, y: 268 },
    { x: 405, y: 268 },
  ],
  shredderTeeth: { x: 518, y: 250, w: 32, h: 500 },
} as const;

export const ASSET_URLS = {
  desk: '/assets/aistudio/84923289_1797378135989741_32525546.jpg',
  itemsBase: '/assets/aistudio/624360192_1797378152685885_01459770.jpg',
  itemsScams: '/assets/aistudio/1797378536677_ffd1657b.jpg',
  itemsCursed: '/assets/aistudio/1797378543979_b23413f1.jpg',
  itemsChaos: '/assets/aistudio/1797378553300_aae8cf65.jpg',
  upgrades: '/assets/aistudio/206484505_1797378225829271_16e364a6.jpg',
  vfx: '/assets/aistudio/783182951_1797378371145710_08f4fbb5.jpg',
  diegeticUi: '/assets/aistudio/775406691_1797378286017849_305aa3d1.jpg',
} as const;

export const SHIFT_DURATION_SECONDS = 90;
export const DAILY_RUSH_SECONDS = 180;
export const MAX_STRIKES = 3;

export const PHYSICS = {
  baseConveyorSpeed: 76,
  shredderSuctionX: 438,
  shredderSuctionForce: 620,
  refundSuctionX: 118,
  refundSuctionForce: 460,
  maxThrowSpeed: 1280,
  grabSpringK: 420,
  grabDamping: 26,
  linearDamping: 3.4,
  angularDamping: 5.5,
  touchHitPadding: 18,
} as const;

export const SCORING = {
  scamShredBonus: 65,
  legitRefundBonus: 50,
  wrongPenalty: 45,
  comboStepMultiplier: 0.25,
  maxComboMultiplier: 5.0,
} as const;
