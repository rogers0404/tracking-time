import NetInfo from "@react-native-community/netinfo";
import { AppState } from "react-native";
import { api } from "./api";
import { markFailed, markManySynced, markRetry, pendingEvents, requeueSyncingEvents, setSyncing } from "./db";
import { refreshAppStatus } from "./status";
import type { SyncBatchResponse } from "@tracking/contracts";

let syncing = false;

export async function syncPendingEvents(): Promise<SyncBatchResponse | null> {
  if (syncing) return null;
  syncing = true;
  let batch: Awaited<ReturnType<typeof pendingEvents>> = [];
  try {
    await requeueSyncingEvents();
    const network = await NetInfo.fetch();
    if (!network.isConnected) return null;
    const status = await refreshAppStatus();
    if (status.status !== "ACTIVE") return null;
    batch = await pendingEvents();
    if (batch.length === 0) return null;
    await setSyncing(batch.map((event) => event.eventId));
    const response = await api.syncBatch(batch);
    const acknowledged = response.results.filter((result) => result.status === "ACCEPTED" || result.status === "DUPLICATE");
    await markManySynced(acknowledged);
    for (const result of response.results) {
      if (result.status === "BLOCKED") await markRetry(result.eventId);
      else if (result.status === "REJECTED") await markFailed(result.eventId);
    }
    const resultIds = new Set(response.results.map((result) => result.eventId));
    for (const event of batch) if (!resultIds.has(event.eventId)) await markRetry(event.eventId);
    return response;
  } catch {
    // Retry the exact rows transitioned to SYNCING; querying pending rows here
    // would omit them and leave them stuck forever.
    for (const event of batch) await markRetry(event.eventId);
    return null;
  } finally {
    syncing = false;
  }
}

export function installSyncTriggers(): () => void {
  const unsubscribeNetwork = NetInfo.addEventListener((state) => {
    if (state.isConnected) void syncPendingEvents();
  });
  const appStateSubscription = AppState.addEventListener("change", (state) => {
    if (state === "active") void syncPendingEvents();
  });
  return () => {
    unsubscribeNetwork();
    appStateSubscription.remove();
  };
}
