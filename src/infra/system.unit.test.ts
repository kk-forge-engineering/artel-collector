import { describe, expect, it } from "vitest";
import { systemClock, systemRandom } from "./system.js";

describe("the system clock", () => {
  it("runs a timer and accepts two cancellations after it fires", async () => {
    let fired = 0;
    const cancel = await new Promise<() => void>((resolve) => {
      const stop = systemClock.setTimeout(() => {
        fired++;
        resolve(stop);
      }, 1);
    });

    expect(fired).toBe(1);
    expect(() => {
      cancel();
      cancel();
    }).not.toThrow();
  });

  it("never runs a timer cancelled before it falls due", async () => {
    let fired = 0;
    const cancel = systemClock.setTimeout(() => fired++, 1);
    cancel();
    await new Promise<void>((resolve) => {
      systemClock.setTimeout(resolve, 2);
    });

    expect(fired).toBe(0);
  });
});

describe("the system random bytes", () => {
  it("gives as many bytes as asked, and different ones each call", () => {
    const first = systemRandom.bytes(16);
    expect(first).toHaveLength(16);
    expect(systemRandom.bytes(16)).not.toEqual(first);
  });
});
