import type { AppStatusRecord, LocationsResponse, ProjectsResponse, SyncBatchResponse, WeeklyTimesheetResponse } from "@tracking/contracts";
import { API_BASE_URL, DEFAULT_USER_ID } from "./config";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-user-id": DEFAULT_USER_ID,
      ...init.headers
    }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: "Request failed." }));
    throw new Error(typeof body.message === "string" ? body.message : "Request failed.");
  }
  return response.json() as Promise<T>;
}

export const api = {
  appStatus: () => request<AppStatusRecord>("/app-status"),
  projects: () => request<ProjectsResponse>("/projects"),
  locations: () => request<LocationsResponse>("/locations"),
  syncBatch: (events: unknown[]) => request<SyncBatchResponse>("/sync/batch", { method: "POST", body: JSON.stringify({ events }) }),
  week: (weekStart: string, timezone: string) => request<WeeklyTimesheetResponse>(`/timesheets/me/weekly?weekStart=${encodeURIComponent(weekStart)}&timezone=${encodeURIComponent(timezone)}`)
};
