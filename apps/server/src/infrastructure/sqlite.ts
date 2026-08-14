import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AppStatusRecord, AuthenticatedUser, CreateEmployeeRequest, CreateLocationRecord, CreateProjectRequest, EmployeeCreatedResponse, EmployeeDto, EmployeeLoginResponse, LocationDto, ProjectDto, TrackingEventDto } from "@tracking/contracts";
import { DomainError, type AppStatusRepository, type EventRepository, type LocationRepository, type ProjectRepository, type UserRepository } from "@tracking/domain";

export function openDatabase(databasePath: string): DatabaseSync {
  mkdirSync(path.dirname(databasePath), { recursive: true });
  return new DatabaseSync(databasePath);
}

export function migrate(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      cellphone TEXT,
      roles_json TEXT NOT NULL,
      access_code_hash TEXT,
      access_code_created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS projects (
      project_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS locations (
      location_id TEXT PRIMARY KEY,
      project_id TEXT,
      name TEXT NOT NULL,
      approximate_address TEXT,
      latitude REAL,
      longitude REAL,
      active INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      event_id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      project_id TEXT NOT NULL,
      location_id TEXT,
      location_name TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      accuracy_meters REAL,
      device_id TEXT NOT NULL,
      offline_created_at TEXT NOT NULL,
      local_timezone TEXT NOT NULL,
      server_received_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_employee_time ON events(employee_id, offline_created_at);
    CREATE TABLE IF NOT EXISTS app_status (
      singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
      status TEXT NOT NULL,
      message TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS session_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(user_id)
    );
  `);
  const locationColumns = db.prepare("PRAGMA table_info(locations)").all().map((row) => String((row as { name: unknown }).name));
  if (!locationColumns.includes("approximate_address")) {
    db.exec("ALTER TABLE locations ADD COLUMN approximate_address TEXT");
  }
  const userColumns = db.prepare("PRAGMA table_info(users)").all().map((row) => String((row as { name: unknown }).name));
  if (!userColumns.includes("access_code_hash")) {
    db.exec("ALTER TABLE users ADD COLUMN access_code_hash TEXT");
  }
  if (!userColumns.includes("access_code_created_at")) {
    db.exec("ALTER TABLE users ADD COLUMN access_code_created_at TEXT");
  }
  if (!userColumns.includes("cellphone")) {
    db.exec("ALTER TABLE users ADD COLUMN cellphone TEXT");
  }
}

export function seed(db: DatabaseSync): void {
  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO app_status(singleton_id, status, message, updated_at, updated_by) VALUES(1, ?, ?, ?, ?)").run("ACTIVE", "Service is available.", now, "seed");
  db.prepare("INSERT OR IGNORE INTO users(user_id, employee_id, display_name, roles_json) VALUES(?, ?, ?, ?)").run("local-user", "emp-1", "Local Employee", JSON.stringify(["employee"]));
  db.prepare("UPDATE users SET access_code_hash = ?, access_code_created_at = ? WHERE user_id = ? AND access_code_hash IS NULL").run(hashSecret("000000"), now, "local-user");
  db.prepare("INSERT OR IGNORE INTO projects(project_id, name, active) VALUES(?, ?, ?)").run("project-1", "Build Site Alpha", 1);
  db.prepare("INSERT OR IGNORE INTO projects(project_id, name, active) VALUES(?, ?, ?)").run("project-2", "Warehouse Retrofit", 1);
  db.prepare("INSERT OR IGNORE INTO locations(location_id, project_id, name, latitude, longitude, active) VALUES(?, ?, ?, ?, ?, ?)").run("loc-1", "project-1", "Main Office", 40.7505, -73.9934, 1);
  db.prepare("INSERT OR IGNORE INTO locations(location_id, project_id, name, latitude, longitude, active) VALUES(?, ?, ?, ?, ?, ?)").run("loc-2", "project-1", "North Gate", 40.7511, -73.994, 1);
  db.prepare("INSERT OR IGNORE INTO locations(location_id, project_id, name, latitude, longitude, active) VALUES(?, ?, ?, ?, ?, ?)").run("loc-3", "project-2", "Warehouse", 40.7306, -73.9352, 1);
}

export class SqliteEventRepository implements EventRepository {
  constructor(private readonly db: DatabaseSync) {}

  async findById(eventId: string): Promise<TrackingEventDto | null> {
    const row = this.db.prepare("SELECT * FROM events WHERE event_id = ?").get(eventId);
    return row ? toEvent(row as EventRow) : null;
  }

  async listByEmployee(employeeId: string): Promise<TrackingEventDto[]> {
    return this.db.prepare("SELECT * FROM events WHERE employee_id = ? ORDER BY offline_created_at ASC").all(employeeId).map((row) => toEvent(row as EventRow));
  }

  async listByEmployeeBetween(employeeId: string, startInclusive: string, endExclusive: string): Promise<TrackingEventDto[]> {
    return this.db
      .prepare("SELECT * FROM events WHERE employee_id = ? AND offline_created_at >= ? AND offline_created_at < ? ORDER BY offline_created_at ASC")
      .all(employeeId, startInclusive, endExclusive)
      .map((row) => toEvent(row as EventRow));
  }

  async insert(event: TrackingEventDto): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO events(event_id, employee_id, event_type, project_id, location_id, location_name, latitude, longitude, accuracy_meters, device_id, offline_created_at, local_timezone, server_received_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        event.eventId,
        event.employeeId,
        event.eventType,
        event.projectId,
        event.locationId,
        event.locationName,
        event.latitude,
        event.longitude,
        event.accuracyMeters,
        event.deviceId,
        event.offlineCreatedAt,
        event.localTimezone,
        event.serverReceivedAt
      );
  }
}

export class SqliteProjectRepository implements ProjectRepository {
  constructor(private readonly db: DatabaseSync) {}
  async listActive(): Promise<ProjectDto[]> {
    return this.db.prepare("SELECT * FROM projects WHERE active = 1 ORDER BY name").all().map((row) => toProject(row as ProjectRow));
  }
  async findById(projectId: string): Promise<ProjectDto | null> {
    const row = this.db.prepare("SELECT * FROM projects WHERE project_id = ?").get(projectId);
    return row ? toProject(row as ProjectRow) : null;
  }
  async create(input: CreateProjectRequest): Promise<ProjectDto> {
    const projectId = input.projectId ?? nextSequentialId(this.db, "projects", "project_id", "project");
    try {
      this.db.prepare("INSERT INTO projects(project_id, name, active) VALUES(?, ?, 1)").run(projectId, input.name);
    } catch (error) {
      throw mapSqliteConstraint(error, "Project ID already exists.");
    }
    const created = await this.findById(projectId);
    if (!created) throw new DomainError("Could not create project.", "BAD_REQUEST");
    return created;
  }
}

export class SqliteLocationRepository implements LocationRepository {
  constructor(private readonly db: DatabaseSync) {}
  async listActive(): Promise<LocationDto[]> {
    return this.db.prepare("SELECT * FROM locations WHERE active = 1 ORDER BY name").all().map((row) => toLocation(row as LocationRow));
  }
  async findById(locationId: string): Promise<LocationDto | null> {
    const row = this.db.prepare("SELECT * FROM locations WHERE location_id = ?").get(locationId);
    return row ? toLocation(row as LocationRow) : null;
  }
  async create(input: CreateLocationRecord): Promise<LocationDto> {
    const locationId = input.locationId ?? nextSequentialId(this.db, "locations", "location_id", "loc");
    try {
      this.db
        .prepare("INSERT INTO locations(location_id, project_id, name, approximate_address, latitude, longitude, active) VALUES(?, ?, ?, ?, ?, ?, 1)")
        .run(locationId, input.projectId, input.name, input.approximateAddress, input.latitude, input.longitude);
    } catch (error) {
      throw mapSqliteConstraint(error, "Location ID already exists.");
    }
    const created = await this.findById(locationId);
    if (!created) throw new DomainError("Could not create location.", "BAD_REQUEST");
    return created;
  }
}

export class SqliteAppStatusRepository implements AppStatusRepository {
  constructor(private readonly db: DatabaseSync) {}
  async get(): Promise<AppStatusRecord> {
    const row = this.db.prepare("SELECT * FROM app_status WHERE singleton_id = 1").get() as StatusRow | undefined;
    if (!row) return { status: "ACTIVE", message: "Service is available.", updatedAt: new Date().toISOString(), updatedBy: "default" };
    return { status: row.status as AppStatusRecord["status"], message: row.message, updatedAt: row.updated_at, updatedBy: row.updated_by };
  }
  async set(next: AppStatusRecord): Promise<AppStatusRecord> {
    this.db
      .prepare("INSERT OR REPLACE INTO app_status(singleton_id, status, message, updated_at, updated_by) VALUES(1, ?, ?, ?, ?)")
      .run(next.status, next.message, next.updatedAt, next.updatedBy);
    return next;
  }
}

export class SqliteUserRepository implements UserRepository {
  constructor(private readonly db: DatabaseSync) {}
  async findAuthenticatedUser(userId: string): Promise<AuthenticatedUser | null> {
    const row = this.db.prepare("SELECT * FROM users WHERE user_id = ?").get(userId) as UserRow | undefined;
    return row ? { userId: row.user_id, employeeId: row.employee_id, roles: JSON.parse(row.roles_json) as string[] } : null;
  }
  async findAuthenticatedUserBySessionToken(token: string): Promise<AuthenticatedUser | null> {
    const row = this.db
      .prepare(
        `SELECT users.* FROM session_tokens
         INNER JOIN users ON users.user_id = session_tokens.user_id
         WHERE session_tokens.token_hash = ? AND session_tokens.expires_at > ?`
      )
      .get(hashSecret(token), new Date().toISOString()) as UserRow | undefined;
    return row ? { userId: row.user_id, employeeId: row.employee_id, roles: JSON.parse(row.roles_json) as string[] } : null;
  }
  async list(): Promise<EmployeeDto[]> {
    return this.db.prepare("SELECT * FROM users ORDER BY display_name").all().map((row) => toEmployee(row as UserRow));
  }
  async create(input: CreateEmployeeRequest): Promise<EmployeeCreatedResponse> {
    const employeeId = input.employeeId ?? nextSequentialId(this.db, "users", "employee_id", "emp");
    const userId = input.userId ?? nextSequentialId(this.db, "users", "user_id", "user");
    const accessCode = createAccessCode();
    const now = new Date().toISOString();
    try {
      this.db
        .prepare("INSERT INTO users(user_id, employee_id, display_name, cellphone, roles_json, access_code_hash, access_code_created_at) VALUES(?, ?, ?, ?, ?, ?, ?)")
        .run(userId, employeeId, input.displayName, input.cellphone ?? null, JSON.stringify(["employee"]), hashSecret(accessCode), now);
    } catch (error) {
      throw mapSqliteConstraint(error, "User ID or employee ID already exists.");
    }
    const row = this.db.prepare("SELECT * FROM users WHERE user_id = ?").get(userId) as UserRow | undefined;
    if (!row) throw new DomainError("Could not create employee.", "BAD_REQUEST");
    return { employee: toEmployee(row), accessCode };
  }
  async login(employeeId: string, accessCode: string, deviceId: string): Promise<EmployeeLoginResponse> {
    const row = this.db.prepare("SELECT * FROM users WHERE employee_id = ?").get(employeeId) as UserRow | undefined;
    if (!row?.access_code_hash || !secureEqual(hashSecret(accessCode), row.access_code_hash)) {
      throw Object.assign(new Error("Invalid employee ID or access code."), { statusCode: 401 });
    }

    const token = randomBytes(32).toString("base64url");
    const createdAt = new Date();
    const expiresAt = new Date(createdAt);
    expiresAt.setUTCDate(expiresAt.getUTCDate() + 30);
    this.db
      .prepare("INSERT INTO session_tokens(token_hash, user_id, device_id, created_at, expires_at) VALUES(?, ?, ?, ?, ?)")
      .run(hashSecret(token), row.user_id, deviceId, createdAt.toISOString(), expiresAt.toISOString());

    return {
      employee: toEmployee(row),
      session: { token, expiresAt: expiresAt.toISOString() }
    };
  }
}

type EventRow = Record<string, unknown>;
type ProjectRow = Record<string, unknown>;
type LocationRow = Record<string, unknown>;
type StatusRow = { status: string; message: string; updated_at: string; updated_by: string };
type UserRow = { user_id: string; employee_id: string; display_name: string; cellphone?: string | null; roles_json: string; access_code_hash?: string | null };

function toEvent(row: EventRow): TrackingEventDto {
  return {
    eventId: String(row.event_id),
    employeeId: String(row.employee_id),
    eventType: row.event_type as TrackingEventDto["eventType"],
    projectId: String(row.project_id),
    locationId: row.location_id === null ? null : String(row.location_id),
    locationName: row.location_name === null ? null : String(row.location_name),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracyMeters: row.accuracy_meters === null ? null : Number(row.accuracy_meters),
    deviceId: String(row.device_id),
    offlineCreatedAt: String(row.offline_created_at),
    localTimezone: String(row.local_timezone),
    serverReceivedAt: String(row.server_received_at)
  };
}

function toProject(row: ProjectRow): ProjectDto {
  return { projectId: String(row.project_id), name: String(row.name), active: Number(row.active) === 1 };
}

function toLocation(row: LocationRow): LocationDto {
  return {
    locationId: String(row.location_id),
    projectId: row.project_id === null ? null : String(row.project_id),
    name: String(row.name),
    approximateAddress: row.approximate_address === null || row.approximate_address === undefined ? null : String(row.approximate_address),
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    active: Number(row.active) === 1
  };
}

function toEmployee(row: UserRow): EmployeeDto {
  return {
    userId: row.user_id,
    employeeId: row.employee_id,
    displayName: row.display_name,
    cellphone: row.cellphone ?? null,
    roles: JSON.parse(row.roles_json) as string[]
  };
}

function mapSqliteConstraint(error: unknown, message: string): Error {
  if (error instanceof Error && error.message.includes("constraint")) return new DomainError(message, "CONFLICT");
  return error instanceof Error ? error : new Error("Database write failed.");
}

function nextSequentialId(db: DatabaseSync, tableName: "users" | "projects" | "locations", columnName: "user_id" | "employee_id" | "project_id" | "location_id", prefix: string): string {
  const rows = db.prepare(`SELECT ${columnName} AS id FROM ${tableName}`).all() as Array<{ id: unknown }>;
  const pattern = new RegExp(`^${escapeRegExp(prefix)}-(\\d+)$`);
  const used = new Set<string>();
  let max = 0;
  for (const row of rows) {
    const id = String(row.id);
    used.add(id);
    const match = pattern.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  let next = max + 1;
  let candidate = `${prefix}-${next}`;
  while (used.has(candidate)) {
    next += 1;
    candidate = `${prefix}-${next}`;
  }
  return candidate;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function createAccessCode(): string {
  return String(randomInt(100000, 999999));
}

function randomInt(min: number, max: number): number {
  const range = max - min + 1;
  const value = randomBytes(4).readUInt32BE(0);
  return min + (value % range);
}

function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function secureEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}
