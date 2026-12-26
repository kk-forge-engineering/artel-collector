import { daysBetween, formatDay, localDateAt, Period } from "./calendar.js";
import {
  LifecycleEvent,
  NON_USE_EVENTS,
  UNINSTALLED,
  type EventParams,
  type UsageEvent,
} from "./envelope.js";
import {
  activeDaysBucket,
  ageInDays,
  isLanguage,
  languageTag,
  newEvent,
  uninstalledParams,
} from "./fields.js";
import {
  accepted,
  checkedBuild,
  isUsableId,
  newBrowserReader,
  newStringStorage,
  quoted,
  reportTo,
  usableId,
} from "./hostInput.js";
import type { Clock } from "./clock.js";
import { newChannelStorage } from "./storage.js";
import { CollectionState, Mode, type Collector, type CollectorOptions } from "./collectorTypes.js";
import { isHealthOperation, OPERATION } from "./health.js";
import { acceptedEvent } from "./eventCheck.js";
import { newInstallState } from "./installState.js";
import { exclusive } from "./lock.js";
import { newOutbox } from "./outbox.js";
import { newPageReader, notePageReader, type PageRead, type PageReader } from "./page.js";
import { namesUser, type Identity, type QueuedEnvelope } from "./queue.js";
import {
  carriesPage,
  channelTakes,
  fieldsForState,
  isCollectionState,
  type StateFields,
} from "./stateFields.js";
import type { Random } from "./random.js";
import { newThrottle } from "./throttle.js";
import { transportsOf, type Transport } from "./transport.js";

const SESSION_IDLE_MINUTES = 10;
const SEND_DELAY_SECONDS = 5;

/** What the collector reads from its host: the time and timers, random bytes, and a transport to an address. */
export interface Host {
  clock: Clock;
  random: Random;
  /** Returns the transport that posts to `endpoint`, for a product that passes `endpoint` and no `transport`. */
  newTransport: (endpoint: string) => Transport;
}

interface CoreCollectorOptions {
  host: Host;
  /** The product's options. The core ignores their `clock`, so the caller puts that clock into `host`. */
  options: CollectorOptions;
  /**
   * Runs inside the lock each time the collector queues the first event of use of a local day, which adds the day to
   * the active days.
   */
  onNewDay?: () => void;
  /**
   * Makes the collector send only the events of the app health mode, with error codes from this list. The caller passes the mode
   * anonymous.
   */
  health?: { errorCodes: readonly string[] } | undefined;
}

/** Returns a collector that throws as `newCollector` in `src/infra/systemCollector.ts` describes. */
export function newCoreCollector({
  host,
  options,
  onNewDay,
  health,
}: CoreCollectorOptions): Collector {
  const product = checkedBuild(options);
  const healthErrorCodes = new Set(health?.errorCodes);
  const { mode } = options;
  const { clock, random } = host;
  const transports = transportsOf(options, host.newTransport);
  const storage = newChannelStorage(newStringStorage(options.storage), options.key);
  const reportError = (error: unknown): void => reportTo(options.onError, error);
  const lock = exclusive(options.lock);
  const getId = options.mode === Mode.Identified ? usableId(options.getId, reportError) : undefined;
  const readBrowser =
    options.mode === Mode.Anonymous ? undefined : newBrowserReader(options.browser, reportError);
  const browserLanguage = health
    ? undefined
    : accepted("browserLanguage", languageTag(options.browserLanguage), isLanguage, reportError);
  const uiLanguage = accepted(
    "uiLanguage",
    languageTag(options.uiLanguage),
    isLanguage,
    reportError,
  );
  const install = newInstallState({
    storage,
    sessionIdleMs: durationOr(options.sessionIdleMinutes, SESSION_IDLE_MINUTES) * 60_000,
    random,
    reportError,
  });
  const outbox = newOutbox({
    key: options.key,
    storage,
    lock,
    ...transports,
    // The current state decides the id, so an envelope names no user once the state has left the one it was recorded
    // in. The state can change in this or another context after the lease.
    identify: () => lock(async () => identityIn(await currentFields())),
    mayLeave: async (item) => {
      if (item.isOptOut === true) {
        return true;
      }
      const { recordsEvents, idKind } = await currentFields();
      return recordsEvents && (idKind !== undefined || !namesUser(item));
    },
    giveBack: (items) => giveBack(items),
    sendDelayMs: sendDelayMsOf(options),
    clock,
    random,
    reportError,
  });

  // The collector takes the page when a method is called, so a navigation before the event is recorded does not move
  // it. Only platform web asks `getPage`.
  const pages: PageReader | undefined = carriesPage(product)
    ? newPageReader({ getPage: options.getPage, reportError })
    : undefined;
  const pageOf = (name: string): PageRead | undefined => pages?.read(name);

  const throttle = newThrottle();

  // The install day is the local date of the first call of any method, so it waits on no particular event.
  let isInstallDayKnown = false;

  /**
   * Stores the install day, settles the stored state and schedules the first send, once per collector. The caller
   * holds the lock.
   */
  async function startOnce(): Promise<void> {
    if (isInstallDayKnown) {
      return;
    }
    await install.installDayOr(localDateAt(clock.now()));
    await settleStoredState();
    isInstallDayKnown = true;
    // The first send carries what an earlier run of the host left queued. A run stopped mid-send holds a lease, and its
    // events go with the first send after the lease runs out.
    outbox.sendSoon();
  }

  /**
   * Runs `operation` under the lock once the collector has started. Resolves to `fallback` after a failure, which it
   * reports. With `runsUnstarted` the operation runs also when the start fails, and the next call starts again.
   */
  function serialize<T>(
    operation: () => Promise<T>,
    fallback: T,
    { runsUnstarted = false } = {},
  ): Promise<T> {
    // Each operation reads and writes several storage keys. The lock keeps two events from both taking the same
    // first-of-day mark.
    return lock(async () => {
      try {
        await startOnce();
      } catch (error) {
        if (!runsUnstarted) {
          throw error;
        }
        reportError(error);
      }
      return operation();
    }).catch((error: unknown) => {
      reportError(error);
      return fallback;
    });
  }

  /** Gives back the marks of the dropped envelopes. */
  async function giveBack(items: readonly QueuedEnvelope[]): Promise<void> {
    await install.giveBack(items.map((item) => item.envelope));
  }

  /**
   * Stores the id an envelope names the user by. An id other than the last one means another user: the events of the
   * last one, and those that waited for an id after it, are dropped, so none goes under another user's id. The session
   * ends, so no session holds the events of two users.
   */
  async function noteId(id: string): Promise<void> {
    const last = await install.lastId();
    if (last === id) {
      return;
    }
    if (last !== undefined) {
      await giveBack(await outbox.discardIdentified());
      await install.endSession();
    }
    await install.setLastId(id);
  }

  /**
   * Resolves to the id the state of `fields` names the user by, with its kind and the browser, or to undefined while
   * there is none. The pseudonymous state's id is the install id, which the collector makes once. A new id counts as
   * another user, as `noteId` describes.
   */
  async function identityIn({ idKind }: StateFields): Promise<Identity | undefined> {
    if (idKind === undefined) {
      return undefined;
    }
    const id =
      idKind === CollectionState.Pseudonymous ? await install.installId() : await getId?.();
    if (id === undefined) {
      return undefined;
    }
    await noteId(id);
    const browser = readBrowser?.();
    return { id, id_kind: idKind, ...(browser !== undefined && { browser }) };
  }

  /**
   * Forgets the last id, as `forget` does, and drops the queued events that name the user or wait for an id. Deletes
   * the install id, so a later pseudonymous state takes a new one.
   */
  async function leaveIdentity(): Promise<void> {
    const last = await install.lastId();
    // The events go before the forget is stored. When the drop fails, no forget goes ahead of an event of the same id.
    await giveBack(await outbox.discardIdentified(last));
    if (isUsableId(last)) {
      await outbox.forget(last);
    }
    // The install id goes before the last id. A run that stops between them then keeps the last id, and the next run
    // leaves it again.
    await install.dropInstallId();
    await install.setLastId("");
  }

  /**
   * Stores `next` and leaves the id of `previous`, and resolves to whether `previous` had one. A change between the two
   * states with an id leaves first. A run that stops in between keeps the old state, so no event goes under the other
   * state's id. Any other change stores first, so an opt-out stays, and the next run leaves the id the stored state no
   * longer has.
   */
  async function storeState(previous: CollectionState, next: CollectionState): Promise<boolean> {
    const hadId = fieldsIn(previous).idKind !== undefined;
    const isSwitch = hadId && fieldsIn(next).idKind !== undefined;
    if (isSwitch) {
      await leaveIdentity();
    }
    await install.setState(next);
    if (hadId && !isSwitch) {
      await leaveIdentity();
    }
    return hadId;
  }

  /**
   * Finishes a change of state that a stopped run, a failed write or a change of the channel's mode left. Stores a state
   * this channel no longer takes as anonymous. Leaves the last id in a state without one, and drops the queue in the
   * opted_out state.
   */
  async function settleStoredState(): Promise<void> {
    const stored = await install.state();
    const isUntaken = isCollectionState(stored) && !takes(stored);
    if (isUntaken) {
      await install.setState(CollectionState.Anonymous);
    }
    const state = await currentState();
    await giveBack(
      await outbox.discardIncompatible(
        health && { key: options.key, platform: product.platform, errorCodes: healthErrorCodes },
      ),
    );
    if (isUntaken || (fieldsIn(state).idKind === undefined && isUsableId(await install.lastId()))) {
      if (health) {
        await install.dropInstallId();
        await install.setLastId("");
      } else {
        await leaveIdentity();
      }
    }
    if (state === CollectionState.OptedOut) {
      await giveBack(await outbox.discard());
    }
  }

  async function currentState(): Promise<CollectionState> {
    const stored = await install.state();
    // A state this channel does not take, or no stored state, reads as anonymous.
    return takes(stored) ? stored : CollectionState.Anonymous;
  }

  function takes(state: unknown): state is CollectionState {
    return channelTakes(mode, state);
  }

  /** Resolves to what the current state sends. */
  async function currentFields(): Promise<StateFields> {
    return fieldsIn(await currentState());
  }

  function fieldsIn(state: CollectionState): StateFields {
    return fieldsForState({ state, build: product, browserLanguage, uiLanguage });
  }

  /**
   * Queues the event for the current state, and resolves to whether it did. Does nothing in the opted_out state, or
   * when `takeMark` finds its install or version mark taken.
   */
  async function record({
    name,
    params,
    page,
    takeMark,
  }: {
    name: string;
    params?: EventParams | undefined;
    page: PageRead | undefined;
    takeMark?: (version: string) => Promise<boolean>;
  }): Promise<boolean> {
    const fields = await currentFields();
    if (!fields.recordsEvents) {
      return false;
    }
    const view = page === undefined ? undefined : pages?.view(page);
    // A second `page_view` of the same page in a row, as from two trackers or a change of the query, sends nothing.
    if (view?.isRepeatedView === true) {
      return false;
    }
    // A state with an id names the user once the id is known. Another user's id gives back the marks of the last user's
    // dropped events, the install and version marks included, before this event takes its own.
    const identity = await identityIn(fields);
    const productVersion = fields.product.version;
    // A `takeMark` that fails took no mark, so nothing goes back.
    if (takeMark !== undefined && !(await takeMark(productVersion))) {
      return false;
    }
    let event: UsageEvent | undefined;
    let dropped: QueuedEnvelope[];
    let isNewDay = false;
    try {
      const stamp = await install.stamp(clock.now(), {
        hasId: identity !== undefined,
        isUse: !NON_USE_EVENTS.includes(name),
      });
      isNewDay = stamp.first.includes(Period.Day);
      event = newEvent({
        name,
        // The `uninstalled` age gets the precision of the envelope's ages, so a state that sends no exact age does not
        // send one here.
        params:
          name === UNINSTALLED ? uninstalledParams(params, { isExact: fields.isAgeExact }) : params,
        stamp,
        page: fields.mayCarryPage ? view?.fields : undefined,
        isAgeExact: fields.isAgeExact,
      });
      const { browser, ...id } = identity ?? {};
      dropped = await outbox.add(
        {
          key: options.key,
          ...fields.product,
          ...(browser !== undefined && { browser }),
          ...(stamp.session !== undefined && { session: stamp.session }),
          ...id,
        },
        event,
        { awaitsId: fields.idKind !== undefined && identity === undefined },
      );
    } catch (error) {
      // A failure before the queue holds the event loses it. Its marks go back, so the next event of use takes them and the
      // day still counts. A failed stamp gave back its own first-of-period marks.
      await install.giveBack([
        {
          version: productVersion,
          events: [event ?? { name, day: formatDay(localDateAt(clock.now())) }],
        },
      ]);
      throw error;
    }
    view?.recorded();
    if (isNewDay) {
      onNewDay?.();
    }
    // The queue holds the event by now, so a failure here keeps its marks.
    await giveBack(dropped);
    return true;
  }

  /**
   * Queues one `opted_out` with no id, no browser, no first-of-period mark and no age, so that no count of active users
   * takes it.
   */
  async function recordOptOut(): Promise<void> {
    const fields = fieldsIn(CollectionState.OptedOut);
    const dropped = await outbox.add(
      { key: options.key, ...fields.product },
      { name: LifecycleEvent.OptedOut, day: formatDay(localDateAt(clock.now())) },
    );
    await giveBack(dropped);
  }

  async function flush(): Promise<void> {
    // Waiting for the queue of operations first lets an event tracked just before flush join this send.
    if (await serialize(async () => true, false)) {
      await outbox.send();
    }
  }

  /**
   * Schedules a send at construction when the storage holds requests, such as the events of a page or a window that
   * closed before its send. It runs `startOnce`, which settles the stored state before it schedules the send.
   */
  async function sendWhatIsLeft(): Promise<void> {
    await lock(async () => {
      // Startup reports a queue read failure on the next call that needs the queue.
      if (await outbox.holdsRequests().catch(() => false)) {
        await startOnce();
      }
    }).catch(reportError);
  }

  const collector: Collector = {
    track: async (name, given, trackOptions) => {
      const calledAt = clock.now();
      const event = acceptedEvent({ name, given, options: trackOptions, reportError });
      if (event === undefined) {
        return;
      }
      if (health && (name !== OPERATION || !isHealthOperation(event.params, healthErrorCodes))) {
        reportError(new TypeError("artel: expected a health operation with a result"));
        return;
      }
      const page = pageOf(name);
      await serialize(async () => {
        // The check and the mark run in the lock, so of two calls in quick turn only the first goes.
        const call = { name, throttleMs: event.throttleMs, now: calledAt };
        if (throttle.isDropped(call)) {
          return false;
        }
        const isRecorded = await record({ name, params: event.params, page });
        if (isRecorded) {
          throttle.went(call);
        }
        return isRecorded;
      }, false);
    },

    // The opted_out state takes no install mark. A user who starts collection again still sends `installed`.
    installed: async () => {
      const page = pageOf(LifecycleEvent.Installed);
      const takeMark = (productVersion: string): Promise<boolean> =>
        install.takeInstall(productVersion);
      await serialize(
        async () => record({ name: LifecycleEvent.Installed, page, takeMark }),
        false,
      );
    },

    updated: async () => {
      const page = pageOf(LifecycleEvent.Updated);
      const takeMark = (productVersion: string): Promise<boolean> =>
        install.takeVersion(productVersion);
      await serialize(async () => record({ name: LifecycleEvent.Updated, page, takeMark }), false);
    },

    setState: async (next) => {
      const change = async (): Promise<boolean> => {
        if (!takes(next)) {
          reportError(
            new TypeError(
              `artel: a channel of mode ${quoted(mode)} takes no state ${quoted(next)}`,
            ),
          );
          return false;
        }
        const previous = await currentState().catch(async (error: unknown) => {
          if (next === CollectionState.OptedOut) {
            await install.setState(next);
            isInstallDayKnown = false;
          }
          throw error;
        });
        // Finish pending cleanup before a later change can send old events. A new opt-out must be stored first.
        if (
          fieldsIn(previous).idKind === undefined &&
          (next !== CollectionState.OptedOut || previous === next)
        ) {
          await settleStoredState();
          // Events can wait for an id with no last id to leave.
          await giveBack(await outbox.discardIdentified());
        }
        if (previous === next) {
          return false;
        }
        const hadId = await storeState(previous, next);
        if (next === CollectionState.OptedOut) {
          // Events from before the opt-out that have not gone yet never go.
          await giveBack(await outbox.discard());
          if (!health) {
            await recordOptOut();
          }
        }
        // A new session keeps the intake from tying together events from before and after the change.
        await install.endSession();
        return hadId || (!health && next === CollectionState.OptedOut);
      };
      // A user who withdraws consent does so also when the storage fails at the start.
      const runsUnstarted = fieldsIn(next).idKind === undefined;
      const hasRequest = await serialize(change, false, { runsUnstarted });
      // The forget request and the opted_out go at once.
      if (hasRequest) {
        await flush();
      }
    },

    getState: () => serialize(currentState, CollectionState.Anonymous),

    flush,

    forget: async (id) => {
      // The intake refuses a forget of any other value, which no envelope carries as its id.
      if (!isUsableId(id)) {
        reportError(new TypeError("artel: forget takes an id of 1 to 64 characters"));
        return;
      }
      const hasRequest = await serialize(async () => {
        // The intake deletes the id's events, so each envelope of the id gives back its marks, sent or not.
        await giveBack(await outbox.forget(id));
        // The events that wait for an id after the last user are that user's, so they go with it. The next id counts
        // as another user, so the events that wait after the forget never go under it.
        if ((await install.lastId()) === id) {
          await giveBack(await outbox.discardIdentified());
          await install.forgetLastId();
        }
        return true;
      }, false);
      if (hasRequest) {
        await outbox.send();
      }
    },

    uninstallParams: () =>
      serialize(async () => {
        const fields = await currentFields();
        if (!fields.recordsEvents) {
          return undefined;
        }
        const today = localDateAt(clock.now());
        const age = Math.max(0, daysBetween(await install.installDayOr(today), today));
        return {
          ...fields.product,
          age_days: ageInDays(age, { isExact: fields.isAgeExact }),
          active_days: activeDaysBucket(await install.activeDays()),
        };
      }, undefined),
  };
  if (pages !== undefined) {
    notePageReader(collector, pages);
  }
  void sendWhatIsLeft();
  return collector;
}

/** Returns the longest an event waits in the queue before a send starts, as the options set it. */
export function sendDelayMsOf({
  sendDelaySeconds,
}: Pick<CollectorOptions, "sendDelaySeconds">): number {
  return durationOr(sendDelaySeconds, SEND_DELAY_SECONDS) * 1_000;
}

/** Returns `value`, or `fallback` for a duration that is no finite number from 0. */
function durationOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}
