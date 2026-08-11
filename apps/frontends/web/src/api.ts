import type {
  AppStatusRecord,
  AppStatus,
  EventSubmission,
  LocationsResponse,
  ProjectsResponse,
  SyncBatchResponse,
  WeeklyTimesheetResponse
} from "@tracking/contracts";
import { API_BASE_URL, LOCAL_USER_ID } from "./config";

type RequestOptions = RequestInit & {
  adminToken?: string;
};

async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  headers.set("x-user-id", LOCAL_USER_ID);
  if (init.adminToken) headers.set("authorization", `Bearer ${init.adminToken}`);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers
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
  syncBatch: (events: EventSubmission[]) => request<SyncBatchResponse>("/sync/batch", { method: "POST", body: JSON.stringify({ events }) }),
  week: (weekStart: string, timezone: string) =>
    request<WeeklyTimesheetResponse>(`/timesheets/me/weekly?weekStart=${encodeURIComponent(weekStart)}&timezone=${encodeURIComponent(timezone)}`),
  setAppStatus: (status: AppStatus, message: string, adminToken: string) =>
    request<AppStatusRecord>("/admin/app-status", {
      method: "POST",
      adminToken,
      body: JSON.stringify({ status, message })
    })
};
