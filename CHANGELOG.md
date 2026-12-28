# Changelog

## [Unreleased]

- If storage fails after `forget(id)` stores the request, the collector finishes removing the old events before it records or sends more events.
- The app health switch shows off when the collector cannot read the reporting preference.
- A failed storage read preserves pending forget requests and previously counted active days. The collector reports the failure to `onError`.
- **Breaking:** `StorageAdapter` no longer has the optional `remove`. The collector uses only `get` and `set`, and writes an empty text where it removed a value. A product deletes `remove` from its own adapter.
- A stored opt-out blocks ordinary event requests even if queue cleanup fails. Queued `opted_out` envelopes and forget requests can still leave.
- An event from before a change to `anonymous` that carries the user's id, or waits for one, never leaves once the new state is stored, also when the storage fails while the collector empties its queue. A later change back to `pseudonymous` or `identified` does not send it either.
- A change from `pseudonymous` or `identified` to `opted_out` or `anonymous`, and an opt-out from `anonymous`, is stored also when it is the first call of a run and the collector cannot read or write its queue. The collector also stores an opt-out when it cannot read the previous state.
- When the storage fails while a change between `identified` and `pseudonymous` empties the queue, the collector sends no forget request. Until now an event with the forgotten id could follow that request.
- `healthSetting` shows Portuguese for every Portuguese tag, such as `pt` and `pt-AO`, Chinese for `zh`, and traditional Chinese for `zh-HK`, `zh-MO` and Chinese tags with the `Hant` script. It showed English for the tags that it did not list.

## [0.11.0] - 2026-12-25

- `newDesktopHealthCollector` from `@kk-forge/artel-collector/infra` sends app health reports from a desktop app whose Artel channel is in health mode. Keep the channel key when a channel changes to health, so the stored reporting preference carries over. Nothing changes for extensions.

## [0.10.0] - 2026-12-24

- `@kk-forge/artel-collector/health-setting` gives the label, the text and the link of the app health switch in 52 languages. The link opens the `#app-health` section of the product's privacy policy. An extension drops its own copies of these texts.
- `installed`, `updated`, `uninstalled` and `welcome_opened` take no first-of-period mark and count no active day, as `opted_out` already did, since none of them is use of the product. A browser updates an extension by itself. The `updated` of such an update counted the user as active and took the marks from the first event of use after it. `active_days` in `uninstallParams()` leaves out days with only these events.

## [0.9.1] - 2026-12-03

- Chrome health collectors include the extension version and `source=uninstall` in the uninstall page URL. Clear the URL when no page is configured.

## [0.9.0] - 2026-11-28

- Chrome extensions with a health channel import the app health collector from `@kk-forge/artel-collector/health`. Use the intake origin, the channel key and the product's error code list. The collector posts completed operations and lifecycle events to `/v1/public/health`, subject to the local reporting preference.
- An anonymous envelope and the ordinary `opted_out` envelope omit `session`. On startup, the collector clears old anonymous session values, removes the field from unsealed anonymous envelopes and drops sealed anonymous envelopes that still carry it. Envelopes with a known ID can still carry a session.
- To switch an installed Chrome extension to health, keep the channel key so the stored reporting preference carries over. A worker can keep a feedback-only uninstall page by passing its clean HTTPS URL as `uninstallPage`.

## [0.8.0] - 2026-11-25

- `trackPageViews` decides that a navigation leads to another page by the page the collector would send, as `getPage` gives it, not by `location.pathname`. A web app that keeps its routes in the hash passes a `getPage` that reads the route from the hash, and gets a `page_view` for each route where it got one per page load. The tracker also listens to `hashchange`, and a navigation that several events report still sends one.
- Without a `getPage` of its own nothing changes: the page is the path, so a change of the query or the hash alone still sends no `page_view`. Where the collector reads no page, as on another platform than web, the tracker compares `location.pathname` as before.
- `trackPageView(collector)` from `@kk-forge/artel-collector/infra` sends a `page_view` of the page `getPage` gives now, unless the last `page_view` sent that page. A router that changes the screen without changing the address calls it after each change.

## [0.7.0] - 2026-11-25

- A collector sends its first event at once, not after the send delay. A page closed a second after its load has its `page_view` on the way.
- `newWebCollector` and `newDesktopCollector` flush when the page or window turns hidden, as on a switch to another tab or app. The flush keeps the retry wait the intake asked for, and sends nothing in the `opted_out` state but a queued `opted_out`.
- A page that closes or navigates away still sends nothing at that moment: its send needs the lock, which a closing page never gets. What it queued goes with the next visit, as before.

## [0.6.1] - 2026-11-24

Nothing a product sees changes. The package lints with `@kk-forge/oxlint-config` 13, and its tests reach their helpers and the source through the `#tests/` and `#/` subpath imports.

## [0.6.0] - 2026-11-22

The entry points now follow the layers of the package's code. Every export keeps its name and signature, and only the path it is imported from changes.

Breaking:

- `@kk-forge/artel-collector/web` and `@kk-forge/artel-collector/desktop` are gone. Import `newWebCollector`, `newLocalStorageAdapter`, `newWebLock`, `pageFields`, `trackPageViews`, `newDesktopCollector` and their option types from `@kk-forge/artel-collector/infra`.
- `@kk-forge/artel-collector/extension` is gone. Import `newExtensionCollector`, `newContentScriptCollector`, `newChromeStorageAdapter`, `forwardTrack` and their types from `@kk-forge/artel-collector/infra/chrome`.
- `newCollector`, `newHttpTransport` and `systemClock` moved from `@kk-forge/artel-collector` to `@kk-forge/artel-collector/infra`.

Unchanged: `@kk-forge/artel-collector` keeps the types, the enums, `detectBrowser`, `checkOptions`, `isTestKey`, `checkEvent` and `newMemoryStorage`. `@kk-forge/artel-collector/testing` keeps its names. What the collector sends and stores, and when, is the same as in 0.5.0.

[Unreleased]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.11.0...HEAD
[0.11.0]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.9.1...v0.10.0
[0.9.1]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/kk-forge-engineering/artel-collector/compare/v0.5.0...v0.6.0
