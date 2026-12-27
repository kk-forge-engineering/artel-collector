import { describe, expect, it, vi } from "vitest";
import {
  newDesktopCollector,
  newDesktopHealthCollector,
  type DesktopCollectorOptions,
} from "./desktop.js";
import { newMemoryStorage } from "../shared/exports.js";
import { FakeClock } from "#tests/fakeClock.js";
import { FakeFetch } from "#tests/fakeFetch.js";
import { stubListenedPage } from "#tests/fakePage.js";
import { DESKTOP_KEY, ENDPOINT, storageKey, USER_ID, VERSION } from "#tests/harness.js";
import { fromUntypedHost } from "#tests/untypedHost.js";

const OPTIONS = {
  key: DESKTOP_KEY,
  version: VERSION,
  endpoint: ENDPOINT,
  platform: "macos",
} as const;

/**
 * Stubs a webview with `localStorage`, Web Locks and the language `de-DE`, and returns the stored items, the names of
 * the locks taken and the network the collector posts to.
 */
function stubWebview(): { items: Map<string, string>; lockNames: string[]; fetch: FakeFetch } {
  const items = new Map<string, string>();
  const lockNames: string[] = [];
  const fetch = new FakeFetch();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key),
    setItem: (key: string, value: string) => items.set(key, value),
  });
  vi.stubGlobal("navigator", {
    language: "de-DE",
    locks: {
      request: async (name: string, operation: () => Promise<unknown>) => (
        lockNames.push(name),
        operation()
      ),
    },
  });
  vi.stubGlobal("fetch", fetch.fetch);
  return { items, lockNames, fetch };
}

describe("newDesktopCollector", () => {
  it("sends what is queued when the window turns hidden, and listens to nothing else", async () => {
    const { fetch } = stubWebview();
    const { added, document } = stubListenedPage();
    const clock = new FakeClock("2026-10-29T10:00:00");

    const collector = newDesktopCollector({ ...OPTIONS, mode: "anonymous", clock });
    await clock.advance(0);
    await collector.track("report_exported");
    document.hide();
    await clock.advance(0);

    expect(added).toEqual(["visibilitychange"]);
    expect(fetch.eventNames).toEqual(["installed", "report_exported"]);
  });

  it("sends installed on its first start and updated on the first start of another version", async () => {
    const { fetch } = stubWebview();

    await newDesktopCollector({ ...OPTIONS, mode: "anonymous" }).flush();
    await newDesktopCollector({ ...OPTIONS, mode: "anonymous" }).flush();
    await newDesktopCollector({ ...OPTIONS, version: "4.3.0", mode: "anonymous" }).flush();

    expect(fetch.eventNames).toEqual(["installed", "updated"]);
  });

  it("sends its platform and the primary browser language, over localStorage and Web Locks", async () => {
    const { items, lockNames, fetch } = stubWebview();
    const usage = newDesktopCollector({ ...OPTIONS, mode: "anonymous" });

    await usage.track("report_exported");
    await usage.flush();

    const envelope = fetch.requests[0]?.envelope;
    expect(envelope).toMatchObject({
      key: DESKTOP_KEY,
      platform: "macos",
      version: VERSION,
      browser_language: "de",
    });
    expect(envelope).not.toHaveProperty("ui_language");
    expect(envelope).not.toHaveProperty("browser");
    expect(fetch.events[0]).not.toHaveProperty("page");
    expect([items.has(`artel.${DESKTOP_KEY}.queue`), lockNames.includes("artel")]).toEqual([
      true,
      true,
    ]);
  });

  it("sends the id, the full languages and no browser once the user is identified", async () => {
    const { fetch } = stubWebview();
    const usage = newDesktopCollector({
      ...OPTIONS,
      platform: "windows",
      mode: "identified",
      getId: () => USER_ID,
      uiLanguage: "fr-CA",
    });

    await usage.setState("identified");
    await usage.track("report_exported");
    await usage.flush();

    const envelope = fetch.requests.at(-1)?.envelope;
    expect(envelope).toMatchObject({
      platform: "windows",
      id: USER_ID,
      browser_language: "de-DE",
      ui_language: "fr-CA",
    });
    expect(envelope).not.toHaveProperty("browser");
  });

  it("takes the storage, lock and language it is given, and reads neither localStorage nor navigator", async () => {
    vi.stubGlobal("localStorage", undefined);
    vi.stubGlobal("navigator", undefined);
    const fetch = new FakeFetch();
    vi.stubGlobal("fetch", fetch.fetch);
    const locked: string[] = [];
    const errors: Error[] = [];
    const usage = newDesktopCollector({
      ...OPTIONS,
      platform: "linux",
      mode: "anonymous",
      storage: newMemoryStorage(),
      lock: async (operation) => (locked.push("own"), operation()),
      browserLanguage: "en-GB",
      onError: (error) => errors.push(error),
    });

    await usage.track("report_exported");
    await usage.flush();

    expect(fetch.requests[0]?.envelope).toMatchObject({
      platform: "linux",
      browser_language: "en",
    });
    expect([locked.length > 0, errors]).toEqual([true, []]);
  });

  it.each([
    [
      "no platform",
      { platform: undefined },
      "artel: platform undefined is not one the intake takes",
    ],
    ["no version", { version: undefined }, "artel: version undefined is not one the intake takes"],
    [
      "a site key",
      { key: "site-aa131n3j11" },
      "artel: a key of kind site does not take platform macos",
    ],
  ])("throws a TypeError for %s", (_, overrides, message) => {
    stubWebview();

    expect(() =>
      newDesktopCollector(
        fromUntypedHost<DesktopCollectorOptions>({ ...OPTIONS, mode: "anonymous", ...overrides }),
      ),
    ).toThrow(new TypeError(message));
  });

  it("throws where navigator is missing, unless the options pass browserLanguage", () => {
    vi.stubGlobal("navigator", undefined);

    expect(() =>
      newDesktopCollector({ ...OPTIONS, mode: "anonymous", storage: newMemoryStorage() }),
    ).toThrow(TypeError);
  });
});

describe("newDesktopHealthCollector", () => {
  const HEALTH_OPTIONS = {
    key: DESKTOP_KEY,
    version: VERSION,
    origin: "https://intake.example.com",
    platform: "macos",
    uiLanguage: "fr-CA",
    errorCodes: ["upload_failed"],
  } as const;
  const operation = { feature: "upload", entry: "editor", outcome: "ok", duration_ms: 42 } as const;

  it("sends installed and an operation to health with only the fields that health takes", async () => {
    const { fetch } = stubWebview();
    const health = newDesktopHealthCollector(HEALTH_OPTIONS);

    await health.record(operation);
    await health.flush();

    expect(fetch.eventNames).toEqual(["installed", "operation"]);
    expect(fetch.events[1]).toMatchObject({ params: operation });
    for (const { url, envelope } of fetch.requests) {
      expect(url).toBe("https://intake.example.com/v1/public/health");
      expect(envelope).toMatchObject({
        key: DESKTOP_KEY,
        platform: "macos",
        version: VERSION,
        ui_language: "fr",
      });
      expect(Object.keys(envelope).sort()).toEqual([
        "batch",
        "events",
        "key",
        "platform",
        "ui_language",
        "version",
      ]);
    }
  });

  it("sends what is queued when the window turns hidden", async () => {
    const { fetch } = stubWebview();
    const { document } = stubListenedPage();
    const health = newDesktopHealthCollector(HEALTH_OPTIONS);
    await health.flush();

    await health.record(operation);
    expect(fetch.eventNames).toEqual(["installed"]);
    document.hide();

    await vi.waitFor(() => expect(fetch.eventNames).toEqual(["installed", "operation"]));
  });

  it("clears stored forget requests on a test channel without sending them", async () => {
    const { items, fetch } = stubWebview();
    const key = "desktop-test-aa131n3j11";
    const forgets = storageKey("forgets", key);
    items.set(forgets, JSON.stringify([USER_ID]));

    await newDesktopHealthCollector({ ...HEALTH_OPTIONS, key }).flush();

    expect(items.get(forgets)).toBe("[]");
    expect(fetch.forgets).toEqual([]);
  });

  it("shows reports as off when startup cannot read the stored preference", async () => {
    stubWebview();
    await newDesktopHealthCollector(HEALTH_OPTIONS).setEnabled(false);
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("read failed");
    });

    const restarted = newDesktopHealthCollector(HEALTH_OPTIONS);

    expect(await restarted.isEnabled()).toBe(false);
  });

  it("sends nothing once it is switched off, and stays off after a restart", async () => {
    const { fetch } = stubWebview();
    const health = newDesktopHealthCollector(HEALTH_OPTIONS);
    await health.flush();
    const sentBefore = fetch.requests.length;

    await health.setEnabled(false);
    const restarted = newDesktopHealthCollector(HEALTH_OPTIONS);
    await restarted.record(operation);
    await restarted.flush();

    expect(await restarted.isEnabled()).toBe(false);
    expect(fetch.requests).toHaveLength(sentBefore);
  });

  it("sends at the next start what a closed window left in the queue, for its own platform only", async () => {
    const { items, fetch } = stubWebview();
    const { key, version } = HEALTH_OPTIONS;
    const storedEnvelope = (qid: string, platform: string) => ({
      qid,
      envelope: {
        key,
        platform,
        version,
        events: [
          { name: "operation", day: new Date().toLocaleDateString("sv"), params: operation },
        ],
      },
    });
    items.set(
      `artel.${key}.queue`,
      JSON.stringify([
        storedEnvelope("0123456789abcdef", "macos"),
        storedEnvelope("fedcba9876543210", "extension"),
      ]),
    );

    await newDesktopHealthCollector(HEALTH_OPTIONS).flush();

    expect(fetch.eventNames.filter((name) => name === "operation")).toHaveLength(1);
    expect(fetch.requests.map(({ envelope }) => envelope.platform)).not.toContain("extension");
  });

  it("refuses an error code that the product did not list", async () => {
    const { fetch } = stubWebview();
    const errors: string[] = [];
    const health = newDesktopHealthCollector({
      ...HEALTH_OPTIONS,
      onError: (error) => errors.push(error.message),
    });

    await health.record({ ...operation, outcome: "error", error_code: "other_failed" });
    await health.flush();

    expect(fetch.eventNames).toEqual(["installed"]);
    expect(errors).toEqual(["artel: expected a health operation with a result"]);
  });
});
