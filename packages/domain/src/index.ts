import type {
  AppStatusRecord,
  AuthenticatedUser,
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
};

export type LocationRepository = {
  listActive(): Promise<LocationDto[]>;
  findById(locationId: string): Promise<LocationDto | null>;
};

export type AppStatusRepository = {
  get(): Promise<AppStatusRecord>;
  set(next: AppStatusRecord): Promise<AppStatusRecord>;
};

export type UserRepository = {
  findAuthenticatedUser(userId: string): Promise<AuthenticatedUser | null>;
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
  }

  await assertValidSequence(input, services.events);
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
  const start = parseDateKey(weekStart);
  const end = addDays(start, 7);
  const allEvents = await services.events.listByEmployee(user.employeeId);
  const sorted = allEvents.sort((a, b) => a.offlineCreatedAt.localeCompare(b.offlineCreatedAt));
  const projectNames = new Map((await services.projects.listActive()).map((project) => [project.projectId, project.name]));
  const days = new Map<string, number>();
  const projects = new Map<string, number>();
  const sessions: WeeklyTimesheetResponse["sessions"] = [];
  for (let index = 0; index < 7; index += 1) days.set(formatDateKey(addDays(start, index)), 0);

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
      addHoursByDay(days, boundedStart, boundedEnd);
      projects.set(open.projectId, roundHours((projects.get(open.projectId) ?? 0) + hours));
    }
    open = null;
  }

  return {
    employeeId: user.employeeId,
    weekStart: formatDateKey(start),
    weekEnd: formatDateKey(addDays(start, 6)),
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
  const beforeOrAt = existing.filter((event) => event.offlineCreatedAt <= next.offlineCreatedAt).sort((a, b) => a.offlineCreatedAt.localeCompare(b.offlineCreatedAt));
  const latest = beforeOrAt.at(-1);
  if (!latest && next.eventType === "CHECK_OUT") throw new DomainError("Cannot check out before checking in.", "CONFLICT");
  if (latest?.eventType === next.eventType) throw new DomainError(next.eventType === "CHECK_IN" ? "Already checked in." : "Already checked out.", "CONFLICT");
}

function parseDateKey(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new DomainError("weekStart must be YYYY-MM-DD.", "BAD_REQUEST");
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function addHoursByDay(days: Map<string, number>, start: Date, end: Date): void {
  let cursor = new Date(start);
  while (cursor < end) {
    const nextDay = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 1));
    const segmentEnd = nextDay < end ? nextDay : end;
    const key = formatDateKey(cursor);
    if (days.has(key)) days.set(key, (days.get(key) ?? 0) + (segmentEnd.getTime() - cursor.getTime()) / 36e5);
    cursor = segmentEnd;
  }
}

function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}
