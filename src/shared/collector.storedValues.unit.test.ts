import { describe, expect, it } from "vitest";
import { newHarness, RETRY_AT_KEY } from "#tests/harness.js";

describe("the quote of a planted value in a report", () => {
  it.each([
    ["long ASCII text", "x".repeat(100_000), `"${"x".repeat(63)}…`],
    ["exactly 64 JSON characters", "x".repeat(62), `"${"x".repeat(62)}"`],
    ["characters outside the BMP", "\u{1F600}".repeat(100), `"${"\u{1F600}".repeat(63)}…`],
  ])("quotes %s at a limit of 64 characters", async (_, stored, quote) => {
    const harness = newHarness();
    await harness.storage.set(RETRY_AT_KEY, stored);

    await harness.collector.track("a");
    await harness.collector.flush();

    expect(harness.errors).toEqual([
      new Error(
        `artel: the stored retry wait ${quote} is no time within five minutes, so the wait is five minutes`,
      ),
    ]);
  });
});
