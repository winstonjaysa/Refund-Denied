export interface ActiveBribeOffer {
  bodyUid: number;
  amount: number;
  note: string;
}

export interface BribeAuditResult {
  auditResolved: boolean;
  caught: boolean;
  penalty: number;
}

const BRIBE_NOTES = [
  "DON'T OPEN IT. STAMP APPROVE. KEEP $400.",
  'NO QUESTIONS ASKED. REFUND IT SEALED FOR $400.',
  'CORPORATE NEVER CHECKS. $400 CASH IN THE ENVELOPE.',
  'SLIP IT LEFT UNOPENED. $400 UNDER THE TABLE.',
];

export class BribeEventController {
  activeOffer: ActiveBribeOffer | null = null;
  nextSpawnTimer = 52;
  shredderLockTimer = 0;
  private pendingAuditTimer = 0;
  private pendingAuditAmount = 0;

  reset(initialDelay = 48): void {
    this.activeOffer = null;
    this.nextSpawnTimer = initialDelay;
    this.shredderLockTimer = 0;
    this.pendingAuditTimer = 0;
    this.pendingAuditAmount = 0;
  }

  update(dt: number, rngNext: () => number): { shouldSpawnBribe: boolean; audit: BribeAuditResult } {
    if (this.shredderLockTimer > 0) {
      this.shredderLockTimer = Math.max(0, this.shredderLockTimer - dt);
    }

    let audit: BribeAuditResult = { auditResolved: false, caught: false, penalty: 0 };
    if (this.pendingAuditTimer > 0) {
      this.pendingAuditTimer -= dt;
      if (this.pendingAuditTimer <= 0) {
        const caught = rngNext() < 0.35;
        audit = {
          auditResolved: true,
          caught,
          penalty: caught ? this.pendingAuditAmount : 0,
        };
        if (caught) {
          this.shredderLockTimer = 4.0;
        }
        this.pendingAuditAmount = 0;
      }
    }

    let shouldSpawnBribe = false;
    if (!this.activeOffer && this.pendingAuditTimer <= 0) {
      this.nextSpawnTimer -= dt;
      if (this.nextSpawnTimer <= 0) {
        shouldSpawnBribe = true;
        this.nextSpawnTimer = 46 + rngNext() * 28;
      }
    }

    return { shouldSpawnBribe, audit };
  }

  openOffer(bodyUid: number, rngNext: () => number): ActiveBribeOffer {
    const idx = Math.floor(rngNext() * BRIBE_NOTES.length);
    this.activeOffer = {
      bodyUid,
      amount: 400,
      note: BRIBE_NOTES[idx] ?? BRIBE_NOTES[0],
    };
    return this.activeOffer;
  }

  acceptDirtyCash(): number {
    if (!this.activeOffer) return 0;
    const amt = this.activeOffer.amount;
    this.activeOffer = null;
    this.pendingAuditTimer = 3.0;
    this.pendingAuditAmount = amt;
    return amt;
  }

  dismissOffer(): void {
    this.activeOffer = null;
  }

  isShredderLocked(): boolean {
    return this.shredderLockTimer > 0;
  }
}
