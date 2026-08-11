import type { EventSubmission, SyncStatus } from "@tracking/contracts";

export type LocalQueuedEvent = EventSubmission & {
  syncStatus: SyncStatus;
  attempts: number;
  lastError: string | null;
  queuedAt: string;
  syncedAt: string | null;
};
