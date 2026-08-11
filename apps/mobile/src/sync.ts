import NetInfo from "@react-native-community/netinfo";
import { AppState } from "react-native";
import { api } from "./api";
import { markRetry, markSynced, pendingEvents, setSyncing } from "./db";
import { refreshAppStatus } from "./status";

let syncing = false;

export async function syncPendingEvents(): Promise<void> {
  if (syncing) return;
  syncing = true;
  try {
    const network = await NetInfo.fetch();
    if (!network.isConnected) return;
    const status = await refreshAppStatus();
    if (status.status !== "ACTIVE") return;
    const events = await pendingEvents();
    if (events.length === 0) return;
    await setSyncing(events.map((event) => event.eventId));
    const response = await api.syncBatch(events);
    for (const result of response.results) {
      if (result.status === "ACCEPTED" || result.status === "DUPLICATE") await markSynced(result.eventId, result.serverReceivedAt);
      else await markRetry(result.eventId);
    }
  } catch {
    const events = await pendingEvents();
    for (const event of events) await markRetry(event.eventId);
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
