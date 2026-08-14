import type {
  AppStatusRecord,
  AppStatus,
  CreateEmployeeRequest,
  CreateLocationRequest,
  CreateProjectRequest,
  EmployeeCreatedResponse,
  EmployeeDto,
  EmployeesResponse,
  EmployeeLoginResponse,
  EventSubmission,
  LocationDto,
  LocationsResponse,
  ProjectDto,
  ProjectsResponse,
  SyncBatchResponse,
  WeeklyTimesheetResponse
} from "@tracking/contracts";
import { API_BASE_URL, LOCAL_USER_ID } from "./config";

type RequestOptions = RequestInit & {
  adminToken?: string;
};

let sessionToken: string | null = null;

export function setApiSessionToken(token: string | null): void {
  sessionToken = token;
}

async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  headers.set("x-user-id", LOCAL_USER_ID);
  if (init.adminToken) {
    headers.set("authorization", `Bearer ${init.adminToken}`);
  } else if (sessionToken) {
    headers.set("authorization", `Bearer ${sessionToken}`);
  }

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
  login: (employeeId: string, accessCode: string, deviceId: string) =>
    request<EmployeeLoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ employeeId, accessCode, deviceId })
    }),
  appStatus: () => request<AppStatusRecord>("/app-status"),
  employees: (adminToken: string) => request<EmployeesResponse>("/admin/employees", { adminToken }),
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
    }),
  createEmployee: (input: CreateEmployeeRequest, adminToken: string) =>
    request<EmployeeCreatedResponse>("/admin/employees", {
      method: "POST",
      adminToken,
      body: JSON.stringify(input)
    }),
  createProject: (input: CreateProjectRequest, adminToken: string) =>
    request<ProjectDto>("/admin/projects", {
      method: "POST",
      adminToken,
      body: JSON.stringify(input)
    }),
  createLocation: (input: CreateLocationRequest, adminToken: string) =>
    request<LocationDto>("/admin/locations", {
      method: "POST",
      adminToken,
      body: JSON.stringify(input)
    })
};
