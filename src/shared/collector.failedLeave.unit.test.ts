import { describe, expect, it } from "vitest";
import { AnalyticsState, Mode, type GetId, type StorageAdapter } from "./exports.js";
import { newHarness, QUEUE_KEY, USER_ID, type Harness } from "#tests/harness.js";

/**
 * Tracks `sent` and lets it go, then tracks `before`. Then moves the user to the anonymous state while the storage
 * refuses to write the queue, which it does until `repairStorage`. A restarted collector uses the same storage.
 */
async function newHarnessAfterFailedLeave(
  channel: { getId: GetId } | { mode: Mode },
): Promise<Harness & { repairStorage: () => void }> {
  const harness = newHarness(channel);
  let isQueueStuck = false;
  const failing: StorageAdapter = {
    get: (key) => harness.storage.get(key),
    set: async (key, value) => {
      if (isQueueStuck && key === QUEUE_KEY) {
        throw new Error("quota");
      }
      await harness.storage.set(key, value);
    },
  };
  const collector = harness.restart({ storage: failing });
  await collector.track("sent");
  await harness.settle();
  await collector.track("before");

  isQueueStuck = true;
  await collector.setState(AnalyticsState.Anonymous);
  return {
    ...harness,
    collector,
    restart: () => harness.restart({ storage: failing }),
    repairStorage: () => (isQueueStuck = false),
  };
}

describe("a change to anonymous that fails at the queue", () => {
  it.each([
    ["identified", { getId: () => USER_ID }],
    ["pseudonymous", { mode: Mode.Pseudonymous }],
  ])("sends no event that carries the %s id after it", async (_, channel) => {
    const harness = await newHarnessAfterFailedLeave(channel);

    harness.repairStorage();
    await harness.collector.track("after");
    await harness.settle();

    expect(await harness.collector.getState()).toBe("anonymous");
    expect(harness.errors).toEqual([new Error("quota")]);
    expect(harness.fetch.eventNames).toEqual(["sent", "after"]);
    expect(harness.fetch.requests.at(-1)?.envelope).not.toHaveProperty("id");
  });

  it("sends none of the old events when the same user is identified again", async () => {
    const harness = await newHarnessAfterFailedLeave({
      getId: () => USER_ID,
    });

    harness.repairStorage();
    await harness.collector.setState(AnalyticsState.Identified);
    await harness.collector.track("after");
    await harness.settle();

    expect(harness.fetch.eventNames).toEqual(["sent", "after"]);
    expect(harness.fetch.forgets.map(({ id }) => id)).toEqual([USER_ID]);
  });

  it("gives no id to an event that waited for one before the change", async () => {
    let id: string | undefined;
    const harness = await newHarnessAfterFailedLeave({
      getId: () => id,
    });

    harness.repairStorage();
    id = USER_ID;
    await harness.collector.setState(AnalyticsState.Identified);
    await harness.collector.track("after");
    await harness.settle();

    expect(harness.fetch.eventNames).toEqual(["after"]);
  });

  it("stores the anonymous state when the queue cannot be read, and sends nothing under the id after it", async () => {
    const harness = newHarness({ getId: () => USER_ID });
    let isQueueUnreadable = false;
    const collector = harness.restart({
      storage: {
        get: async (key) => {
          if (isQueueUnreadable && key === QUEUE_KEY) {
            throw new Error("read failed");
          }
          return harness.storage.get(key);
        },
        set: (key, value) => harness.storage.set(key, value),
      },
    });
    await collector.track("sent");
    await harness.settle();
    await collector.track("before");

    isQueueUnreadable = true;
    await collector.setState(AnalyticsState.Anonymous);
    isQueueUnreadable = false;
    await collector.track("after");
    await harness.settle();

    expect(await collector.getState()).toBe("anonymous");
    expect(harness.fetch.requests.map(({ envelope }) => envelope.id)).toEqual([USER_ID, undefined]);
  });

  it("stores an opt-out while the queue still cannot be written", async () => {
    const harness = await newHarnessAfterFailedLeave({ getId: () => USER_ID });

    await harness.collector.setState(AnalyticsState.OptedOut);

    expect(await harness.collector.getState()).toBe("opted_out");
  });

  it("stores an opt-out that is the first call of the next run while an event still waits for an id", async () => {
    const harness = await newHarnessAfterFailedLeave({ getId: () => undefined });

    const collector = harness.restart();
    await collector.setState(AnalyticsState.OptedOut);

    expect(await collector.getState()).toBe("opted_out");
  });

  it("empties the queue at a second opt-out when the first one could not", async () => {
    const harness = await newHarnessAfterFailedLeave({ getId: () => USER_ID });
    await harness.collector.setState(AnalyticsState.OptedOut);

    harness.repairStorage();
    await harness.collector.setState(AnalyticsState.OptedOut);

    expect(await harness.storage.get(QUEUE_KEY)).toBe("[]");
  });
});
