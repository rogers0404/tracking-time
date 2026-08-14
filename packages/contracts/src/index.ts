export const APP_STATUSES = ["ACTIVE", "READ_ONLY", "DISABLED"] as const;
export type AppStatus = (typeof APP_STATUSES)[number];

export const EVENT_TYPES = ["CHECK_IN", "CHECK_OUT"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const SYNC_STATUSES = ["PENDING", "SYNCING", "SYNCED", "FAILED"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export type AuthenticatedUser = {
  userId: string;
  employeeId: string;
  roles: string[];
};

export type EmployeeDto = {
  userId: string;
  employeeId: string;
  displayName: string;
  cellphone: string | null;
  roles: string[];
};

export type EmployeeCreatedResponse = {
  employee: EmployeeDto;
  accessCode: string;
};

export type EmployeeLoginRequest = {
  employeeId: string;
  accessCode: string;
  deviceId: string;
};

export type EmployeeSession = {
  token: string;
  expiresAt: string;
};

export type EmployeeLoginResponse = {
  employee: EmployeeDto;
  session: EmployeeSession;
};

export type AppStatusRecord = {
  status: AppStatus;
  message: string;
  updatedAt: string;
  updatedBy: string;
};

export type ProjectDto = {
  projectId: string;
  name: string;
  active: boolean;
};

export type LocationDto = {
  locationId: string;
  projectId: string | null;
  name: string;
  approximateAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  active: boolean;
};

export type CreateEmployeeRequest = {
  userId?: string;
  employeeId?: string;
  displayName: string;
  cellphone?: string;
};

export type CreateProjectRequest = {
  projectId?: string;
  name: string;
};

export type CreateLocationRequest = {
  locationId?: string;
  projectId: string | null;
  name: string;
  approximateAddress: string;
};

export type CreateLocationRecord = CreateLocationRequest & {
  latitude: number;
  longitude: number;
};

export type TrackingEventDto = {
  eventId: string;
  employeeId: string;
  eventType: EventType;
  projectId: string;
  locationId: string | null;
  locationName: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  deviceId: string;
  offlineCreatedAt: string;
  localTimezone: string;
  serverReceivedAt?: string;
};

export type EventSubmission = Omit<TrackingEventDto, "serverReceivedAt">;

export type SyncBatchRequest = {
  events: EventSubmission[];
};

export type SyncEventResult = {
  eventId: string;
  status: "ACCEPTED" | "DUPLICATE" | "REJECTED" | "BLOCKED";
  serverReceivedAt?: string;
  message?: string;
};

export type SyncBatchResponse = {
  results: SyncEventResult[];
};

export type WorkSessionDto = {
  checkInEventId: string;
  checkOutEventId: string;
  projectId: string;
  start: string;
  end: string;
  hours: number;
};

export type DaySummaryDto = {
  date: string;
  hours: number;
};

export type ProjectSummaryDto = {
  projectId: string;
  projectName: string;
  hours: number;
};

export type WeeklyTimesheetResponse = {
  employeeId: string;
  weekStart: string;
  weekEnd: string;
  timezone: string;
  totalHours: number;
  days: DaySummaryDto[];
  projects: ProjectSummaryDto[];
  sessions: WorkSessionDto[];
  openSession: TrackingEventDto | null;
  recentEvents: TrackingEventDto[];
};

export type ProjectsResponse = { projects: ProjectDto[] };
export type LocationsResponse = { locations: LocationDto[] };
export type EmployeesResponse = { employees: EmployeeDto[] };
export type ApiErrorResponse = { message: string };
