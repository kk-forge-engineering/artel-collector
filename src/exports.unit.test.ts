import { describe, expect, expectTypeOf, it } from "vitest";
import * as core from "@kk-forge/artel-collector";
import * as infra from "@kk-forge/artel-collector/infra";
import * as extension from "@kk-forge/artel-collector/infra/chrome";
import * as health from "@kk-forge/artel-collector/health";
import * as setting from "@kk-forge/artel-collector/health-setting";
import * as testing from "@kk-forge/artel-collector/testing";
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
        core.ActiveDaysBucket,
        core.Browser,
        core.Clock,
        core.Collector,
        core.CollectorOptions,
        core.CommonOptions,
        core.Delivery,
        infra.DesktopCollectorOptions,
        infra.DesktopHealthOptions,
        core.EventParams,
        extension.ExtensionCollectorOptions,
        health.HealthCollector,
        health.HealthOperation,
        core.GetId,
        infra.HealthCollector,
        health.HealthContentScriptCollector,
        infra.HealthOperation,
        health.HealthOptions,
        setting.HealthSetting,
        core.Lock,
        core.ModeOptions,
        core.NavigatorFields,
        core.StateOf<"anonymous">,
        core.PageFields,
        testing.RecordedEvent,
        testing.RecordingCollector,
        core.StorageAdapter,
        core.Transport,
        core.TransportResult,
        core.UninstallParams,
        infra.WebCollectorOptions,
      ]
    >().not.toBeNever();
  });

  it("keeps the methods of a collector and the options every collector takes", () => {
    expectTypeOf<keyof core.Collector>().toEqualTypeOf<
      | "track"
      | "installed"
      | "updated"
      | "setState"
      | "getState"
      | "flush"
      | "forget"
      | "uninstallParams"
    >();
    expectTypeOf<keyof core.CommonOptions>().toEqualTypeOf<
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
    const web = { ...base, platform: "web" } as const;
    const desktop = { ...base, platform: "macos" } as const;
    const getId = (): string => USER_ID;
    const browser = { name: "chrome", major: 131 } as const;

    const anonymous = { ...web, mode: "anonymous" } as const;
    const identified = { ...web, mode: "identified" } as const;
    const pseudonymous = { ...web, mode: "pseudonymous" } as const;
    const desktopIdentified = { ...desktop, mode: "identified", getId } as const;
    const desktopPseudonymous = { ...desktop, mode: "pseudonymous" } as const;

    expectTypeOf(anonymous).toExtend<core.CollectorOptions>();
    expectTypeOf({ ...identified, getId, browser }).toExtend<core.CollectorOptions>();
    expectTypeOf({ ...pseudonymous, browser }).toExtend<core.CollectorOptions>();
    expectTypeOf(desktopPseudonymous).toExtend<core.CollectorOptions>();
    expectTypeOf(desktopIdentified).toExtend<core.CollectorOptions>();

    expectTypeOf({ ...anonymous, getId }).not.toExtend<core.CollectorOptions>();
    expectTypeOf({ ...pseudonymous, getId }).not.toExtend<core.CollectorOptions>();
    expectTypeOf({ ...anonymous, browser }).not.toExtend<core.CollectorOptions>();
    expectTypeOf(identified).not.toExtend<core.CollectorOptions>();
    expectTypeOf({ ...desktopIdentified, browser }).not.toExtend<core.CollectorOptions>();
    expectTypeOf({ ...desktopPseudonymous, browser }).not.toExtend<core.CollectorOptions>();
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
    const getPage = (): core.PageFields => ({ page: "/a" });

    expectTypeOf({
      ...base,
      platform: "web",
      mode: "anonymous",
      getPage,
    } as const).toExtend<core.CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "extension",
      mode: "anonymous",
      getPage,
    } as const).not.toExtend<core.CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "macos",
      mode: "anonymous",
      getPage,
    } as const).not.toExtend<core.CollectorOptions>();
    expectTypeOf({ ...platformBase, getPage }).toExtend<infra.WebCollectorOptions>();
    expectTypeOf(platformBase).toExtend<extension.ExtensionCollectorOptions>();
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

    expectTypeOf({ ...base, platform: "web" } as const).not.toExtend<core.CollectorOptions>();
    expectTypeOf({ ...base, platform: "macos" } as const).not.toExtend<core.CollectorOptions>();
    expectTypeOf({ ...base, platform: "extension" } as const).not.toExtend<core.CollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
      version: "1.0.0",
    } as const).toExtend<core.CollectorOptions>();
    expectTypeOf(platformBase).not.toExtend<infra.WebCollectorOptions>();
    expectTypeOf({ ...platformBase, version: "1.0.0" }).toExtend<infra.WebCollectorOptions>();
    expectTypeOf(platformBase).toExtend<extension.ExtensionCollectorOptions>();
  });

  it("takes the intake endpoint or a transport, one of the two", () => {
    const base = { key: SITE_KEY, version: "1.0.0", storage: core.newMemoryStorage() };
    const options = { ...base, platform: "web", mode: "anonymous" } as const;
    const transport = async (): Promise<number> => 204;

    expectTypeOf({ ...options, transport } as const).toExtend<core.CollectorOptions>();
    expectTypeOf({
      ...options,
      endpoint: "https://x",
      transport,
    } as const).not.toExtend<core.CollectorOptions>();
    expectTypeOf(options).not.toExtend<core.CollectorOptions>();
  });

  it("lets a collector take only the states up to its channel mode", () => {
    expectTypeOf<Parameters<core.Collector<"identified">["setState"]>[0]>().toEqualTypeOf<
      "opted_out" | "anonymous" | "pseudonymous" | "identified"
    >();
    expectTypeOf<Parameters<core.Collector<"pseudonymous">["setState"]>[0]>().toEqualTypeOf<
      "opted_out" | "anonymous" | "pseudonymous"
    >();
    expectTypeOf<Parameters<core.Collector<"anonymous">["setState"]>[0]>().toEqualTypeOf<
      "opted_out" | "anonymous"
    >();
    expectTypeOf<core.StateOf<"identified">>().toEqualTypeOf<core.AnalyticsState>();
    expectTypeOf<core.StateOf<"pseudonymous">>().toEqualTypeOf<
      "opted_out" | "anonymous" | "pseudonymous"
    >();
    expectTypeOf<core.StateOf<"anonymous">>().toEqualTypeOf<"opted_out" | "anonymous">();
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
    expectTypeOf(anonymous).toEqualTypeOf<core.Collector<"anonymous">>();
    expectTypeOf(pseudonymous).toEqualTypeOf<core.Collector<"pseudonymous">>();
    // The functions are never called: a platform constructor reads its host's globals.
    const platformBase = {
      key: SITE_KEY,
      version: "1.0.0",
      endpoint: "https://x",
      mode: "pseudonymous",
    } as const;
    expectTypeOf(() => infra.newWebCollector(platformBase)).returns.toEqualTypeOf<
      core.Collector<"pseudonymous">
    >();
    expectTypeOf(() => extension.newExtensionCollector(platformBase)).returns.toEqualTypeOf<
      core.Collector<"pseudonymous">
    >();
    expectTypeOf(() =>
      infra.newDesktopCollector({ ...platformBase, platform: "linux" }),
    ).returns.toEqualTypeOf<core.Collector<"pseudonymous">>();
  });

  it("takes a mode known only at run time on every platform constructor", () => {
    expectTypeOf((options: core.CollectorOptions) =>
      infra.newCollector(options),
    ).returns.toEqualTypeOf<core.Collector>();
    expectTypeOf((options: infra.WebCollectorOptions) =>
      infra.newWebCollector(options),
    ).returns.toEqualTypeOf<core.Collector>();
    expectTypeOf((options: extension.ExtensionCollectorOptions) =>
      extension.newExtensionCollector(options),
    ).returns.toEqualTypeOf<core.Collector>();
    expectTypeOf((options: infra.DesktopCollectorOptions) =>
      infra.newDesktopCollector(options),
    ).returns.toEqualTypeOf<core.Collector>();
  });

  it("takes only a desktop platform, and no browser or page, in desktop options", () => {
    const base = {
      key: SITE_KEY,
      version: "1.0.0",
      endpoint: "https://x",
      mode: "anonymous",
    } as const;

    expectTypeOf({ ...base, platform: "macos" } as const).toExtend<infra.DesktopCollectorOptions>();
    expectTypeOf(base).not.toExtend<infra.DesktopCollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "web",
    } as const).not.toExtend<infra.DesktopCollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "linux",
      getPage: () => undefined,
    } as const).not.toExtend<infra.DesktopCollectorOptions>();
    expectTypeOf({
      ...base,
      platform: "linux",
      mode: "identified",
      getId: () => USER_ID,
      browser: { name: "chrome" },
    } as const).not.toExtend<infra.DesktopCollectorOptions>();
  });

  it("gives a content script only track, so it can neither read nor change the user's analytics state", () => {
    expectTypeOf<keyof extension.ContentScriptCollector>().toEqualTypeOf<"track">();
    expectTypeOf(
      extension.newContentScriptCollector(),
    ).toEqualTypeOf<extension.ContentScriptCollector>();
  });

  it("gives a clock that owns its timers, with no handle whose type depends on the host", () => {
    // `Clock.setTimeout` returns a cancel function, not a timer handle. A timer handle is a number in the DOM typings and
    // an object in the Node typings, and a fake clock in a product's tests sees the Node ones. A cancel fits both.
    expectTypeOf<core.Clock>().toEqualTypeOf<{
      now(): number;
      setTimeout(callback: () => void, delayMs: number): () => void;
    }>();
  });

  it("gives every track, a content script's included, the options of a throttle", () => {
    expectTypeOf<Parameters<core.Collector["track"]>[2]>().toEqualTypeOf<
      core.TrackOptions | undefined
    >();
    expectTypeOf<Parameters<extension.ContentScriptCollector["track"]>[2]>().toEqualTypeOf<
      core.TrackOptions | undefined
    >();
    expectTypeOf<core.TrackOptions>().toEqualTypeOf<{ throttleMs?: number | undefined }>();
  });
});
