/**
 * Minimal promise wrapper over IndexedDB — no external dependency, matching
 * the project's zero-runtime-deps ethos. Just enough for the game-history
 * store: open with an upgrade callback, and promisified request/transaction
 * helpers. Every caller treats a rejected promise as "storage unavailable"
 * and degrades silently, so this layer never needs its own fallback logic.
 */

export function openDB(
  name: string,
  version: number,
  upgrade: (db: IDBDatabase, oldVersion: number, tx: IDBTransaction) => void,
  /** The connection closed under us and can't be used again; reopen to go on. */
  onLost: () => void = () => undefined,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = (event) => upgrade(request.result, event.oldVersion, request.transaction!);
    request.onsuccess = () => {
      const db = request.result;
      // Step aside when a newer app version (another tab) upgrades the schema,
      // rather than blocking its upgrade for as long as this tab stays open.
      db.onversionchange = () => {
        db.close();
        onLost();
      };
      // The browser dropped the connection (iOS does this to backgrounded apps).
      db.onclose = onLost;
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("openDB failed"));
    request.onblocked = () => reject(new Error("openDB blocked"));
  });
}

/** Resolve when a request completes, reject on its error. */
export function promisifyRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("request failed"));
  });
}

/** Resolve when the whole transaction commits, reject on error/abort. */
export function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
  });
}
