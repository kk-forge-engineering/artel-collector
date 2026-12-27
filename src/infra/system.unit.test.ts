import { describe, expect, it } from "vitest";
import { systemClock, systemRandom } from "./system.js";

describe("the system clock", () => {
  it("runs only the timer that was not cancelled", async () => {
    let fired = 0;
    const cancel = systemClock.setTimeout(() => fired++, 0);
    cancel();
    await new Promise<void>((resolve) => {
      systemClock.setTimeout(resolve, 0);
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
