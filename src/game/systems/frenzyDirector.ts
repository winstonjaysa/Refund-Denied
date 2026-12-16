export interface FrenzyUpdateResult {
  triggered: boolean;
  finished: boolean;
  finishedPayout: number;
}

export class FrenzyDirector {
  /** 0..100 gauge charge */
  gauge = 0;
  active = false;
  timeRemaining = 0;
  readonly duration = 12;
  frenzyPayout = 0;
  private hesitationTimer = 0;

  reset(): void {
    this.gauge = 0;
    this.active = false;
    this.timeRemaining = 0;
    this.frenzyPayout = 0;
    this.hesitationTimer = 0;
  }

  addHeat(pct: number): boolean {
    this.hesitationTimer = 0;
    if (this.active) return false;
    this.gauge = Math.min(100, this.gauge + pct);
    if (this.gauge >= 100) {
      this.active = true;
      this.timeRemaining = this.duration;
      this.frenzyPayout = 0;
      return true;
    }
    return false;
  }

  extendTimer(seconds: number): void {
    if (!this.active) return;
    this.timeRemaining = Math.min(16, this.timeRemaining + seconds);
  }

  recordFrenzyEarnings(amount: number): void {
    if (this.active) {
      this.frenzyPayout += amount;
    }
  }

  getHeatMultiplier(): number {
    if (this.active) return 3.0;
    return Number((1 + (this.gauge / 100) * 0.6).toFixed(2));
  }

  update(dt: number): FrenzyUpdateResult {
    if (this.active) {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      if (this.timeRemaining <= 0) {
        const finishedPayout = this.frenzyPayout;
        this.active = false;
        this.gauge = 0;
        this.frenzyPayout = 0;
        return { triggered: false, finished: true, finishedPayout };
      }
      return { triggered: false, finished: false, finishedPayout: 0 };
    }

    // Decay slowly (-2.5%/s) only when the player hesitates (> 1.4s without shredding)
    this.hesitationTimer += dt;
    if (this.hesitationTimer > 1.4 && this.gauge > 0) {
      this.gauge = Math.max(0, this.gauge - 2.5 * dt);
    }
    return { triggered: false, finished: false, finishedPayout: 0 };
  }
}
