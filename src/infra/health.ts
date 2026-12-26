import { CollectionState, type Collector, type Mode } from "../shared/collectorTypes.js";
import { reportTo } from "../shared/hostInput.js";
import { OPERATION, type HealthOperation } from "../shared/health.js";

/** The options that the health collectors of an extension and of a desktop app share. */
export interface CommonHealthOptions {
  key: string;
  /** The intake's origin, such as `https://intake.example.com`, without a path. */
  origin: string;
  /** The language of the product's interface, such as `pt-BR`, of which only `pt` is sent. */
  uiLanguage?: string;
  /**
   * Every error code the product reports, the same list in every window or page. An operation with any other code is
   * not sent, so without a list no failed operation is.
   */
  errorCodes?: readonly string[];
  onError?: (error: Error) => void;
}

export interface HealthCollector {
  record(operation: HealthOperation): Promise<void>;
  flush(): Promise<void>;
  isEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<void>;
}

/** Narrows a collector to the app health methods. */
export function toHealthCollector(
  collector: Collector<typeof Mode.Anonymous>,
  onError: CommonHealthOptions["onError"],
): HealthCollector {
  return {
    record: (operation) => collector.track(OPERATION, operation),
    flush: () => collector.flush(),
    isEnabled: async () => (await collector.getState()) !== CollectionState.OptedOut,
    setEnabled: async (enabled) => {
      if (typeof enabled !== "boolean") {
        reportTo(onError, new TypeError("artel: setEnabled requires a boolean"));
        return;
      }
      await collector.setState(enabled ? CollectionState.Anonymous : CollectionState.OptedOut);
    },
  };
}

export function healthEndpoint(origin: string): string {
  const url = new URL(origin);
  if (url.href !== url.origin + "/") {
    throw new TypeError("artel: health origin must be an origin without a path or credentials");
  }
  return new URL("/v1/public/health", url).href;
}
