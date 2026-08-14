import type { EmployeeLoginResponse, EventSubmission, SyncEventResult, SyncStatus } from "@tracking/contracts";
import type { LocalQueuedEvent } from "./types";

const dbName = "tracking-time-web";
const dbVersion = 1;
const eventStore = "events";
const settingsStore = "settings";
const sessionKey = "tracking-time-web-session";

export async function saveLocalEvent(event: EventSubmission): Promise<void> {
  const db = await openDb();
  await withStore(db, eventStore, "readwrite", (store) =>
    request(store.put({
      ...event,
      syncStatus: "PENDING",
      attempts: 0,
      lastError: null,
      queuedAt: new Date().toISOString(),
      syncedAt: null
    } satisfies LocalQueuedEvent))
  );
}

export async function listLocalEvents(): Promise<LocalQueuedEvent[]> {
  const db = await openDb();
  const events = await withStore<LocalQueuedEvent[]>(db, eventStore, "readonly", (store) => request(store.getAll()));
  return events.sort((a, b) => b.offlineCreatedAt.localeCompare(a.offlineCreatedAt));
}

export async function listPendingEvents(): Promise<LocalQueuedEvent[]> {
  const events = await listLocalEvents();
  return events
    .filter((event) => event.syncStatus === "PENDING" || event.syncStatus === "FAILED")
    .sort((a, b) => a.offlineCreatedAt.localeCompare(b.offlineCreatedAt));
}

export async function markSyncing(eventIds: string[]): Promise<void> {
  await updateEvents(eventIds, (event) => ({ ...event, syncStatus: "SYNCING", attempts: event.attempts + 1, lastError: null }));
}

export async function applySyncResults(results: SyncEventResult[]): Promise<void> {
  const synced = new Set(results.filter((result) => result.status === "ACCEPTED" || result.status === "DUPLICATE").map((result) => result.eventId));
  const failed = new Map(results.filter((result) => result.status === "REJECTED" || result.status === "BLOCKED").map((result) => [result.eventId, result.message ?? result.status]));

  await updateEvents([...synced, ...failed.keys()], (event) => {
    if (synced.has(event.eventId)) {
      return { ...event, syncStatus: "SYNCED", syncedAt: new Date().toISOString(), lastError: null };
    }
    return { ...event, syncStatus: "FAILED", lastError: failed.get(event.eventId) ?? "Sync failed." };
  });
}

export async function setLastKnownStatus(value: unknown): Promise<void> {
  const db = await openDb();
  await withStore(db, settingsStore, "readwrite", (store) => request(store.put({ key: "lastKnownAppStatus", value, savedAt: new Date().toISOString() })));
}

export function getDeviceId(): string {
  const key = "tracking-time-web-device-id";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const next = crypto.randomUUID();
  localStorage.setItem(key, next);
  return next;
}

export function saveEmployeeSession(session: EmployeeLoginResponse): void {
  localStorage.setItem(sessionKey, JSON.stringify(session));
}

export function getEmployeeSession(): EmployeeLoginResponse | null {
  const saved = localStorage.getItem(sessionKey);
  if (!saved) return null;
  try {
    const parsed = JSON.parse(saved) as EmployeeLoginResponse;
    if (Date.parse(parsed.session.expiresAt) <= Date.now()) {
      clearEmployeeSession();
      return null;
    }
    return parsed;
  } catch {
    clearEmployeeSession();
    return null;
  }
}

export function clearEmployeeSession(): void {
  localStorage.removeItem(sessionKey);
}

async function updateEvents(eventIds: string[], updater: (event: LocalQueuedEvent) => LocalQueuedEvent): Promise<void> {
  if (!eventIds.length) return;
  const db = await openDb();
  await withStore(db, eventStore, "readwrite", async (store) => {
    for (const eventId of eventIds) {
      const event = await request<LocalQueuedEvent | undefined>(store.get(eventId));
      if (event) await request(store.put(updater(event)));
    }
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName, dbVersion);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(eventStore)) {
        const store = db.createObjectStore(eventStore, { keyPath: "eventId" });
        store.createIndex("syncStatus", "syncStatus");
        store.createIndex("offlineCreatedAt", "offlineCreatedAt");
      }
      if (!db.objectStoreNames.contains(settingsStore)) {
        db.createObjectStore(settingsStore, { keyPath: "key" });
      }
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error("Could not open IndexedDB."));
  });
}

function withStore<T>(db: IDBDatabase, name: string, mode: IDBTransactionMode, operation: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(name, mode);
    const store = transaction.objectStore(name);
    Promise.resolve(operation(store)).then(resolve, reject);
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed."));
  });
}

function request<T>(input: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    input.onsuccess = () => resolve(input.result);
    input.onerror = () => reject(input.error ?? new Error("IndexedDB request failed."));
  });
}
