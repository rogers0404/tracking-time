import NetInfo from "@react-native-community/netinfo";
import type { AppStatusRecord } from "@tracking/contracts";
import { STATUS_TTL_MS } from "./config";
import { api } from "./api";
import { getLastKnownStatus, setSetting } from "./db";

export async function refreshAppStatus(): Promise<AppStatusRecord> {
  const network = await NetInfo.fetch();
  if (network.isConnected) {
    const status = await api.appStatus();
    await setSetting("appStatus", { status, fetchedAt: new Date().toISOString() });
    return status;
  }

  const lastKnown = await getLastKnownStatus();
  if (!lastKnown) return { status: "ACTIVE", message: "Offline with no cached service status. Local events can be saved and may be rejected when sync returns.", updatedAt: new Date().toISOString(), updatedBy: "device" };
  const age = Date.now() - Date.parse(lastKnown.fetchedAt);
  if (age > STATUS_TTL_MS) return { status: "READ_ONLY", message: "Offline service status is stale. Viewing remains available; new writes are paused.", updatedAt: lastKnown.status.updatedAt, updatedBy: "device" };
  return lastKnown.status;
}
