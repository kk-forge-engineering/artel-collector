import {
  LifecycleEvent,
  type Envelope,
  type IdKind,
  type Platform,
  type UsageEvent,
} from "./envelope.js";
import { isLanguage, isVersion, primaryLanguage } from "./fields.js";
import { isHealthEvent } from "./health.js";
import { newRandomId, type Random } from "./random.js";
import { parseStringList, type StorageAdapter } from "./storage.js";

export const QUEUE_KEY = "queue";
/** Names the ids of the stored forget requests, a JSON list. */
const FORGETS_KEY = "forgets";
const MAX_ENVELOPE_EVENTS = 100;
/** Limits appends before sealing, leaving room under the 64 KiB keepalive and intake limit. */
const MAX_ENVELOPE_BYTES = 60_000;
const MAX_QUEUED_ENVELOPES = 20;
/**
 * The most `opted_out` envelopes the queue keeps. The cap of 20 never drops one, so without this limit opt-outs that
 * never went could fill the queue, and the cap would then drop every new envelope.
 */
const MAX_QUEUED_OPT_OUTS = 2;

export interface QueuedEnvelope {
  qid: string;
  /**
   * The request body the first seal stored. No event joins a sealed envelope. The intake may keep a request that failed
   * for the sender, and it drops a repeat only when the body is the same, byte for byte.
   */
  body?: string;
  /** The holder of the lease, so that no other context sends the envelope too. */
  leasedBy?: string;
  /** The time the lease ends, in epoch milliseconds. */
  leasedUntil?: number;
  /** Marks an envelope of a state with an id the product does not know yet. It waits for the id and goes with it. */
  awaitsId?: true;
  /** Marks the envelope of an `opted_out`, which the intake takes only alone. No other event joins it. */
  isOptOut?: true;
  envelope: Envelope;
}

/** The user that an envelope awaiting an id names, known once the product knows the id. */
export interface Identity {
  id: string;
  id_kind: IdKind;
  browser?: Envelope["browser"];
}

/** Holds a sealed envelope and the body each send attempt carries. */
export interface SealedEnvelope {
  envelope: Envelope;
  body: string;
  /** Whether an earlier seal stored the body, so a request may have carried it to the intake. */
  isRepeat: boolean;
}

/** Names the lease holder, the time of the call and the time the lease ends. Both times are in epoch milliseconds. */
export interface LeaseTerms {
  holder: string;
  now: number;
  until: number;
}

/** What a stored envelope must match for a health collector to send it. */
interface HealthChannel {
  key: string;
  platform: Platform;
  errorCodes: ReadonlySet<string>;
}

/**
 * Keeps envelopes and forget requests in storage until the intake takes them, so a host that stops, such as an idle
 * extension service worker, loses none. A method that drops envelopes resolves to those whose marks may go back: the
 * ones no seal stored a body for, since the intake may keep a request that failed for the sender. `removeId` resolves
 * to all of them.
 */
export interface Queue {
  /**
   * Appends to a matching open envelope within 100 events and 60 kB. Each opt-out stands alone.
   * Keeps the newest two opt-outs, then the newest others up to 20 total. Returns whether the last
   * envelope is full and the unsent non-opt-out envelopes dropped.
   */
  add(
    fields: Omit<Envelope, "events">,
    event: UsageEvent,
    options?: { awaitsId?: boolean },
  ): Promise<{ isFull: boolean; dropped: QueuedEnvelope[] }>;
  /**
   * Leases to `holder`, until `until`, every envelope no other holder has a current lease on. Resolves to them, oldest
   * first.
   */
  lease(terms: LeaseTerms): Promise<QueuedEnvelope[]>;
  /**
   * Seals one envelope before its request and extends the lease of `holder`. An envelope that awaits an id takes
   * `identity` first. The first seal stores the body, with the queue id as `batch`. Resolves to undefined when the
   * envelope is gone or another holder took it, as after an opt-out, a forget or an expired lease.
   */
  seal(
    qid: string,
    terms: LeaseTerms,
    mayLeave: (item: QueuedEnvelope) => Promise<boolean>,
    identity?: Identity,
  ): Promise<SealedEnvelope | undefined>;
  /** Drops an envelope the intake took or refused for good. */
  remove(qid: string): Promise<void>;
  /** Ends the lease of `holder` on these envelopes, which keep their place. */
  release(holder: string, qids: readonly string[]): Promise<void>;
  /**
   * Drops the envelopes that carry this id, as when the host forgets the user. Resolves to all of them, since the
   * intake deletes their events too.
   */
  removeId(id: string): Promise<QueuedEnvelope[]>;
  /**
   * Drops the envelopes that name a user or wait to, as when the user stops being identified. Resolves also to those
   * that a request carried under `forgottenId`, whose events the intake deletes.
   */
  removeIdentified(forgottenId?: string): Promise<QueuedEnvelope[]>;
  removeAllButOptOuts(key: string, platform: Platform): Promise<QueuedEnvelope[]>;
  /**
   * Drops envelopes from outside this health channel and all pending forget requests.
   */
  discardNonHealth(health: HealthChannel): Promise<QueuedEnvelope[]>;
  /** Stores the id of a forget request, unless it is stored already. */
  addForget(id: string): Promise<void>;
  /** Resolves to the ids of the stored forget requests, oldest first. */
  forgets(): Promise<string[]>;
  removeForget(id: string): Promise<void>;
  /** Checks for pending requests without changing storage. Reports a failed read of forget requests. */
  holdsRequests(): Promise<boolean>;
}

/** Returns a queue in `storage`. The caller holds a lock around each call. */
export function newQueue({
  storage,
  random,
  reportError,
}: {
  storage: StorageAdapter;
  /** Makes the queue ids. */
  random: Random;
  reportError: (error: unknown) => void;
}): Queue {
  /** Skips malformed items. Reports and clears a stored queue that is not a JSON list. */
  async function read(): Promise<QueuedEnvelope[]> {
    const queued = parseQueue(await storage.get(QUEUE_KEY));
    if (queued === undefined) {
      reportError(new Error("artel: the stored queue is not a JSON list, so it was dropped"));
      await write([]);
      return [];
    }
    return queued;
  }

  async function write(items: QueuedEnvelope[]): Promise<void> {
    await storage.set(QUEUE_KEY, JSON.stringify(items));
  }

  /**
   * Keeps the newest two `opted_out` envelopes, and then the newest other envelopes while the queue holds at most 20,
   * and reports what it drops. Returns the kept envelopes, and the other dropped ones that no request carried, since an
   * `opted_out` carries no marks.
   */
  function withinCaps(items: readonly QueuedEnvelope[]): {
    kept: QueuedEnvelope[];
    dropped: QueuedEnvelope[];
  } {
    const optOuts = items.filter((item) => item.isOptOut === true);
    const others = items.filter((item) => item.isOptOut !== true);
    const droppedOptOuts = optOuts.slice(0, -MAX_QUEUED_OPT_OUTS);
    const capacity = MAX_QUEUED_ENVELOPES - Math.min(optOuts.length, MAX_QUEUED_OPT_OUTS);
    const dropped = others.slice(0, -capacity);
    if (droppedOptOuts.length > 0) {
      reportError(
        new Error(
          `artel: the queue holds at most ${MAX_QUEUED_OPT_OUTS} opted_out envelopes, so the oldest ${droppedOptOuts.length} were dropped`,
        ),
      );
    }
    if (dropped.length > 0) {
      reportError(
        new Error(
          `artel: the queue holds at most ${MAX_QUEUED_ENVELOPES} envelopes, so the oldest ${dropped.length} were dropped`,
        ),
      );
    }
    const gone = new Set([...droppedOptOuts, ...dropped]);
    return { kept: items.filter((item) => !gone.has(item)), dropped: unsent(dropped) };
  }

  /** Returns the stored forget requests. Reports malformed text and treats it as empty. */
  async function readForgets(): Promise<string[]> {
    const ids = parseStringList(await storage.get(FORGETS_KEY));
    if (ids === undefined) {
      reportError(new Error("artel: stored forget requests are not a JSON list of strings"));
    }
    return ids ?? [];
  }

  async function writeForgets(ids: string[]): Promise<void> {
    await storage.set(FORGETS_KEY, JSON.stringify(ids));
  }

  /** Drops the envelopes `isDropped` picks and resolves to them. Writes nothing when it picks none. */
  async function removeWhere(
    isDropped: (item: QueuedEnvelope) => boolean,
  ): Promise<QueuedEnvelope[]> {
    const items = await read();
    const dropped = items.filter(isDropped);
    if (dropped.length > 0) {
      await write(items.filter((item) => !isDropped(item)));
    }
    return dropped;
  }

  return {
    add: async (fields, event, { awaitsId = false } = {}) => {
      const isOptOut = event.name === LifecycleEvent.OptedOut;
      const newItem = (): QueuedEnvelope => ({
        qid: newRandomId(random),
        ...(awaitsId && { awaitsId: true }),
        ...(isOptOut && { isOptOut: true }),
        envelope: { ...fields, events: [event] },
      });
      const items = await read();
      const last = items.at(-1);
      const isOpen =
        last !== undefined &&
        !isOptOut &&
        last.isOptOut !== true &&
        last.body === undefined &&
        (last.awaitsId === true) === awaitsId &&
        sameFields(last.envelope, fields) &&
        last.envelope.events.at(-1)?.day === event.day &&
        last.envelope.events.length < MAX_ENVELOPE_EVENTS &&
        fits(last.envelope, event);
      if (isOpen) {
        last.envelope.events.push(event);
      } else {
        items.push(newItem());
      }
      const { kept, dropped } = withinCaps(items);
      await write(kept);
      return { isFull: kept.at(-1)?.envelope.events.length === MAX_ENVELOPE_EVENTS, dropped };
    },

    lease: async (terms) => {
      const items = await read();
      const free = items.filter((item) => isFree(item, terms));
      if (free.length > 0) {
        for (const item of free) {
          item.leasedBy = terms.holder;
          item.leasedUntil = terms.until;
        }
        await write(items);
      }
      return free;
    },

    seal: async (qid, terms, mayLeave, identity) => {
      const items = await read();
      const item = items.find((candidate) => candidate.qid === qid);
      if (
        item === undefined ||
        !isFree(item, terms) ||
        !(await mayLeave(item)) ||
        (item.awaitsId === true && identity === undefined)
      ) {
        return undefined;
      }
      if (item.awaitsId === true && identity !== undefined) {
        item.envelope = {
          ...item.envelope,
          ...(identity.browser !== undefined && { browser: identity.browser }),
          id: identity.id,
          id_kind: identity.id_kind,
        };
        delete item.awaitsId;
      }
      const isRepeat = item.body !== undefined;
      const body = item.body ?? bodyOf(item);
      item.body = body;
      item.leasedBy = terms.holder;
      item.leasedUntil = terms.until;
      await write(items);
      return { envelope: item.envelope, body, isRepeat };
    },

    remove: async (qid) => write((await read()).filter((item) => item.qid !== qid)),

    release: async (holder, qids) => {
      let hasReleased = false;
      const items = (await read()).map((item) => {
        if (!qids.includes(item.qid) || item.leasedBy !== holder) {
          return item;
        }
        hasReleased = true;
        const { leasedBy: _holder, leasedUntil: _until, ...released } = item;
        return released;
      });
      if (hasReleased) {
        await write(items);
      }
    },

    removeId: (id) => removeWhere((item) => item.envelope.id === id),

    removeIdentified: async (forgottenId) =>
      (await removeWhere(namesUser)).filter(
        (item) => item.body === undefined || item.envelope.id === forgottenId,
      ),

    removeAllButOptOuts: async (key, platform) =>
      unsent(
        await removeWhere(
          (item) => item.isOptOut !== true || !isOptOutEnvelope(item, key, platform),
        ),
      ),
    discardNonHealth: async (health) => {
      const hasForgets = (await readForgets()).length > 0;
      const dropped = await removeWhere((item) => !isHealthEnvelope(item, health));
      if (hasForgets) {
        await writeForgets([]);
      }
      return unsent(dropped);
    },

    addForget: async (id) => {
      const ids = await readForgets();
      if (!ids.includes(id)) {
        await writeForgets([...ids, id]);
      }
    },

    forgets: readForgets,
    holdsRequests: async () => {
      if ((parseQueue(await storage.get(QUEUE_KEY))?.length ?? 0) > 0) {
        return true;
      }
      const stored = await storage.get(FORGETS_KEY).catch((error: unknown) => {
        reportError(error);
        return undefined;
      });
      return parseStringList(stored)?.length !== 0;
    },

    removeForget: async (id) =>
      writeForgets((await readForgets()).filter((stored) => stored !== id)),
  };
}

/** Returns valid items oldest first, or undefined when the stored queue is not a JSON list. */
export function parseQueue(stored: string | undefined): QueuedEnvelope[] | undefined {
  let queued: unknown;
  try {
    queued = JSON.parse(stored ?? "[]");
  } catch {
    // The caller reports a queue that is no list. The parser's message quotes the stored text, which may hold an id or
    // a page, so it goes nowhere.
  }
  return Array.isArray(queued) ? queued.filter(isQueuedEnvelope) : undefined;
}

/** Tells whether the envelope names a user or waits for the id that will. */
export function namesUser(item: QueuedEnvelope): boolean {
  return item.envelope.id !== undefined || item.awaitsId === true;
}

/** Returns the envelopes no seal stored a body for, which no request carried to the intake. */
function unsent(items: readonly QueuedEnvelope[]): QueuedEnvelope[] {
  return items.filter((item) => item.body === undefined);
}

/**
 * Tells whether `holder` may lease or seal the envelope. A lease that ends later than a new one would counts as ended:
 * the clock was set back, and the lease would otherwise hold the envelope for as long.
 */
function isFree(item: QueuedEnvelope, { holder, now, until }: LeaseTerms): boolean {
  const { leasedUntil } = item;
  return (
    leasedUntil === undefined ||
    item.leasedBy === holder ||
    leasedUntil <= now ||
    leasedUntil > until
  );
}

function sameFields(envelope: Envelope, fields: Omit<Envelope, "events">): boolean {
  const { events: _, ...envelopeFields } = envelope;
  return JSON.stringify(envelopeFields) === JSON.stringify(fields);
}

function bodyOf({ qid, envelope }: QueuedEnvelope): string {
  return JSON.stringify({ ...envelope, batch: qid });
}

function fits(envelope: Envelope, event: UsageEvent): boolean {
  const withEvent = { ...envelope, events: [...envelope.events, event] };
  return new TextEncoder().encode(JSON.stringify(withEvent)).length <= MAX_ENVELOPE_BYTES;
}

function isQueuedEnvelope(value: unknown): value is QueuedEnvelope {
  if (
    typeof value !== "object" ||
    value === null ||
    typeof Reflect.get(value, "qid") !== "string"
  ) {
    return false;
  }
  const envelope: unknown = Reflect.get(value, "envelope");
  if (typeof envelope !== "object" || envelope === null) {
    return false;
  }
  const events: unknown = Reflect.get(envelope, "events");
  return (
    Array.isArray(events) &&
    events.length > 0 &&
    events.every(
      (event: unknown) =>
        typeof event === "object" &&
        event !== null &&
        typeof Reflect.get(event, "name") === "string" &&
        typeof Reflect.get(event, "day") === "string",
    )
  );
}

function isPrimaryLanguage(value: unknown): boolean {
  return value === undefined || (isLanguage(value) && value === primaryLanguage(value));
}

function isAnonymousEnvelope(item: QueuedEnvelope, key: string, platform: Platform): boolean {
  const { envelope } = item;
  return (
    item.awaitsId !== true &&
    /^[0-9a-f]{16}$/.test(item.qid) &&
    envelope.key === key &&
    envelope.platform === platform &&
    isVersion(envelope.version) &&
    isPrimaryLanguage(envelope.ui_language) &&
    (item.body === undefined || item.body === bodyOf(item))
  );
}

/** Only a single anonymous opt-out may leave after consent is withdrawn. */
export function isOptOutEnvelope(item: QueuedEnvelope, key: string, platform: Platform): boolean {
  const { envelope } = item;
  const [event] = envelope.events;
  return (
    isAnonymousEnvelope(item, key, platform) &&
    isPrimaryLanguage(envelope.browser_language) &&
    Object.keys(envelope).every((name) =>
      ["key", "platform", "version", "ui_language", "browser_language", "events"].includes(name),
    ) &&
    envelope.events.length === 1 &&
    event?.name === LifecycleEvent.OptedOut &&
    Object.keys(event).length === 2
  );
}

function isHealthEnvelope(
  item: QueuedEnvelope,
  { key, platform, errorCodes }: HealthChannel,
): boolean {
  const { envelope } = item;
  return (
    isAnonymousEnvelope(item, key, platform) &&
    Object.keys(envelope).every((name) =>
      ["key", "platform", "version", "ui_language", "events"].includes(name),
    ) &&
    envelope.events.every((event) => isHealthEvent(event, errorCodes))
  );
}
