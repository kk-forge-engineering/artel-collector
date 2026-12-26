import { describe, expect, it, vi } from "vitest";
import { newChromeStorageAdapter, newExtensionCollector } from "./extension.js";
import { newMemoryStorage } from "../../shared/exports.js";
import { FakeClock } from "#tests/fakeClock.js";
import { FakeFetch } from "#tests/fakeFetch.js";
import { ENDPOINT, KEY, USER_ID } from "#tests/harness.js";
import { stubChrome, stubServiceWorker, type FakeChrome } from "#tests/fakeChrome.js";
import { stubListenedPage } from "#tests/fakePage.js";

describe("newChromeStorageAdapter", () => {
  it("keeps string values in chrome.storage.local and answers undefined for others", async () => {
    const chrome = stubChrome();
    const storage = newChromeStorageAdapter();

    await storage.set("artel.session", "k3j9x2m1qa0b");
    chrome.items.set("artel.number", 1);

    expect(await storage.get("artel.session")).toBe("k3j9x2m1qa0b");
    expect(await storage.get("artel.number")).toBeUndefined();
    expect(await storage.get("artel.missing")).toBeUndefined();
  });

  it("rejects outside an extension, so the collector reports it", async () => {
    vi.stubGlobal("chrome", undefined);

    await expect(newChromeStorageAdapter().get("artel.session")).rejects.toThrow(
      "chrome extension API",
    );
  });
});

describe("newExtensionCollector", () => {
  /**
   * Stubs a Chrome 131 worker with no Web Locks, and returns the fake Chrome and the network the collector posts to.
   */
  function stubWorker(): { chrome: FakeChrome; fetch: FakeFetch } {
    const chrome = stubChrome();
    const fetch = new FakeFetch();
    vi.stubGlobal("fetch", fetch.fetch);
    vi.stubGlobal("navigator", {
      language: "pt-BR",
      userAgentData: { brands: [{ brand: "Google Chrome", version: "131" }] },
    });
    return { chrome, fetch };
  }

  it("sends the manifest version and the primary browser language, over chrome.storage.local", async () => {
    const { chrome, fetch } = stubWorker();
    const errors: Error[] = [];
    const usage = newExtensionCollector({
      key: KEY,
      endpoint: ENDPOINT,
      mode: "anonymous",
      onError: (error) => errors.push(error),
    });

    await usage.track("report_exported");
    await usage.flush();

    expect(chrome.accessLevels).toEqual([{ accessLevel: "TRUSTED_CONTEXTS" }]);
    const envelope = fetch.requests[0]?.envelope;
    expect(envelope).toMatchObject({
      key: KEY,
      platform: "extension",
      version: "3.1.0",
      browser_language: "pt",
    });
    expect(envelope).not.toHaveProperty("id");
    expect(envelope).not.toHaveProperty("browser");
    expect(envelope).not.toHaveProperty("ui_language");
    expect(errors).toEqual([]);
    expect(chrome.items.size).toBeGreaterThan(0);
  });

  it("sends the id, the browser and the full languages once the user is identified", async () => {
    const { fetch } = stubWorker();
    const usage = newExtensionCollector({
      key: KEY,
      endpoint: ENDPOINT,
      mode: "identified",
      getId: () => USER_ID,
      uiLanguage: "fr-CA",
    });

    await usage.setState("identified");
    await usage.track("report_exported");
    await usage.flush();

    expect(fetch.requests[0]?.envelope).toMatchObject({
      browser_language: "pt-BR",
      ui_language: "fr-CA",
      browser: { name: "chrome", major: 131 },
      id: USER_ID,
    });
  });

  it("detects the browser in the pseudonymous state too", async () => {
    const { fetch } = stubWorker();
    const usage = newExtensionCollector({ key: KEY, endpoint: ENDPOINT, mode: "pseudonymous" });

    await usage.setState("pseudonymous");
    await usage.track("report_exported");
    await usage.flush();

    expect(fetch.requests[0]?.envelope).toMatchObject({
      id_kind: "pseudonymous",
      browser: { name: "chrome", major: 131 },
    });
  });

  it("takes the version it is given over the manifest one, and reads no manifest for it", async () => {
    const { chrome, fetch } = stubWorker();
    chrome.runtime.getManifest = () => {
      throw new Error("getManifest not implemented");
    };
    const usage = newExtensionCollector({
      key: KEY,
      version: "3.1.0-beta.2",
      endpoint: ENDPOINT,
      mode: "anonymous",
    });

    await usage.track("report_exported");
    await usage.flush();

    expect(fetch.requests[0]?.envelope.version).toBe("3.1.0-beta.2");
  });

  it("takes the manifest version and chrome.storage.local for a version and a storage given as undefined", async () => {
    const { chrome, fetch } = stubWorker();
    const usage = newExtensionCollector({
      key: KEY,
      version: undefined,
      storage: undefined,
      endpoint: ENDPOINT,
      mode: "anonymous",
    });

    await usage.track("report_exported");
    await usage.flush();

    expect(fetch.requests[0]?.envelope.version).toBe("3.1.0");
    expect(chrome.items.size).toBeGreaterThan(0);
  });

  it("sends no interface language outside Chrome with a version and custom storage", async () => {
    vi.stubGlobal("chrome", undefined);
    const fetch = new FakeFetch();
    vi.stubGlobal("fetch", fetch.fetch);
    vi.stubGlobal("navigator", { language: "pt-BR" });
    const usage = newExtensionCollector({
      key: KEY,
      version: "3.1.0",
      endpoint: ENDPOINT,
      mode: "anonymous",
      storage: newMemoryStorage(),
    });

    await usage.track("report_exported");
    await usage.flush();

    expect(fetch.requests[0]?.envelope).toMatchObject({ platform: "extension", version: "3.1.0" });
    expect(fetch.requests[0]?.envelope).not.toHaveProperty("ui_language");
  });

  it("keeps platform extension when the options carry another platform, which their type leaves out", async () => {
    const { fetch } = stubWorker();
    const desktop = { platform: "macos" } as const;
    const usage = newExtensionCollector({
      ...desktop,
      key: KEY,
      endpoint: ENDPOINT,
      mode: "anonymous",
    });

    await usage.track("report_exported");
    await usage.flush();

    expect(fetch.requests[0]?.envelope.platform).toBe("extension");
  });
});

describe("the access level of chrome.storage.local", () => {
  it.each([
    ["an extension page", false],
    ["the service worker", true],
  ])("adds no listener to the page in %s", (_, isWorker) => {
    if (isWorker) {
      stubServiceWorker();
    }
    stubChrome();
    vi.stubGlobal("navigator", { language: "pt-BR" });
    const { added } = stubListenedPage();

    newExtensionCollector({ key: KEY, endpoint: ENDPOINT, mode: "anonymous" });

    expect(added).toEqual([]);
  });

  it.each([
    ["default", "accepts"],
    ["custom", "accepts"],
    ["custom", "rejects"],
  ])(
    "waits to use %s storage until Chrome %s the worker's access request",
    async (kind, response) => {
      stubServiceWorker();
      const chrome = stubChrome();
      let setLevel: () => void = () => undefined;
      vi.spyOn(chrome.storage.local, "setAccessLevel").mockImplementation(
        () =>
          new Promise<void>((resolve, reject) => {
            setLevel = response === "accepts" ? resolve : () => reject(new Error("not allowed"));
          }),
      );
      const storage = kind === "custom" ? newMemoryStorage() : undefined;
      const get = vi.spyOn(storage ?? chrome.storage.local, "get");
      const clock = new FakeClock("2026-10-29T10:00:00");
      const fetch = new FakeFetch();
      vi.stubGlobal("fetch", fetch.fetch);
      vi.stubGlobal("navigator", { language: "pt-BR" });
      const collector = newExtensionCollector({
        key: KEY,
        endpoint: ENDPOINT,
        clock,
        storage,
        mode: "anonymous",
      });

      const tracked = collector.track("a");
      await clock.advance(0);
      expect(get).not.toHaveBeenCalled();
      setLevel();
      await tracked;
      expect(get).toHaveBeenCalled();
      await collector.flush();

      expect(fetch.eventNames).toEqual(["a"]);
    },
  );

  it.each(["page", "worker"])(
    "blocks default storage when Chrome refuses trusted access in a %s",
    async (context) => {
      if (context === "worker") {
        stubServiceWorker();
      }
      const chrome = stubChrome();
      const transport = vi.fn<() => Promise<number>>(async () => 204);
      const restrict = vi
        .spyOn(chrome.storage.local, "setAccessLevel")
        .mockRejectedValue(new Error("not allowed"));
      const get = vi.spyOn(chrome.storage.local, "get");
      vi.stubGlobal("navigator", { language: "pt-BR" });
      const errors: Error[] = [];
      const collector = newExtensionCollector({
        key: KEY,
        clock: new FakeClock("2026-10-29T10:00:00"),
        transport,
        mode: "pseudonymous",
        onError: (error) => errors.push(error),
      });

      await collector.setState("pseudonymous");
      await collector.track("a");
      await collector.flush();

      expect(restrict).toHaveBeenCalledWith({ accessLevel: "TRUSTED_CONTEXTS" });
      expect(errors).toContainEqual(new Error("not allowed"));
      expect(get).not.toHaveBeenCalled();
      expect(chrome.items.size).toBe(0);
      expect(transport).not.toHaveBeenCalled();
    },
  );

  it("names the missing setAccessLevel in what it reports", () => {
    stubServiceWorker();
    const chrome = stubChrome();
    Reflect.deleteProperty(chrome.storage.local, "setAccessLevel");

    const errors: Error[] = [];
    newExtensionCollector({
      key: KEY,
      endpoint: ENDPOINT,
      mode: "anonymous",
      onError: (error) => errors.push(error),
    });

    expect(errors).toEqual([
      new TypeError(
        "artel: chrome.storage.local.setAccessLevel is missing, so content scripts can write it",
      ),
    ]);
  });
});
