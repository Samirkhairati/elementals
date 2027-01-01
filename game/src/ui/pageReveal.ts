/** How much of a page of text is shown while it is typed out, letter by letter (`letterMs`, 0 = at once) and with its pauses. */
export class PageReveal {
  private readonly length: number;
  private readonly pauses: readonly { at: number; ms: number }[];
  private readonly letterMs: number;
  private count = 0;
  private nextPause = 0;
  /** What is left of the pause it is in. */
  private waiting = 0;
  /** Time toward the next letter. */
  private carry = 0;

  constructor(length: number, pauses: readonly { at: number; ms: number }[], letterMs: number) {
    this.length = length;
    this.pauses = pauses;
    this.letterMs = letterMs;
    this.update(0);
  }

  /** Characters shown. */
  public get shown(): number {
    return this.count;
  }

  public get done(): boolean {
    return this.count >= this.length;
  }

  /** Shows all of it. */
  public finish(): void {
    this.count = this.length;
  }

  /** `ms` later. Returns whether more is shown. */
  public update(ms: number): boolean {
    const before = this.count;
    let left = ms;
    while (!this.done) {
      if (this.waiting > 0) {
        const used = Math.min(this.waiting, left);
        this.waiting -= used;
        left -= used;
        if (this.waiting > 0) break;
      }
      const pause = this.pauses[this.nextPause];
      if (pause && pause.at <= this.count) {
        this.waiting = pause.ms;
        this.nextPause++;
        continue;
      }
      const until = Math.min(this.length, pause?.at ?? this.length);
      if (this.letterMs <= 0) {
        this.count = until;
        continue;
      }
      this.carry += left;
      const letters = Math.min(until - this.count, Math.floor(this.carry / this.letterMs));
      this.count += letters;
      this.carry -= letters * this.letterMs;
      left = 0;
      if (this.count < until) break;
      left = this.carry;
      this.carry = 0;
    }
    return this.count !== before;
  }
}
