export { newCollector, newHttpTransport } from "./systemCollector.js";
export { systemClock } from "./system.js";
export {
  newLocalStorageAdapter,
  newWebCollector,
  newWebLock,
  pageFields,
  trackPageView,
  trackPageViews,
  type WebCollectorOptions,
} from "./web.js";
export {
  newDesktopCollector,
  newDesktopHealthCollector,
  type DesktopCollectorOptions,
  type DesktopHealthOptions,
} from "./desktop.js";
export type { HealthCollector } from "./health.js";
export type { HealthOperation } from "../shared/health.js";
