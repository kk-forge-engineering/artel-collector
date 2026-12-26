/**
 * Holds the collector's state between runs of the host. Every key the collector uses starts with `artel.<channel
 * key>.`.
 */
export interface StorageAdapter {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
}

/** Parses a stored list of strings. Returns undefined for malformed text, and an empty list for a missing value. */
export function parseStringList(stored: string | undefined): string[] | undefined {
  let value: unknown;
  try {
    value = JSON.parse(stored ?? "[]");
  } catch {
    return undefined;
  }
  return Array.isArray(value) && value.every((item: unknown) => typeof item === "string")
    ? value
    : undefined;
}

/**
 * Returns storage that keeps state only while the page or worker lives. Tests use it, and so does a host with nowhere
 * to persist state.
 */
export function newMemoryStorage(): StorageAdapter {
  const items = new Map<string, string>();
  return {
    get: async (key) => items.get(key),
    set: async (key, value) => {
      items.set(key, value);
    },
  };
}

/** Returns the key that a channel's value `name` has in the storage. */
export function channelStorageKey(key: string, name: string): string {
  return `artel.${key}.${name}`;
}

/**
 * Returns `storage` with each name stored under `artel.<key>.<name>`. Then collectors of different channel keys over
 * one storage share no state, and none drops the queued envelopes of another.
 */
export function newChannelStorage(storage: StorageAdapter, key: string): StorageAdapter {
  return {
    get: (name) => storage.get(channelStorageKey(key, name)),
    set: (name, value) => storage.set(channelStorageKey(key, name), value),
  };
}
