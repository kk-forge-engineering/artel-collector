import { describe, expect, expectTypeOf, it } from "vitest";
import * as core from "./shared/exports.js";
import type {
  ActiveDaysBucket,
  AnalyticsState,
  Browser,
  Clock,
  Collector,
  CollectorOptions,
  CommonOptions,
  Delivery,
  EventParams,
  GetId,
  Lock,
  ModeOptions,
  StateOf,
  NavigatorFields,
  PageFields,
  StorageAdapter,
  TrackOptions,
  Transport,
  TransportResult,
  UninstallParams,
} from "./shared/exports.js";
import * as infra from "./infra/exports.js";
import type {
  DesktopCollectorOptions,
  DesktopHealthOptions,
  HealthCollector,
  HealthOperation,
  WebCollectorOptions,
} from "./infra/exports.js";
import * as extension from "./infra/chrome/exports.js";
import * as health from "./infra/chrome/health.js";
import type { HealthContentScriptCollector, HealthOptions } from "./infra/chrome/health.js";
import type { HealthSetting } from "./shared/healthSetting.js";
import * as setting from "./shared/healthSetting.js";
import type { ExtensionCollectorOptions } from "./infra/chrome/exports.js";
import * as testing from "./testing/exports.js";
import type { RecordedEvent, RecordingCollector } from "./testing/exports.js";
import { USER_ID, SITE_KEY } from "#tests/harness.js";

// This suite fails when a change removes or renames an export that README.md documents, or moves it to another entry
// point of package.json's `exports`. Products build on these names, so such a change needs a breaking release.
describe("the public API", () => {
  it("exports these values from each entry point", () => {
    expect(new Set(Object.keys(core))).toEqual(
      new Set([
        "ActiveDaysBucket",
        "AnalyticsState",
        "BrowserName",
        "checkEvent",
        "checkOptions",
        "isTestKey",
        "Mode",
        "Platform",
        "detectBrowser",
        "newMemoryStorage",
      ]),
    );
    expect(new Set(Object.keys(infra))).toEqual(
      new Set([
        "newCollector",
        "newDesktopCollector",
        "newDesktopHealthCollector",
        "newHttpTransport",
        "newLocalStorageAdapter",
        "newWebCollector",
        "newWebLock",
        "pageFields",
        "systemClock",
        "trackPageView",
        "trackPageViews",
      ]),
    );
    expect(new Set(Object.keys(extension))).toEqual(
      new Set([
        "forwardTrack",
        "newChromeStorageAdapter",
        "newContentScriptCollector",
        "newExtensionCollector",
      ]),
    );
    expect(new Set(Object.keys(health))).toEqual(
      new Set(["newHealthCollector", "newHealthContentScriptCollector"]),
    );
    expect(new Set(Object.keys(setting))).toEqual(new Set(["healthSetting"]));
    expect(new Set(Object.keys(testing))).toEqual(
      new Set(["newRecordingCollector", "queuedEvents"]),
    );
  });

  it("exports these types", () => {
    // Each name fails the type check once its export goes.
    expectTypeOf<
      [
        ActiveDaysBucket,
        Browser,
        Clock,
        Collector,
        CollectorOptions,
        CommonOptions,
        Delivery,
        DesktopCollectorOptions,
        DesktopHealthOptions,
        EventParams,
        ExtensionCollectorOptions,
        GetId,
        HealthCollector,
        HealthContentScriptCollector,
        HealthOperation,
        HealthOptions,
        HealthSetting,
        Lock,
        ModeOptions,
        NavigatorFields,
        StateOf<"anonymous">,
        PageFields,
        RecordedEvent,
        RecordingCollector,
        StorageAdapter,
        Transport,
        TransportResult,
        UninstallParams,
        WebCollectorOptions,
      ]
    >().not.toBeNever();
  });

  it("keeps the methods of a collector and the options every collector takes", () => {
    expectTypeOf<keyof Collector>().toEqualTypeOf<
      | "track"
      | "installed"
      | "updated"
      | "setState"
      | "getState"
      | "flush"
      | "forget"
      | "uninstallParams"
    >();
    expectTypeOf<keyof CommonOptions>().toEqualTypeOf<
      | "key"
      | "version"
      | "browserLanguage"
      | "uiLanguage"
      | "storage"
      | "sessionIdleMinutes"
      | "sendDelaySeconds"
      | "clock"
      | "lock"
      | "onError"
    >();
  });

  it("takes getId only in an identified channel, and a browser only with an id and from a web or extension product", () => {
    const base = {
      key: SITE_KEY,
      version: "1.0.0",
      storage: core.newMemoryStorage(),
      endpoint: "https://x",
    };
    const getId = (): string => USER_ID;
    const browser = { name: "chrome", major: 131 } as const;

    expectTypeOf({
      ...base,
      platform: "web",
      mode: "anonymous",
    } as const).toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
      mode: "identified",
      getId,
      browser,
    } as const).toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
      mode: "pseudonymous",
      browser,
    } as const).toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "macos",
      mode: "pseudonymous",
    } as const).toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "macos",
      mode: "identified",
      getId,
    } as const).toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
      mode: "anonymous",
      getId,
    } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
      mode: "pseudonymous",
      getId,
    } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
      mode: "anonymous",
      browser,
    } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
      mode: "identified",
    } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "macos",
      mode: "identified",
      getId,
      browser,
    } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "macos",
      mode: "pseudonymous",
      browser,
    } as const).not.toExtend<CollectorOptions>();
  });

  it("takes getPage only on platform web, the one platform that sends pages", () => {
    const base = {
      key: SITE_KEY,
      version: "1.0.0",
      storage: core.newMemoryStorage(),
      endpoint: "https://x",
    };
    const platformBase = {
      key: SITE_KEY,
      version: "1.0.0",
      endpoint: "https://x",
      mode: "anonymous",
    } as const;
    const getPage = (): PageFields => ({ page: "/a" });

    expectTypeOf({
      ...base,
      platform: "web",
      mode: "anonymous",
      getPage,
    } as const).toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "extension",
      mode: "anonymous",
      getPage,
    } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "macos",
      mode: "anonymous",
      getPage,
    } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({ ...platformBase, getPage }).toExtend<WebCollectorOptions>();
    expectTypeOf(platformBase).toExtend<ExtensionCollectorOptions>();
  });

  it("refuses getPage in extension options held in a variable, where no excess-property check runs", () => {
    const options = {
      key: SITE_KEY,
      endpoint: "https://x",
      mode: "anonymous" as const,
      getPage: () => ({ page: "/a" }),
    };

    expectTypeOf(options).not.toExtend<Parameters<typeof extension.newExtensionCollector>[0]>();
  });

  it("takes no options without a version, but in an extension, which reads the manifest", () => {
    const base = {
      key: SITE_KEY,
      storage: core.newMemoryStorage(),
      endpoint: "https://x",
      mode: "anonymous",
    } as const;
    const platformBase = { key: SITE_KEY, endpoint: "https://x", mode: "anonymous" } as const;

    expectTypeOf({ ...base, platform: "web" } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({ ...base, platform: "macos" } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({ ...base, platform: "extension" } as const).not.toExtend<CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
      version: "1.0.0",
    } as const).toExtend<CollectorOptions>();
    expectTypeOf(platformBase).not.toExtend<WebCollectorOptions>();
    expectTypeOf({ ...platformBase, version: "1.0.0" }).toExtend<WebCollectorOptions>();
    expectTypeOf(platformBase).toExtend<ExtensionCollectorOptions>();
  });

  it("takes the intake endpoint or a transport, one of the two", () => {
    const base = { key: SITE_KEY, version: "1.0.0", storage: core.newMemoryStorage() };
    const options = { ...base, platform: "web", mode: "anonymous" } as const;
    const transport = async (): Promise<number> => 204;

    expectTypeOf({ ...options, transport } as const).toExtend<CollectorOptions>();
    expectTypeOf({
      ...options,
      endpoint: "https://x",
      transport,
    } as const).not.toExtend<CollectorOptions>();
    expectTypeOf(options).not.toExtend<CollectorOptions>();
  });

  it("lets a collector take only the states up to its channel mode", () => {
    expectTypeOf<Parameters<Collector<"identified">["setState"]>[0]>().toEqualTypeOf<
      "opted_out" | "anonymous" | "pseudonymous" | "identified"
    >();
    expectTypeOf<Parameters<Collector<"pseudonymous">["setState"]>[0]>().toEqualTypeOf<
      "opted_out" | "anonymous" | "pseudonymous"
    >();
    expectTypeOf<Parameters<Collector<"anonymous">["setState"]>[0]>().toEqualTypeOf<
      "opted_out" | "anonymous"
    >();
    expectTypeOf<StateOf<"identified">>().toEqualTypeOf<AnalyticsState>();
    expectTypeOf<StateOf<"pseudonymous">>().toEqualTypeOf<
      "opted_out" | "anonymous" | "pseudonymous"
    >();
    expectTypeOf<StateOf<"anonymous">>().toEqualTypeOf<"opted_out" | "anonymous">();
    const options = {
      key: SITE_KEY,
      platform: "web",
      version: "1.0.0",
      storage: core.newMemoryStorage(),
    } as const;
    const anonymous = infra.newCollector({ ...options, endpoint: "https://x", mode: "anonymous" });
    const pseudonymous = infra.newCollector({
      ...options,
      endpoint: "https://x",
      mode: "pseudonymous",
    });
    expectTypeOf(anonymous).toEqualTypeOf<Collector<"anonymous">>();
    expectTypeOf(pseudonymous).toEqualTypeOf<Collector<"pseudonymous">>();
    // The functions are never called: a platform constructor reads its host's globals.
    const platformBase = {
      key: SITE_KEY,
      version: "1.0.0",
      endpoint: "https://x",
      mode: "pseudonymous",
    } as const;
    expectTypeOf(() => infra.newWebCollector(platformBase)).returns.toEqualTypeOf<
      Collector<"pseudonymous">
    >();
    expectTypeOf(() => extension.newExtensionCollector(platformBase)).returns.toEqualTypeOf<
      Collector<"pseudonymous">
    >();
    expectTypeOf(() =>
      infra.newDesktopCollector({ ...platformBase, platform: "linux" }),
    ).returns.toEqualTypeOf<Collector<"pseudonymous">>();
  });

  it("takes a mode known only at run time on every platform constructor", () => {
    expectTypeOf((options: CollectorOptions) =>
      infra.newCollector(options),
    ).returns.toEqualTypeOf<Collector>();
    expectTypeOf((options: WebCollectorOptions) =>
      infra.newWebCollector(options),
    ).returns.toEqualTypeOf<Collector>();
    expectTypeOf((options: ExtensionCollectorOptions) =>
      extension.newExtensionCollector(options),
    ).returns.toEqualTypeOf<Collector>();
    expectTypeOf((options: DesktopCollectorOptions) =>
      infra.newDesktopCollector(options),
    ).returns.toEqualTypeOf<Collector>();
  });

  it("takes only a desktop platform, and no browser or page, in desktop options", () => {
    const base = {
      key: SITE_KEY,
      version: "1.0.0",
      endpoint: "https://x",
      mode: "anonymous",
    } as const;

    expectTypeOf({ ...base, platform: "macos" } as const).toExtend<DesktopCollectorOptions>();
    expectTypeOf(base).not.toExtend<DesktopCollectorOptions>();
    expectTypeOf({ ...base, platform: "web" } as const).not.toExtend<DesktopCollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "linux",
      getPage: () => undefined,
    } as const).not.toExtend<DesktopCollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "linux",
      mode: "identified",
      getId: () => USER_ID,
      browser: { name: "chrome" },
    } as const).not.toExtend<DesktopCollectorOptions>();
  });

  it("gives a content script only track, so it can neither read nor change the user's analytics state", () => {
    expectTypeOf<keyof extension.ContentScriptCollector>().toEqualTypeOf<"track">();
    expectTypeOf(
      extension.newContentScriptCollector(),
    ).toEqualTypeOf<extension.ContentScriptCollector>();
    expectTypeOf(extension.newContentScriptCollector()).not.toHaveProperty("setState");
    expectTypeOf(extension.newContentScriptCollector()).not.toHaveProperty("getState");
  });

  it("gives a clock that owns its timers, with no handle whose type depends on the host", () => {
    // `Clock.setTimeout` returns a cancel function, not a timer handle. A timer handle is a number in the DOM typings and
    // an object in the Node typings, and a fake clock in a product's tests sees the Node ones. A cancel fits both.
    expectTypeOf<Clock>().toEqualTypeOf<{
      now(): number;
      setTimeout(callback: () => void, delayMs: number): () => void;
    }>();
  });

  it("gives every track, a content script's included, the options of a throttle", () => {
    expectTypeOf<Parameters<Collector["track"]>[2]>().toEqualTypeOf<TrackOptions | undefined>();
    expectTypeOf<Parameters<extension.ContentScriptCollector["track"]>[2]>().toEqualTypeOf<
      TrackOptions | undefined
    >();
    expectTypeOf<TrackOptions>().toEqualTypeOf<{ throttleMs?: number | undefined }>();
  });
});
