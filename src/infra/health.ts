import { CollectionState, type Collector, type Mode } from "../shared/collectorTypes.js";
import { OPERATION, type HealthOperation } from "../shared/health.js";

export interface HealthCollector {
  record(operation: HealthOperation): Promise<void>;
  flush(): Promise<void>;
  isEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<void>;
}

/** Returns the app health methods over a collector that was built with the product's error codes. */
export function healthCollectorOver(collector: Collector<typeof Mode.Anonymous>): HealthCollector {
  return {
    record: (operation) => collector.track(OPERATION, operation),
    flush: () => collector.flush(),
    isEnabled: async () => (await collector.getState()) !== CollectionState.OptedOut,
    setEnabled: (enabled) =>
      collector.setState(enabled ? CollectionState.Anonymous : CollectionState.OptedOut),
  };
}

export function healthEndpoint(origin: string): string {
  const url = new URL(origin);
  if (url.href !== url.origin + "/") {
    throw new TypeError("artel: health origin must be an origin without a path or credentials");
  }
  return new URL("/v1/public/health", url).href;
}
