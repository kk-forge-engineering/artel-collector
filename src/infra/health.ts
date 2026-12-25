import { CollectionState, type Collector, type Mode } from "../shared/collectorTypes.js";
import { OPERATION, type HealthOperation } from "../shared/health.js";

export interface HealthCollector {
  record(operation: HealthOperation): Promise<void>;
  flush(): Promise<void>;
  isEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<void>;
}

/** Narrows a collector to the app health methods. */
export function toHealthCollector(collector: Collector<typeof Mode.Anonymous>): HealthCollector {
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
