import * as SQLite from "expo-sqlite";
import { AESEncryptionKey } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import type { AppStatusRecord, EventSubmission, SyncStatus } from "@tracking/contracts";

export type LocalEvent = EventSubmission & {
  syncStatus: SyncStatus;
  syncAttempts: number;
  lastSyncAttemptAt: string | null;
  nextSyncAfter: string | null;
  serverReceivedAt: string | null;
};

let database: SQLite.SQLiteDatabase | null = null;
let databaseKey: Promise<string> | null = null;
const DATABASE_KEY_NAME = "tracking-time.database-key.v1";

export async function db(): Promise<SQLite.SQLiteDatabase> {
  if (!database) {
    database = await SQLite.openDatabaseAsync("tracking-time.db");
    // SQLCipher is enabled in app.json. The random key is kept in the device
    // keychain/keystore instead of the database or application bundle.
    await database.execAsync(`PRAGMA key = "x'${await getDatabaseKey()}'";`);
    await database.execAsync(`
      CREATE TABLE IF NOT EXISTS events (
        event_id TEXT PRIMARY KEY,
        employee_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        project_id TEXT NOT NULL,
        location_id TEXT,
        location_name TEXT,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        accuracy_meters REAL,
        device_id TEXT NOT NULL,
        offline_created_at TEXT NOT NULL,
        local_timezone TEXT NOT NULL,
        sync_status TEXT NOT NULL,
        sync_attempts INTEGER NOT NULL,
        last_sync_attempt_at TEXT,
        next_sync_after TEXT,
        server_received_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_events_sync_due ON events(sync_status, next_sync_after, offline_created_at);
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
  }
  return database;
}

export async function saveLocalEvent(event: EventSubmission): Promise<void> {
  const handle = await db();
  await handle.runAsync(
    `INSERT INTO events(event_id, employee_id, event_type, project_id, location_id, location_name, latitude, longitude, accuracy_meters, device_id, offline_created_at, local_timezone, sync_status, sync_attempts)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0)`,
    event.eventId,
    event.employeeId,
    event.eventType,
    event.projectId,
    event.locationId,
    event.locationName,
    event.latitude,
    event.longitude,
    event.accuracyMeters,
    event.deviceId,
    event.offlineCreatedAt,
    event.localTimezone
  );
}

export async function pendingEvents(limit = 25): Promise<LocalEvent[]> {
  const handle = await db();
  const now = new Date().toISOString();
  const rows = await handle.getAllAsync<Row>(
    "SELECT * FROM events WHERE sync_status = 'PENDING' AND (next_sync_after IS NULL OR next_sync_after <= ?) ORDER BY offline_created_at ASC LIMIT ?",
    now,
    limit
  );
  return rows.map(toLocalEvent);
}

export async function listRecentEvents(limit = 20): Promise<LocalEvent[]> {
  const handle = await db();
  const rows = await handle.getAllAsync<Row>("SELECT * FROM events ORDER BY offline_created_at DESC LIMIT ?", limit);
  return rows.map(toLocalEvent);
}

export async function setSyncing(eventIds: string[]): Promise<void> {
  if (eventIds.length === 0) return;
  const handle = await db();
  const now = new Date().toISOString();
  await handle.withTransactionAsync(async () => {
    for (const eventId of eventIds) await handle.runAsync("UPDATE events SET sync_status = 'SYNCING', last_sync_attempt_at = ? WHERE event_id = ?", now, eventId);
  });
}

// A request can be interrupted after rows are marked SYNCING (for example when
// the OS suspends the app). There is no in-flight request after a process
// restart, so those rows must be made eligible for a later retry.
export async function requeueSyncingEvents(): Promise<void> {
  const handle = await db();
  await handle.runAsync("UPDATE events SET sync_status = 'PENDING' WHERE sync_status = 'SYNCING'");
}

export async function markSynced(eventId: string, serverReceivedAt: string | undefined): Promise<void> {
  const handle = await db();
  await handle.runAsync("UPDATE events SET sync_status = 'SYNCED', server_received_at = ?, next_sync_after = NULL WHERE event_id = ?", serverReceivedAt ?? null, eventId);
}

export async function markManySynced(events: Array<{ eventId: string; serverReceivedAt?: string }>): Promise<void> {
  if (events.length === 0) return;
  const handle = await db();
  await handle.withTransactionAsync(async () => {
    for (const event of events) {
      // The server is now the system of record. Remove precise location data
      // after a successful upload to reduce local retention of sensitive data.
      await handle.runAsync(
        "UPDATE events SET sync_status = 'SYNCED', server_received_at = ?, next_sync_after = NULL, latitude = 0, longitude = 0, accuracy_meters = NULL, location_name = NULL WHERE event_id = ?",
        event.serverReceivedAt ?? null,
        event.eventId
      );
    }
  });
}

export async function markRetry(eventId: string): Promise<void> {
  const handle = await db();
  const current = await handle.getFirstAsync<{ sync_attempts: number }>("SELECT sync_attempts FROM events WHERE event_id = ?", eventId);
  const attempts = (current?.sync_attempts ?? 0) + 1;
  const delaySeconds = Math.min(300, 2 ** Math.min(attempts, 8));
  const nextSyncAfter = new Date(Date.now() + delaySeconds * 1000).toISOString();
  await handle.runAsync("UPDATE events SET sync_status = 'PENDING', sync_attempts = ?, next_sync_after = ? WHERE event_id = ?", attempts, nextSyncAfter, eventId);
}

export async function markFailed(eventId: string): Promise<void> {
  const handle = await db();
  await handle.runAsync("UPDATE events SET sync_status = 'FAILED', next_sync_after = NULL WHERE event_id = ?", eventId);
}

export async function getSetting<T>(key: string): Promise<T | null> {
  const handle = await db();
  const row = await handle.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = ?", key);
  return row ? JSON.parse(row.value) as T : null;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const handle = await db();
  await handle.runAsync("INSERT OR REPLACE INTO settings(key, value) VALUES(?, ?)", key, JSON.stringify(value));
}

export async function getLastKnownStatus(): Promise<{ status: AppStatusRecord; fetchedAt: string } | null> {
  return getSetting("appStatus");
}

async function getDatabaseKey(): Promise<string> {
  if (!databaseKey) {
    databaseKey = (async () => {
      const existing = await SecureStore.getItemAsync(DATABASE_KEY_NAME);
      if (existing) return existing;
      const key = await AESEncryptionKey.generate(256);
      const encoded = await key.encoded("hex");
      await SecureStore.setItemAsync(DATABASE_KEY_NAME, encoded);
      return encoded;
    })();
  }
  return databaseKey;
}

type Row = Record<string, unknown>;

function toLocalEvent(row: Row): LocalEvent {
  return {
    eventId: String(row.event_id),
    employeeId: String(row.employee_id),
    eventType: row.event_type as LocalEvent["eventType"],
    projectId: String(row.project_id),
    locationId: row.location_id === null ? null : String(row.location_id),
    locationName: row.location_name === null ? null : String(row.location_name),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracyMeters: row.accuracy_meters === null ? null : Number(row.accuracy_meters),
    deviceId: String(row.device_id),
    offlineCreatedAt: String(row.offline_created_at),
    localTimezone: String(row.local_timezone),
    syncStatus: row.sync_status as SyncStatus,
    syncAttempts: Number(row.sync_attempts),
    lastSyncAttemptAt: row.last_sync_attempt_at === null ? null : String(row.last_sync_attempt_at),
    nextSyncAfter: row.next_sync_after === null ? null : String(row.next_sync_after),
    serverReceivedAt: row.server_received_at === null ? null : String(row.server_received_at)
  };
}
