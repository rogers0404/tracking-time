import express from "express";
import { APP_STATUSES, type CreateEmployeeRequest, type CreateLocationRequest, type CreateProjectRequest, type EmployeeLoginRequest, type EventSubmission } from "@tracking/contracts";
import { buildWeeklyTimesheet, DomainError, submitEvent, syncBatch, type DomainServices } from "@tracking/domain";
import { authenticate, requireAdmin } from "./auth.js";
import type { ServerConfig } from "../config.js";
import { geocodeAddress } from "../infrastructure/geocode.js";
import type { SqliteUserRepository } from "../infrastructure/sqlite.js";

export function createApp(config: ServerConfig, services: DomainServices, users: SqliteUserRepository): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: config.bodyLimit }));

  app.get("/health", (_request, response) => response.json({ ok: true }));

  const router = express.Router();
  router.post("/auth/login", asyncHandler(async (request, response) => {
    const input = parseEmployeeLogin(request.body);
    response.json(await users.login(input.employeeId, input.accessCode, input.deviceId));
  }));

  // Every product endpoint requires an authenticated identity. Health remains
  // unauthenticated so load balancers can probe the service.
  router.use(asyncHandler(async (request, _response, next) => {
    await authenticate(request, users, config.localAuthEnabled);
    next();
  }));
  router.get("/app-status", asyncHandler(async (_request, response) => response.json(await services.appStatus.get())));
  router.get("/projects", asyncHandler(async (_request, response) => response.json({ projects: await services.projects.listActive() })));
  router.get("/locations", asyncHandler(async (_request, response) => response.json({ locations: await services.locations.listActive() })));
  router.get("/admin/employees", asyncHandler(async (request, response) => {
    requireAdmin(request, config.adminToken);
    response.json({ employees: await users.list() });
  }));

  router.post("/admin/app-status", asyncHandler(async (request, response) => {
    requireAdmin(request, config.adminToken);
    const status = request.body?.status;
    if (!APP_STATUSES.includes(status)) throw new DomainError("Invalid app status.", "BAD_REQUEST");
    response.json(
      await services.appStatus.set({
        status,
        message: typeof request.body?.message === "string" ? request.body.message : "",
        updatedAt: new Date().toISOString(),
        updatedBy: "local-admin"
      })
    );
  }));

  router.post("/admin/employees", asyncHandler(async (request, response) => {
    requireAdmin(request, config.adminToken);
    response.status(201).json(await users.create(parseEmployee(request.body)));
  }));

  router.post("/admin/projects", asyncHandler(async (request, response) => {
    requireAdmin(request, config.adminToken);
    response.status(201).json(await services.projects.create(parseProject(request.body)));
  }));

  router.post("/admin/locations", asyncHandler(async (request, response) => {
    requireAdmin(request, config.adminToken);
    const input = parseLocation(request.body);
    if (input.projectId) {
      const project = await services.projects.findById(input.projectId);
      if (!project?.active) throw new DomainError("Project is not active.", "BAD_REQUEST");
    }
    const coordinates = await geocodeAddress(input.approximateAddress);
    if (!coordinates) throw new DomainError("Could not find latitude and longitude for that address.", "BAD_REQUEST");
    response.status(201).json(await services.locations.create({ ...input, ...coordinates }));
  }));

  router.post("/events/check-in", eventHandler("CHECK_IN", services, users, config.localAuthEnabled));
  router.post("/events/check-out", eventHandler("CHECK_OUT", services, users, config.localAuthEnabled));
  router.post("/sync/batch", asyncHandler(async (request, response) => {
    const user = await authenticate(request, users, config.localAuthEnabled);
    if (!Array.isArray(request.body?.events)) throw new DomainError("events must be an array.", "BAD_REQUEST");
    response.json(await syncBatch(request.body.events as EventSubmission[], user, services));
  }));
  router.get("/timesheets/me/weekly", asyncHandler(async (request, response) => {
    const user = await authenticate(request, users, config.localAuthEnabled);
    const weekStart = String(request.query.weekStart ?? currentMonday());
    const timezone = String(request.query.timezone ?? "UTC");
    response.json(await buildWeeklyTimesheet(user, weekStart, timezone, services));
  }));

  app.use("/api/v1", router);
  app.use(errorHandler);
  return app;
}

function eventHandler(eventType: EventSubmission["eventType"], services: DomainServices, users: SqliteUserRepository, localAuthEnabled: boolean) {
  return asyncHandler(async (request, response) => {
    const user = await authenticate(request, users, localAuthEnabled);
    const input = request.body as EventSubmission;
    if (input.eventType !== eventType) throw new DomainError(`eventType must be ${eventType}.`, "BAD_REQUEST");
    response.status(201).json(await submitEvent(input, user, services));
  });
}

function asyncHandler(handler: express.RequestHandler): express.RequestHandler {
  return (request, response, next) => Promise.resolve(handler(request, response, next)).catch(next);
}

function parseEmployeeLogin(body: unknown): EmployeeLoginRequest {
  const input = asRecord(body);
  const employeeId = clean(input.employeeId);
  const accessCode = clean(input.accessCode);
  const deviceId = clean(input.deviceId);
  assertIdentifier(employeeId, "Employee ID");
  if (!/^\d{6}$/.test(accessCode)) throw new DomainError("Access code must be 6 digits.", "BAD_REQUEST");
  if (!deviceId) throw new DomainError("Device ID is required.", "BAD_REQUEST");
  return { employeeId, accessCode, deviceId };
}

function parseEmployee(body: unknown): CreateEmployeeRequest {
  const input = asRecord(body);
  const userId = clean(input.userId);
  const employeeId = clean(input.employeeId);
  const displayName = clean(input.displayName);
  const cellphone = clean(input.cellphone);
  if (userId) assertIdentifier(userId, "User ID");
  if (employeeId) assertIdentifier(employeeId, "Employee ID");
  if (!displayName) throw new DomainError("Display name is required.", "BAD_REQUEST");
  if (cellphone && !/^\+?[0-9][0-9\s().-]{6,24}$/.test(cellphone)) throw new DomainError("Cellphone must be a valid phone number.", "BAD_REQUEST");
  return { userId: userId || undefined, employeeId: employeeId || undefined, displayName, cellphone: cellphone || undefined };
}

function parseProject(body: unknown): CreateProjectRequest {
  const input = asRecord(body);
  const projectId = clean(input.projectId);
  const name = clean(input.name);
  if (projectId) assertIdentifier(projectId, "Project ID");
  if (!name) throw new DomainError("Project name is required.", "BAD_REQUEST");
  return { projectId: projectId || undefined, name };
}

function parseLocation(body: unknown): CreateLocationRequest {
  const input = asRecord(body);
  const locationId = clean(input.locationId);
  const projectId = clean(input.projectId);
  const name = clean(input.name);
  const approximateAddress = clean(input.approximateAddress);
  if (locationId) assertIdentifier(locationId, "Location ID");
  if (projectId) assertIdentifier(projectId, "Project ID");
  if (!name) throw new DomainError("Location name is required.", "BAD_REQUEST");
  if (!approximateAddress) throw new DomainError("Approximate address is required.", "BAD_REQUEST");
  return { locationId: locationId || undefined, projectId: projectId || null, name, approximateAddress };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) throw new DomainError("Request body must be an object.", "BAD_REQUEST");
  return value as Record<string, unknown>;
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function assertIdentifier(value: string, label: string): void {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/.test(value)) {
    throw new DomainError(`${label} must be 2-64 characters using letters, numbers, dashes, or underscores.`, "BAD_REQUEST");
  }
}

function errorHandler(error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction): void {
  const domainStatus: Record<string, number> = { BAD_REQUEST: 400, FORBIDDEN: 403, CONFLICT: 409, LOCKED: 423, NOT_FOUND: 404 };
  const statusCode =
    error instanceof DomainError ? domainStatus[error.code] :
    typeof error === "object" && error !== null && "statusCode" in error ? Number((error as { statusCode: unknown }).statusCode) :
    500;
  const message = error instanceof Error && statusCode < 500 ? error.message : "Unexpected server error.";
  if (statusCode >= 500) console.error(JSON.stringify({ level: "error", message: error instanceof Error ? error.message : "Unexpected error" }));
  response.status(statusCode).json({ message });
}

function currentMonday(): string {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = start.getUTCDay();
  start.setUTCDate(start.getUTCDate() + (day === 0 ? -6 : 1 - day));
  return start.toISOString().slice(0, 10);
}
