import { api } from "./api";
import { applySyncResults, listPendingEvents, markSyncing } from "./storage";

export async function syncQueuedEvents(): Promise<number> {
  if (!navigator.onLine) return 0;
  const pending = await listPendingEvents();
  if (!pending.length) return 0;
  const eventIds = pending.map((event) => event.eventId);
  await markSyncing(eventIds);
  const result = await retry(() => api.syncBatch(pending));
  await applySyncResults(result.results);
  return result.results.filter((item) => item.status === "ACCEPTED" || item.status === "DUPLICATE").length;
}

async function retry<T>(operation: () => Promise<T>): Promise<T> {
  let delayMs = 500;
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      await sleep(delayMs);
      delayMs *= 2;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Sync failed.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
