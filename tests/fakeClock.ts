import type { Clock } from "#src/shared/exports.js";

interface Timer {
  due: number;
  callback: () => void;
}

/**
 * A clock and its timers that a test moves by hand. The constructor and `setLocal` take local times, in the zone that
 * `vitest.config.ts` sets for the run. The collector reads calendar days in local time.
 */
export class FakeClock implements Clock {
  private current: number;
  private readonly timers = new Set<Timer>();

  constructor(localTime: string) {
    this.current = Date.parse(localTime);
  }

  readonly now = (): number => this.current;

  readonly setTimeout = (callback: () => void, delayMs: number): (() => void) => {
    const timer = { due: this.current + delayMs, callback };
    this.timers.add(timer);
    return () => {
      this.timers.delete(timer);
    };
  };

  /**
   * Moves the time forward by `ms` and fires each timer that falls due, in due order. After each timer, waits until the
   * work that timer started settles.
   */
  async advance(ms: number): Promise<void> {
    const target = this.current + ms;
    // Work the test started, such as an answer it just gave, settles first. On a real host, that work settles before
    // any timer fires.
    await settleWork();
    for (let timer = this.nextDue(target); timer !== undefined; timer = this.nextDue(target)) {
      this.timers.delete(timer);
      this.current = Math.max(this.current, timer.due);
      timer.callback();
      await settleWork();
    }
    this.current = target;
    await settleWork();
  }

  /**
   * Jumps the wall clock to a local time without firing timers, as on a device that sleeps. The next `advance` fires
   * each timer that is now overdue.
   */
  setLocal(localTime: string): void {
    this.current = Date.parse(localTime);
  }

  setUtc(utcTime: string): void {
    this.current = Date.parse(utcTime);
  }

  /** Drops every pending timer, as a host stopped mid-wait does. */
  dropTimers(): void {
    this.timers.clear();
  }

  /** Jumps the wall clock, forward or back, without firing timers. */
  jumpMinutes(minutes: number): void {
    this.current += minutes * 60_000;
  }

  private nextDue(target: number): Timer | undefined {
    let next: Timer | undefined;
    for (const timer of this.timers) {
      if (timer.due <= target && (next === undefined || timer.due < next.due)) {
        next = timer;
      }
    }
    return next;
  }
}

/**
 * Waits one turn of the host's real event loop. By then, the promises that the test or the fired timer started have
 * settled.
 */
function settleWork(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
