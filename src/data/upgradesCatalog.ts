import type { UpgradeId } from '../core/saveManager';

export interface UpgradeSpec {
  id: UpgradeId;
  name: string;
  tagline: string;
  description: string;
  row: number;
  col: number;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
  mountLabel: string;
}

export const UPGRADES_CATALOG: readonly UpgradeSpec[] = [
  {
    id: 'spring_kicker',
    name: 'Spring Kicker',
    tagline: 'Auto-punts revealed scams',
    description:
      'Pneumatic hazard bumper above the belt that periodically punts revealed scam items straight into the Shredder chute.',
    row: 0,
    col: 0,
    maxLevel: 4,
    baseCost: 160,
    costMultiplier: 1.75,
    mountLabel: 'Pad 01',
  },
  {
    id: 'xray_arch',
    name: 'X-Ray Arch',
    tagline: 'Reveals contents before slicing',
    description:
      'Projects a cyan radiographic scanline beam across sealed boxes, revealing hidden silhouettes and flashing CLEAR / SCAM beacons.',
    row: 0,
    col: 1,
    maxLevel: 3,
    baseCost: 120,
    costMultiplier: 1.85,
    mountLabel: 'Belt Bridge',
  },
  {
    id: 'auto_slicer',
    name: 'Auto-Slicer Arm',
    tagline: 'Robotic rotary tape cutter',
    description:
      'Articulated industrial arm that automatically slices open sealed packages gliding onto the cutting mat.',
    row: 0,
    col: 2,
    maxLevel: 4,
    baseCost: 220,
    costMultiplier: 1.8,
    mountLabel: 'Pad 03',
  },
  {
    id: 'magnet_crane',
    name: 'Magnet Crane',
    tagline: 'Hoists metallic contraband',
    description:
      'Overhead gantry magnet that snags metallic scams (hex nuts, safes, grills, tools) and drops them toward the shredder.',
    row: 1,
    col: 0,
    maxLevel: 4,
    baseCost: 280,
    costMultiplier: 1.85,
    mountLabel: 'Gantry Rail',
  },
  {
    id: 'turbo_belt',
    name: 'Turbo Belt',
    tagline: 'Faster flow + cash bonus',
    description:
      'Illuminated chevron drive belt increases parcel throughput and boosts every correct verdict payout by +15% per tier.',
    row: 1,
    col: 1,
    maxLevel: 4,
    baseCost: 190,
    costMultiplier: 1.75,
    mountLabel: 'Belt Drive',
  },
  {
    id: 'shredder_overdrive',
    name: 'Shredder Overdrive',
    tagline: 'Zero bogdown + ember multiplier',
    description:
      'Twin-shaft hardened carbide teeth chew through bricks, safes, and bowling balls effortlessly with +20% shred value per tier.',
    row: 1,
    col: 2,
    maxLevel: 4,
    baseCost: 240,
    costMultiplier: 1.8,
    mountLabel: 'Right Chute',
  },
];

export function getUpgradeCost(spec: UpgradeSpec, currentLevel: number): number {
  return Math.round((spec.baseCost * Math.pow(spec.costMultiplier, currentLevel)) / 5) * 5;
}
