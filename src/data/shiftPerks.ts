export type ShiftPerkId =
  | 'pinball_loss_prevention'
  | 'chain_lightning_cutter'
  | 'double_stuffed_scams'
  | 'shredder_vortex'
  | 'vip_hush_money'
  | 'xray_overcharge'
  | 'magnetic_overload'
  | 'explosive_alarm_clocks'
  | 'golden_tape_fever'
  | 'fast_hands_bonus'
  | 'shady_insurance'
  | 'overflow_adrenaline';

export type StickyNoteColor = 'yellow' | 'pink' | 'mint';

export interface ShiftPerkSpec {
  id: ShiftPerkId;
  name: string;
  shortTag: string;
  description: string;
  noteColor: StickyNoteColor;
  badgeText: string;
}

export const SHIFT_PERKS_CATALOG: readonly ShiftPerkSpec[] = [
  {
    id: 'pinball_loss_prevention',
    name: 'Pinball Loss Prevention',
    shortTag: '+$35 / BOUNCE',
    description:
      'Live Raccoons, Frogs & Chattering Teeth bounce off walls at 1.15x restitution, bursting +$35 gold coins on every ricochet.',
    noteColor: 'yellow',
    badgeText: 'PHYSICS',
  },
  {
    id: 'chain_lightning_cutter',
    name: 'Chain-Lightning Cutter',
    shortTag: 'ARC SLICE x2',
    description:
      'Slicing a box fires cyan lightning to up to 2 nearby sealed boxes within 140px, auto-slicing instant Multi-Slice combos.',
    noteColor: 'mint',
    badgeText: 'COMBO',
  },
  {
    id: 'double_stuffed_scams',
    name: 'Double-Stuffed Scams',
    shortTag: '2x SCAM DROP',
    description:
      'Duct-taped sketchy crates burst open into 2 separate scam items for double shred bounty and double Frenzy heat.',
    noteColor: 'pink',
    badgeText: 'BOUNTY',
  },
  {
    id: 'shredder_vortex',
    name: 'Shredder Vortex',
    shortTag: '+85% SUCTION',
    description:
      'Widens the Shredder gravitational cone by +85%—flicks near the right third curve straight into the teeth with wind lines.',
    noteColor: 'yellow',
    badgeText: 'SHREDDER',
  },
  {
    id: 'vip_hush_money',
    name: 'VIP Hush Money',
    shortTag: '+$150 VIP SHRED',
    description:
      'Every time you SHRED a VIP Moral Dilemma, a crisp $150 mystery cash stack slips out of the receipt slot.',
    noteColor: 'pink',
    badgeText: 'BRIBE',
  },
  {
    id: 'xray_overcharge',
    name: 'X-Ray Overcharge',
    shortTag: '2.5x SCANNED',
    description:
      'Scanning a sealed scam under the X-Ray Arch cooks it—shredding X-Ray-tagged scams pays 2.5x with neon-green sparks.',
    noteColor: 'mint',
    badgeText: 'TECH',
  },
  {
    id: 'magnetic_overload',
    name: 'Magnetic Overload',
    shortTag: 'SHOCKWAVE',
    description:
      'Whenever the Magnet Crane feeds metal into the Shredder, a radial shockwave blasts lightweight scams straight right.',
    noteColor: 'yellow',
    badgeText: 'TECH',
  },
  {
    id: 'explosive_alarm_clocks',
    name: 'Explosive Alarm Clocks',
    shortTag: '2x SCAM BLAST',
    description:
      'Detonating Twin-Bell Alarm Clocks vaporizes every open Scam on the desk simultaneously for instant 2x combo payouts.',
    noteColor: 'pink',
    badgeText: 'CHAOS',
  },
  {
    id: 'golden_tape_fever',
    name: 'Golden Tape Fever',
    shortTag: '+25% FOIL/GOLD',
    description:
      'Boosts Shiny Foil & Solid Gold rare variant chance by +25% and emits golden glints on rare boxes before slicing.',
    noteColor: 'yellow',
    badgeText: 'LUCKY',
  },
  {
    id: 'fast_hands_bonus',
    name: 'Fast Hands Bonus',
    shortTag: 'BLITZ x2',
    description:
      'Sorting any item within 1.2s of slicing stamps a cyan BLITZ! x2 multiplier and adds +1.5s to active Black Friday Frenzy.',
    noteColor: 'mint',
    badgeText: 'SPEED',
  },
  {
    id: 'shady_insurance',
    name: 'Shady Insurance',
    shortTag: '1 FREE AUDIT',
    description:
      'Once per shift, converts an accidental mis-sort into an INTERNAL AUDIT WAIVED stamp—saving your streak and paying +$100.',
    noteColor: 'pink',
    badgeText: 'SAFETY',
  },
  {
    id: 'overflow_adrenaline',
    name: 'Overflow Adrenaline',
    shortTag: '5+ BOX = 2x',
    description:
      'While 5 or more boxes crowd the desk simultaneously, ALL payouts multiply by 2.0x and conveyor speed surges.',
    noteColor: 'mint',
    badgeText: 'RISK',
  },
];

export const SHIFT_PERK_BY_ID: Record<ShiftPerkId, ShiftPerkSpec> = Object.fromEntries(
  SHIFT_PERKS_CATALOG.map((p) => [p.id, p])
) as Record<ShiftPerkId, ShiftPerkSpec>;

export function draftThreePerks(rngNext: () => number): ShiftPerkSpec[] {
  const pool = [...SHIFT_PERKS_CATALOG];
  // Fisher-Yates shuffle using shift RNG
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rngNext() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, 3);
}
