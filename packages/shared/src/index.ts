export const APP_STATUSES = ["ACTIVE", "READ_ONLY", "DISABLED"] as const;
export type AppStatus = (typeof APP_STATUSES)[number];

export const EVENT_TYPES = ["CHECK_IN", "CHECK_OUT"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export type TrackingEventInput = {
  eventId: string;
  employeeId: string;
  eventType: EventType;
  projectId: string;
  locationId: string;
  locationName: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  deviceId: string;
  offlineCreatedAt: string;
};

export type TrackingEvent = TrackingEventInput & {
  receivedAt: string;
  syncedAt: string;
};

export type Project = {
  projectId: string;
  name: string;
  active: boolean;
};

export type WorkLocation = {
  locationId: string;
  name: string;
  active: boolean;
};

export type DaySummary = {
  date: string;
  hours: number;
};

export type WeeklySummary = {
  employeeId: string;
  weekStart: string;
  weekEnd: string;
  totalHours: number;
  days: DaySummary[];
  recentEvents: TrackingEvent[];
};

export type SyncBatchRequest = {
  events: TrackingEventInput[];
};

export type SyncBatchResult = {
  accepted: string[];
  duplicates: string[];
  rejected: Array<{ eventId: string; message: string }>;
};
