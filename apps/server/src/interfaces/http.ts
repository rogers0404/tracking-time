import express from "express";
import { APP_STATUSES, type EventSubmission } from "@tracking/contracts";
import { buildWeeklyTimesheet, DomainError, submitEvent, syncBatch, type DomainServices } from "@tracking/domain";
import { authenticate, requireAdmin } from "./auth.js";
import type { ServerConfig } from "../config.js";
import type { SqliteUserRepository } from "../infrastructure/sqlite.js";

export function createApp(config: ServerConfig, services: DomainServices, users: SqliteUserRepository): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: config.bodyLimit }));

  app.get("/health", (_request, response) => response.json({ ok: true }));

  const router = express.Router();
  // Every product endpoint requires an authenticated identity. Health remains
  // unauthenticated so load balancers can probe the service.
  router.use(asyncHandler(async (request, _response, next) => {
    await authenticate(request, users, config.localAuthEnabled);
    next();
  }));
  router.get("/app-status", asyncHandler(async (_request, response) => response.json(await services.appStatus.get())));
  router.get("/projects", asyncHandler(async (_request, response) => response.json({ projects: await services.projects.listActive() })));
  router.get("/locations", asyncHandler(async (_request, response) => response.json({ locations: await services.locations.listActive() })));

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
