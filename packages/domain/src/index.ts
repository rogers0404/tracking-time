import type {
  AppStatusRecord,
  AuthenticatedUser,
  CreateEmployeeRequest,
  CreateLocationRecord,
  CreateProjectRequest,
  EmployeeCreatedResponse,
  EmployeeDto,
  EmployeeLoginResponse,
  EventSubmission,
  LocationDto,
  ProjectDto,
  SyncBatchResponse,
  TrackingEventDto,
  WeeklyTimesheetResponse
} from "@tracking/contracts";

export type Clock = { now(): Date };
export type IdGenerator = { randomId(): string };

export type EventRepository = {
  findById(eventId: string): Promise<TrackingEventDto | null>;
  listByEmployee(employeeId: string): Promise<TrackingEventDto[]>;
  listByEmployeeBetween(employeeId: string, startInclusive: string, endExclusive: string): Promise<TrackingEventDto[]>;
  insert(event: TrackingEventDto): Promise<void>;
};

export type ProjectRepository = {
  listActive(): Promise<ProjectDto[]>;
  findById(projectId: string): Promise<ProjectDto | null>;
  create(input: CreateProjectRequest): Promise<ProjectDto>;
};

export type LocationRepository = {
  listActive(): Promise<LocationDto[]>;
  findById(locationId: string): Promise<LocationDto | null>;
  create(input: CreateLocationRecord): Promise<LocationDto>;
};

export type AppStatusRepository = {
  get(): Promise<AppStatusRecord>;
  set(next: AppStatusRecord): Promise<AppStatusRecord>;
};

export type UserRepository = {
  findAuthenticatedUser(userId: string): Promise<AuthenticatedUser | null>;
  findAuthenticatedUserBySessionToken(token: string): Promise<AuthenticatedUser | null>;
  list(): Promise<EmployeeDto[]>;
  create(input: CreateEmployeeRequest): Promise<EmployeeCreatedResponse>;
  login(employeeId: string, accessCode: string, deviceId: string): Promise<EmployeeLoginResponse>;
};

export type DomainServices = {
  events: EventRepository;
  projects: ProjectRepository;
  locations: LocationRepository;
  appStatus: AppStatusRepository;
  clock: Clock;
};

export class DomainError extends Error {
  constructor(
    message: string,
    readonly code: "BAD_REQUEST" | "FORBIDDEN" | "CONFLICT" | "LOCKED" | "NOT_FOUND"
  ) {
    super(message);
  }
}

export async function submitEvent(input: EventSubmission, user: AuthenticatedUser, services: DomainServices): Promise<TrackingEventDto> {
  ensureOwnEmployee(input.employeeId, user);
  await ensureWritable(services);
  validateEvent(input);

  const duplicate = await services.events.findById(input.eventId);
  if (duplicate) return duplicate;

  const project = await services.projects.findById(input.projectId);
  if (!project?.active) throw new DomainError("Project is not active.", "BAD_REQUEST");
  if (input.locationId) {
    const location = await services.locations.findById(input.locationId);
    if (!location?.active) throw new DomainError("Location is not active.", "BAD_REQUEST");
    if (location.projectId !== null && location.projectId !== input.projectId) {
      throw new DomainError("Location does not belong to the selected project.", "BAD_REQUEST");
    }
  }

  await assertValidSequence(input, services.events);
  await assertOncePerLocalDay(input, services.events);
  const event = { ...input, serverReceivedAt: services.clock.now().toISOString() };
  await services.events.insert(event);
  return event;
}

export async function syncBatch(events: EventSubmission[], user: AuthenticatedUser, services: DomainServices): Promise<SyncBatchResponse> {
  const status = await services.appStatus.get();
  if (status.status !== "ACTIVE") {
    return { results: events.map((event) => ({ eventId: event.eventId || "unknown", status: "BLOCKED", message: status.message })) };
  }

  const results: SyncBatchResponse["results"] = [];
  for (const event of events) {
    try {
      const existing = await services.events.findById(event.eventId);
      if (existing) {
        results.push({ eventId: event.eventId, status: "DUPLICATE", serverReceivedAt: existing.serverReceivedAt });
        continue;
      }
      const saved = await submitEvent(event, user, services);
      results.push({ eventId: event.eventId, status: "ACCEPTED", serverReceivedAt: saved.serverReceivedAt });
    } catch (error) {
      results.push({
        eventId: typeof event?.eventId === "string" ? event.eventId : "unknown",
        status: "REJECTED",
        message: error instanceof Error ? error.message : "Invalid event."
      });
    }
  }
  return { results };
}

export async function buildWeeklyTimesheet(
  user: AuthenticatedUser,
  weekStart: string,
  timezone: string,
  services: DomainServices
): Promise<WeeklyTimesheetResponse> {
  assertTimeZone(timezone);
  const startKey = parseDateKey(weekStart);
  const start = startOfDayInTimeZone(startKey, timezone);
  const end = startOfDayInTimeZone(addDateKeys(startKey, 7), timezone);
  const allEvents = await services.events.listByEmployee(user.employeeId);
  const sorted = allEvents.sort((a, b) => a.offlineCreatedAt.localeCompare(b.offlineCreatedAt));
  const projectNames = new Map((await services.projects.listActive()).map((project) => [project.projectId, project.name]));
  const days = new Map<string, number>();
  const projects = new Map<string, number>();
  const sessions: WeeklyTimesheetResponse["sessions"] = [];
  for (let index = 0; index < 7; index += 1) days.set(addDateKeys(startKey, index), 0);

  let open: TrackingEventDto | null = null;
  for (const event of sorted) {
    if (event.eventType === "CHECK_IN") {
      open = event;
      continue;
    }
    if (!open) continue;
    const sessionStart = new Date(open.offlineCreatedAt);
    const sessionEnd = new Date(event.offlineCreatedAt);
    if (sessionEnd > sessionStart && sessionEnd > start && sessionStart < end) {
      const boundedStart = sessionStart < start ? start : sessionStart;
      const boundedEnd = sessionEnd > end ? end : sessionEnd;
      const hours = roundHours((boundedEnd.getTime() - boundedStart.getTime()) / 36e5);
      sessions.push({
        checkInEventId: open.eventId,
        checkOutEventId: event.eventId,
        projectId: open.projectId,
        start: sessionStart.toISOString(),
        end: sessionEnd.toISOString(),
        hours
      });
      addHoursByDay(days, boundedStart, boundedEnd, timezone);
      projects.set(open.projectId, roundHours((projects.get(open.projectId) ?? 0) + hours));
    }
    open = null;
  }

  return {
    employeeId: user.employeeId,
    weekStart: startKey,
    weekEnd: addDateKeys(startKey, 6),
    timezone,
    totalHours: roundHours([...days.values()].reduce((sum, hours) => sum + hours, 0)),
    days: [...days.entries()].map(([date, hours]) => ({ date, hours: roundHours(hours) })),
    projects: [...projects.entries()].map(([projectId, hours]) => ({ projectId, projectName: projectNames.get(projectId) ?? projectId, hours: roundHours(hours) })),
    sessions,
    openSession: open,
    recentEvents: sorted.slice(-20).reverse()
  };
}

export async function ensureWritable(services: Pick<DomainServices, "appStatus">): Promise<void> {
  const status = await services.appStatus.get();
  if (status.status !== "ACTIVE") throw new DomainError(status.message || "Service is not writable.", "LOCKED");
}

function ensureOwnEmployee(employeeId: string, user: AuthenticatedUser): void {
  if (employeeId !== user.employeeId) throw new DomainError("Not authorized for this employee.", "FORBIDDEN");
}

function validateEvent(event: EventSubmission): void {
  if (!event.eventId || event.eventId.length < 8) throw new DomainError("Invalid event id.", "BAD_REQUEST");
  if (event.eventType !== "CHECK_IN" && event.eventType !== "CHECK_OUT") throw new DomainError("Invalid event type.", "BAD_REQUEST");
  if (!event.employeeId || !event.projectId || !event.deviceId) throw new DomainError("Missing required event field.", "BAD_REQUEST");
  if (!Number.isFinite(event.latitude) || event.latitude < -90 || event.latitude > 90) throw new DomainError("Invalid latitude.", "BAD_REQUEST");
  if (!Number.isFinite(event.longitude) || event.longitude < -180 || event.longitude > 180) throw new DomainError("Invalid longitude.", "BAD_REQUEST");
  if (event.accuracyMeters !== null && !Number.isFinite(event.accuracyMeters)) throw new DomainError("Invalid GPS accuracy.", "BAD_REQUEST");
  if (Number.isNaN(Date.parse(event.offlineCreatedAt))) throw new DomainError("Invalid offline timestamp.", "BAD_REQUEST");
  if (!event.localTimezone) throw new DomainError("Missing local timezone.", "BAD_REQUEST");
}

async function assertValidSequence(next: EventSubmission, repository: EventRepository): Promise<void> {
  const existing = await repository.listByEmployee(next.employeeId);
  const ordered = [...existing, next].sort((a, b) => a.offlineCreatedAt.localeCompare(b.offlineCreatedAt) || a.eventId.localeCompare(b.eventId));
  const index = ordered.findIndex((event) => event.eventId === next.eventId);
  const previous = ordered[index - 1];
  const following = ordered[index + 1];
  if (!previous && next.eventType === "CHECK_OUT") throw new DomainError("Cannot check out before checking in.", "CONFLICT");
  if (previous?.eventType === next.eventType) throw new DomainError(next.eventType === "CHECK_IN" ? "Already checked in." : "Already checked out.", "CONFLICT");
  if (following?.eventType === next.eventType) throw new DomainError(next.eventType === "CHECK_IN" ? "Already checked in." : "Already checked out.", "CONFLICT");
}

async function assertOncePerLocalDay(next: EventSubmission, repository: EventRepository): Promise<void> {
  const dateKey = dateKeyInTimeZone(new Date(next.offlineCreatedAt), next.localTimezone);
  const existing = await repository.listByEmployee(next.employeeId);
  const duplicate = existing.find((event) => event.eventType === next.eventType && dateKeyInTimeZone(new Date(event.offlineCreatedAt), next.localTimezone) === dateKey);
  if (duplicate) {
    throw new DomainError(next.eventType === "CHECK_IN" ? "Already checked in today." : "Already checked out today.", "CONFLICT");
  }
}

function parseDateKey(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new DomainError("weekStart must be YYYY-MM-DD.", "BAD_REQUEST");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || formatDateKey(date) !== value) throw new DomainError("weekStart must be a valid calendar date.", "BAD_REQUEST");
  return value;
}

function formatDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDateKeys(dateKey: string, days: number): string {
  const next = new Date(`${dateKey}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return formatDateKey(next);
}

function addHoursByDay(days: Map<string, number>, start: Date, end: Date, timezone: string): void {
  let cursor = new Date(start);
  while (cursor < end) {
    const nextDay = startOfDayInTimeZone(addDateKeys(dateKeyInTimeZone(cursor, timezone), 1), timezone);
    const segmentEnd = nextDay < end ? nextDay : end;
    const key = dateKeyInTimeZone(cursor, timezone);
    if (days.has(key)) days.set(key, (days.get(key) ?? 0) + (segmentEnd.getTime() - cursor.getTime()) / 36e5);
    cursor = segmentEnd;
  }
}

function assertTimeZone(timezone: string): void {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
  } catch {
    throw new DomainError("Invalid timezone.", "BAD_REQUEST");
  }
}

function dateKeyInTimeZone(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function startOfDayInTimeZone(dateKey: string, timezone: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  const utcMidnight = Date.UTC(year!, month! - 1, day!);
  let result = utcMidnight;
  // Repeat once so the offset is evaluated at the resolved instant (DST-safe).
  for (let index = 0; index < 2; index += 1) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(result));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const localAsUtc = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute), Number(values.second));
    result = utcMidnight - (localAsUtc - result);
  }
  return new Date(result);
}

function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}
