import { describe, expect, it, vi } from "vitest";
import { stubChrome, stubServiceWorker } from "#tests/fakeChrome.js";
import { FakeFetch } from "#tests/fakeFetch.js";
import { KEY, storageKey } from "#tests/harness.js";
import { newHealthCollector } from "./health.js";

const OPTIONS = {
  key: KEY,
  origin: "https://intake.example.com",
  uninstallPage: "https://product.example/uninstall",
};
const REPORT_URL = `${OPTIONS.uninstallPage}?version=3.1.0&source=uninstall`;

function setup() {
  const chrome = stubChrome();
  const fetch = new FakeFetch();
  vi.stubGlobal("fetch", fetch.fetch);
  vi.stubGlobal("navigator", { language: "pt-BR" });
  return { chrome, fetch };
}

describe("the health uninstall page", () => {
  it("registers only the manifest version and uninstall marker", () => {
    const { chrome, fetch } = setup();
    stubServiceWorker();
    newHealthCollector({ ...OPTIONS, version: "3.1.0-beta", uiLanguage: "en-GB" });

    expect(chrome.uninstallUrl).toBe(REPORT_URL);
    expect(fetch.requests).toEqual([]);
  });

  it("registers the same uninstall URL when app health reports were turned off", async () => {
    const { chrome, fetch } = setup();
    chrome.items.set(storageKey("state"), "opted_out");
    stubServiceWorker();
    const worker = newHealthCollector(OPTIONS);

    expect(chrome.uninstallUrl).toBe(REPORT_URL);
    expect(await worker.isEnabled()).toBe(false);
    await worker.record({ feature: "convert", entry: "popup", outcome: "ok" });
    await worker.flush();
    expect(fetch.requests).toEqual([]);
  });

  it("leaves the registered URL alone when the health setting changes", async () => {
    const { chrome, fetch } = setup();
    stubServiceWorker();
    const worker = newHealthCollector(OPTIONS);
    vi.stubGlobal("ServiceWorkerGlobalScope", undefined);
    const settings = newHealthCollector(OPTIONS);
    const writeUrl = vi.spyOn(chrome.runtime, "setUninstallURL");

    await settings.setEnabled(false);
    expect(chrome.uninstallUrl).toBe(REPORT_URL);
    expect(await worker.isEnabled()).toBe(false);
    await worker.record({ feature: "convert", entry: "popup", outcome: "ok" });
    await worker.flush();
    expect(fetch.requests).toEqual([]);
    await settings.setEnabled(true);
    expect(await worker.isEnabled()).toBe(true);
    expect(chrome.uninstallUrl).toBe(REPORT_URL);
    expect(writeUrl).not.toHaveBeenCalled();
  });
});
