import { toHealthCollector, healthEndpoint, type HealthCollector } from "./health.js";
import { newCollector, systemHost } from "./systemCollector.js";
import { newCoreCollector } from "../shared/collector.js";
import {
  Mode,
  type Collector,
  type CommonOptions,
  type Delivery,
  type ModeOptions,
} from "../shared/collectorTypes.js";
import type { Platform } from "../shared/envelope.js";
import type { StorageAdapter } from "../shared/storage.js";
import { flushWhenHidden, newLocalStorageAdapter, newWebLock } from "./web.js";

/**
 * The options of `newDesktopCollector`: those of `newCollector` with `storage` optional and a desktop `platform`. An
 * option left out or `undefined` takes its default.
 */
export type DesktopCollectorOptions = Omit<CommonOptions, "storage"> & {
  /** The operating system the app runs on, as the intake names it. */
  platform: typeof Platform.MacOs | typeof Platform.Windows | typeof Platform.Linux;
  /** The storage, the webview's `localStorage` by default. */
  storage?: StorageAdapter | undefined;
  /** A desktop product names no browser. */
  browser?: never;
  /** A desktop product sends no page. */
  getPage?: never;
} & Delivery &
  ModeOptions;

export interface DesktopHealthOptions {
  key: string;
  origin: string;
  platform: DesktopCollectorOptions["platform"];
  version: string;
  uiLanguage?: string;
  errorCodes?: readonly string[];
  onError?: (error: Error) => void;
}

/**
 * Returns a collector for a window of a desktop app, such as a Tauri webview. Its windows share the webview's
 * `localStorage` and Web Locks, so they keep one queue and one state. It sends the user's language from
 * `navigator.language`. The app passes its own `uiLanguage`. It sends `installed` and `updated` itself when they are
 * due, and sends what is queued each time the window turns hidden, as `flushWhenHidden` in `src/infra/web.ts` describes.
 */
export function newDesktopCollector<M extends Mode>(
  options: DesktopCollectorOptions & { mode: M },
): Collector<M>;
export function newDesktopCollector(options: DesktopCollectorOptions): Collector {
  const collector = newCollector(withWebviewDefaults(options));
  startInWindow(collector);
  return collector;
}

/**
 * Returns the app health collector for a window of a desktop app. The app's Artel channel is in health mode. It sends
 * `installed` and `updated` itself when they are due, so every window may build one.
 */
export function newDesktopHealthCollector({
  key,
  origin,
  platform,
  version,
  uiLanguage,
  errorCodes = [],
  onError,
}: DesktopHealthOptions): HealthCollector {
  const collector = newCoreCollector({
    host: systemHost(),
    options: withWebviewDefaults({
      key,
      endpoint: healthEndpoint(origin),
      mode: Mode.Anonymous,
      platform,
      version,
      uiLanguage,
      onError,
    }),
    health: { errorCodes: new Set(errorCodes) },
  });
  startInWindow(collector);
  return toHealthCollector(collector);
}

/** Returns the options with the webview's storage, lock and language where the app gives none. */
function withWebviewDefaults(options: DesktopCollectorOptions) {
  return {
    ...options,
    storage: options.storage ?? newLocalStorageAdapter(),
    lock: options.lock ?? newWebLock(),
    browserLanguage: options.browserLanguage ?? navigator.language,
  };
}

/** Marks the install and the version, and sends what is queued each time the window turns hidden. */
function startInWindow(collector: Collector): void {
  // A desktop app has no install event, so each start marks the install and the version. Both send once under the
  // lock, so every window may build a collector. The collector runs its calls in this order.
  void collector.installed();
  void collector.updated();
  flushWhenHidden(collector);
}
