import { describe, expect, it } from "vitest";
import { newSharedLock } from "#tests/sharedLock.js";
import { AnalyticsState, Mode, type GetId, type StorageAdapter } from "./exports.js";
import {
  newHarness,
  QUEUE_KEY,
  SEND_DELAY_MS,
  STATE_KEY,
  storageKey,
  USER_ID,
  type Harness,
} from "#tests/harness.js";

/** Wraps `storage` so that a test can make every read or write of one key fail. */
function newBreakableStorage(storage: StorageAdapter) {
  const failing: { read?: string | undefined; write?: string | undefined } = {};
  const breakable: StorageAdapter = {
    get: async (key) => {
      if (key === failing.read) {
        throw new Error("read failed");
      }
      return storage.get(key);
    },
    set: async (key, value) => {
      if (key === failing.write) {
        throw new Error("quota");
      }
      await storage.set(key, value);
    },
  };
  return { storage: breakable, failing };
}

/**
 * Tracks `sent` and lets it go, then tracks `before`. Then moves the user to the anonymous state while the storage
 * refuses to write the queue, which it does until `repairStorage`. A restarted collector uses the same storage.
 */
async function newHarnessAfterFailedLeave(
  channel: { getId: GetId } | { mode: Mode },
): Promise<Harness & { repairStorage: () => void }> {
  const harness = newHarness(channel);
  const { storage, failing } = newBreakableStorage(harness.storage);
  const collector = harness.restart({ storage });
  await collector.track("sent");
  await harness.settle();
  await collector.track("before");

  failing.write = QUEUE_KEY;
  await collector.setState(AnalyticsState.Anonymous);
  return {
    ...harness,
    collector,
    restart: () => harness.restart({ storage }),
    repairStorage: () => (failing.write = undefined),
  };
}

describe("a change to anonymous that fails during cleanup", () => {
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

  it("sends the forget after the same withdrawal succeeds on retry", async () => {
    const harness = newHarness({ getId: () => USER_ID });
    const { storage, failing } = newBreakableStorage(harness.storage);
    const collector = harness.restart({ storage });
    await collector.track("before");
    await harness.settle();

    failing.write = storageKey("forgets");
    await collector.setState(AnalyticsState.Anonymous);
    expect(harness.errors).toEqual([new Error("quota")]);
    expect(harness.fetch.forgets).toEqual([]);

    failing.write = undefined;
    await collector.setState(AnalyticsState.Anonymous);
    await harness.clock.advance(SEND_DELAY_MS);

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

  it("drops events still waiting for the first id on restart", async () => {
    const harness = await newHarnessAfterFailedLeave({ getId: () => undefined });
    expect(await harness.storage.get(QUEUE_KEY)).toContain("before");

    harness.repairStorage();
    const collector = harness.restart();
    expect(await collector.getState()).toBe(AnalyticsState.Anonymous);

    expect(await harness.storage.get(QUEUE_KEY)).toBe("[]");
  });

  it("stores the anonymous state when the queue cannot be read, and sends nothing under the id after it", async () => {
    const harness = newHarness({ getId: () => USER_ID });
    const { storage, failing } = newBreakableStorage(harness.storage);
    const collector = harness.restart({ storage });
    await collector.track("sent");
    await harness.settle();
    await collector.track("before");

    failing.read = QUEUE_KEY;
    await collector.setState(AnalyticsState.Anonymous);
    failing.read = undefined;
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

  it("empties the queue at a second opt-out when the first one could not", async () => {
    const harness = await newHarnessAfterFailedLeave({ getId: () => USER_ID });
    await harness.collector.setState(AnalyticsState.OptedOut);

    harness.repairStorage();
    await harness.collector.setState(AnalyticsState.OptedOut);

    expect(await harness.storage.get(QUEUE_KEY)).toBe("[]");
  });

  it("stores an opt-out that is the first call of the next run while the queue still cannot be written", async () => {
    const harness = await newHarnessAfterFailedLeave({ getId: () => USER_ID });

    const collector = harness.restart();
    await collector.setState(AnalyticsState.OptedOut);
    harness.repairStorage();
    await collector.track("after");
    await harness.settle();

    expect(await collector.getState()).toBe("opted_out");
    expect(harness.fetch.eventNames).toEqual(["sent"]);
    expect(harness.fetch.forgets.map(({ id }) => id)).toEqual([USER_ID]);
  });
});

describe("a first call of a run that withdraws consent when storage fails", () => {
  it.each([AnalyticsState.OptedOut, AnalyticsState.Anonymous])(
    "stores the state %s",
    async (state) => {
      const harness = newHarness({ getId: () => USER_ID });
      await harness.collector.track("before");
      const { storage, failing } = newBreakableStorage(harness.storage);
      const collector = harness.restart({ storage });
      failing.read = QUEUE_KEY;

      await collector.setState(state);

      expect(await harness.storage.get(STATE_KEY)).toBe(state);
    },
  );

  it("stores an opt-out when the state cannot be read", async () => {
    const harness = newHarness({ getId: () => USER_ID });
    await harness.collector.track("sent");
    await harness.settle();
    await harness.collector.track("before");
    const { storage, failing } = newBreakableStorage(harness.storage);
    const collector = harness.restart({ storage });
    await harness.clock.advance(0);

    failing.read = STATE_KEY;
    await collector.setState(AnalyticsState.OptedOut);

    expect(await harness.storage.get(STATE_KEY)).toBe("opted_out");
    expect(harness.errors).toEqual([new Error("read failed")]);
    expect(await harness.storage.get(QUEUE_KEY)).toContain("before");
    expect(await harness.storage.get(storageKey("last_id"))).toBe(USER_ID);

    failing.read = undefined;
    expect(await collector.getState()).toBe("opted_out");
    expect(await harness.storage.get(QUEUE_KEY)).toBe("[]");
    expect(await harness.storage.get(storageKey("last_id"))).toBe("");
    await harness.settle();
    expect(harness.fetch.eventNames).toEqual(["sent"]);
    expect(harness.fetch.forgets.map(({ id }) => id)).toEqual([USER_ID]);
  });

  it("sends the forget at once when only the first read of the run fails", async () => {
    const harness = newHarness({ getId: () => USER_ID });
    await harness.collector.track("sent");
    await harness.settle();
    let isFirstRead = true;
    const collector = harness.restart({
      storage: {
        get: async (key) => {
          if (isFirstRead && key === storageKey("install_day")) {
            isFirstRead = false;
            throw new Error("read failed");
          }
          return harness.storage.get(key);
        },
        set: (key, value) => harness.storage.set(key, value),
      },
    });

    await collector.setState(AnalyticsState.Anonymous);

    expect(harness.fetch.forgets.map(({ id }) => id)).toEqual([USER_ID]);
  });
});

describe("a change between the two states with an id whose queue write fails", () => {
  it.each([
    ["names the user", USER_ID],
    ["waits for the id", undefined],
  ])("sends no forget before an event that %s", async (_, idBefore) => {
    let id: string | undefined = USER_ID;
    const harness = newHarness({ getId: () => id });
    const { storage, failing } = newBreakableStorage(harness.storage);
    const collector = harness.restart({ storage });
    await collector.track("sent");
    await harness.settle();
    id = idBefore;
    await collector.track("before");

    failing.write = QUEUE_KEY;
    await collector.setState(AnalyticsState.Pseudonymous);
    failing.write = undefined;
    id = USER_ID;
    await harness.settle();

    expect(await collector.getState()).toBe("identified");
    expect(harness.fetch.eventNames).toEqual(["sent", "before"]);
    expect(harness.fetch.forgets).toEqual([]);
  });

  it("gives back the marks of the dropped events when storing the forget fails", async () => {
    const harness = newHarness({ getId: () => USER_ID });
    const { storage, failing } = newBreakableStorage(harness.storage);
    const collector = harness.restart({ storage });
    await collector.track("before");

    failing.write = storageKey("forgets");
    await collector.setState(AnalyticsState.Pseudonymous);
    failing.write = undefined;
    await collector.track("after");
    await harness.settle();

    expect(harness.fetch.events).toMatchObject([
      { name: "after", first: ["day", "week", "month", "quarter", "year"] },
    ]);
  });
});

describe("a change between the two states with an id whose session write fails", () => {
  it.each(["in the same run", "after a restart"])(
    "starts another session when retried %s",
    async (retry) => {
      const harness = newHarness({ getId: () => USER_ID });
      const { storage, failing } = newBreakableStorage(harness.storage);
      const collector = harness.restart({ storage });
      await collector.track("before");
      await harness.settle();

      failing.write = storageKey("session");
      await collector.setState(AnalyticsState.Pseudonymous);
      expect(harness.errors).toEqual([new Error("quota")]);
      failing.write = undefined;

      const resumed = retry === "after a restart" ? harness.restart({ storage }) : collector;
      await resumed.setState(AnalyticsState.Pseudonymous);
      await resumed.track("after");
      await harness.settle();

      expect(harness.fetch.eventNames).toEqual(["before", "after"]);
      const [before, after] = harness.fetch.requests.map(({ envelope }) => envelope);
      expect(after?.id_kind).toBe(AnalyticsState.Pseudonymous);
      expect(after?.session).toMatch(/^[\da-z]{12}$/);
      expect(after?.session).not.toBe(before?.session);
    },
  );
});

describe("a forget interrupted after the request was stored", () => {
  it("drops an already leased event when another context forgets the user during a send", async () => {
    const harness = newHarness({ getId: () => USER_ID, lock: newSharedLock() });
    const { storage, failing } = newBreakableStorage(harness.storage);
    const other = harness.restart({ storage });
    const sender = harness.restart({
      transport: async (body) => {
        const answer = await harness.transport(body);
        if (harness.fetch.requests.length === 1) {
          failing.read = QUEUE_KEY;
          await other.forget(USER_ID);
          failing.read = undefined;
        }
        return answer;
      },
    });
    await sender.track("in_flight");
    harness.clock.jumpMinutes(11);
    await sender.track("leased");

    await sender.flush();
    await other.flush();

    expect(harness.errors).toEqual([new Error("read failed")]);
    expect(harness.fetch.eventNames).toEqual(["in_flight"]);
    expect(harness.fetch.forgets.map(({ id }) => id)).toEqual([USER_ID]);
  });

  it.each(["timer", "restart", "another active collector"])(
    "removes old events before delivery by %s",
    async (sender) => {
      let id: string | undefined = USER_ID;
      const harness = newHarness({ getId: () => id, lock: newSharedLock() });
      const { storage, failing } = newBreakableStorage(harness.storage);
      const collector = harness.restart({ storage });
      await harness.collector.getState();
      await collector.track("before");
      id = undefined;
      await collector.track("waiting");

      failing.write = QUEUE_KEY;
      await collector.forget(USER_ID);
      failing.write = undefined;
      expect(harness.errors).toEqual([new Error("quota")]);
      expect(await storage.get(storageKey("forgets"))).toBe(JSON.stringify([USER_ID]));

      id = USER_ID;
      if (sender === "timer") {
        await harness.clock.advance(0);
      }
      const resumed = sender === "restart" ? harness.restart() : harness.collector;
      await resumed.track("after");
      await resumed.flush();

      expect(harness.fetch.forgets.map(({ id }) => id)).toEqual([USER_ID]);
      expect(harness.fetch.events).toMatchObject([
        { name: "after", first: ["day", "week", "month", "quarter", "year"] },
      ]);
    },
  );
});

describe("storage failures", () => {
  it("forgets locally with a test key even when the forget list cannot be read", async () => {
    const key = "extension-test-aa131n3j11";
    const harness = newHarness({ key, getId: () => USER_ID });
    const { storage, failing } = newBreakableStorage(harness.storage);
    const collector = harness.restart({ storage });
    await collector.track("before");

    failing.read = storageKey("forgets", key);
    await collector.forget(USER_ID);
    failing.read = undefined;
    await collector.track("after");
    await collector.flush();

    expect(harness.fetch.eventNames).toEqual(["after"]);
    expect(harness.fetch.forgets).toEqual([]);
    expect(harness.errors).toEqual([]);
  });

  it("frees space for a forget on restart by dropping the user's queued events", async () => {
    const harness = newHarness({ getId: () => USER_ID });
    const storage: StorageAdapter = {
      get: (key) => harness.storage.get(key),
      set: async (key, value) => {
        if (key === storageKey("forgets") && (await harness.storage.get(QUEUE_KEY)) !== "[]") {
          throw new Error("quota");
        }
        await harness.storage.set(key, value);
      },
    };
    const collector = harness.restart({ storage });
    await collector.track("before");
    await collector.forget(USER_ID);
    expect(harness.errors).toEqual([new Error("quota")]);

    await harness.restart({ storage }).flush();

    expect(harness.fetch.forgets.map(({ id }) => id)).toEqual([USER_ID]);
    expect(harness.fetch.eventNames).toEqual([]);
    expect(harness.errors).toEqual([new Error("quota")]);
  });

  it("recovers the last id on opt-out when storing a forget failed", async () => {
    const harness = newHarness({ getId: () => USER_ID });
    const { storage, failing } = newBreakableStorage(harness.storage);
    const collector = harness.restart({ storage });
    await collector.track("sent");
    await collector.flush();

    failing.write = storageKey("forgets");
    await collector.forget(USER_ID);
    expect(harness.errors).toEqual([new Error("quota")]);

    failing.write = undefined;
    await collector.setState(AnalyticsState.OptedOut);

    expect(harness.fetch.forgets.map(({ id }) => id)).toEqual([USER_ID]);
  });
});
