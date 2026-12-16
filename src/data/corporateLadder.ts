export interface CorporateRank {
  level: number;
  title: string;
  threshold: number;
  perkSummary: string;
  accentColor: string;
}

export const CORPORATE_LADDER: readonly CorporateRank[] = [
  {
    level: 1,
    title: 'Unpaid Seasonal Intern',
    threshold: 0,
    perkSummary: 'Default industrial steel counter',
    accentColor: '#9CA3AF',
  },
  {
    level: 2,
    title: 'Return-Line Survivor',
    threshold: 2500,
    perkSummary: 'Coffee-ring stains & veteran desk stickers',
    accentColor: '#C89B67',
  },
  {
    level: 3,
    title: 'Loss Prevention Menace',
    threshold: 10000,
    perkSummary: 'Neon-green LED underglow under conveyor',
    accentColor: '#22C55E',
  },
  {
    level: 4,
    title: 'Shift Supervisor',
    threshold: 35000,
    perkSummary: 'Brass-plated Shredder trim & red laser sightline',
    accentColor: '#F59E0B',
  },
  {
    level: 5,
    title: 'District Denial Director',
    threshold: 100000,
    perkSummary: 'Midnight Overtime lighting & cyan X-ray glow',
    accentColor: '#38BDF8',
  },
  {
    level: 6,
    title: 'VP of Incineration',
    threshold: 300000,
    perkSummary: 'Molten gold sparks & marble-inlaid mat',
    accentColor: '#F97316',
  },
  {
    level: 7,
    title: 'CEO of Return Denied',
    threshold: 1000000,
    perkSummary: 'Solid Gold Stamps & Executive Golden Shredder',
    accentColor: '#F5B700',
  },
];

export function getCorporateRank(lifetimeShreddedValue: number): {
  current: CorporateRank;
  next: CorporateRank | null;
  progress: number;
} {
  let current = CORPORATE_LADDER[0];
  let next: CorporateRank | null = CORPORATE_LADDER[1] ?? null;

  for (let i = 0; i < CORPORATE_LADDER.length; i++) {
    if (lifetimeShreddedValue >= CORPORATE_LADDER[i].threshold) {
      current = CORPORATE_LADDER[i];
      next = CORPORATE_LADDER[i + 1] ?? null;
    } else {
      break;
    }
  }

  if (!next) {
    return { current, next: null, progress: 1 };
  }

  const span = Math.max(1, next.threshold - current.threshold);
  const progress = Math.max(0, Math.min(1, (lifetimeShreddedValue - current.threshold) / span));
  return { current, next, progress };
}
