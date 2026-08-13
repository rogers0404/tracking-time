import test from "node:test";
import assert from "node:assert/strict";
import type { AppStatusRecord, EventSubmission, LocationDto, ProjectDto, TrackingEventDto } from "@tracking/contracts";
import { buildWeeklyTimesheet, submitEvent, syncBatch, type DomainServices } from "./index.js";

const user = { userId: "u1", employeeId: "emp-1", roles: ["employee"] };

test("online check-in and check-out create weekly totals by day and project", async () => {
  const services = memoryServices();
  await submitEvent(event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z"), user, services);
  await submitEvent(event("event-out-1", "CHECK_OUT", "2026-08-10T20:30:00.000Z"), user, services);

  const week = await buildWeeklyTimesheet(user, "2026-08-10", "America/New_York", services);
  assert.equal(week.totalHours, 8.5);
  assert.equal(week.days[0]?.hours, 8.5);
  assert.equal(week.projects[0]?.hours, 8.5);
});

test("double check-in and checkout without check-in are rejected", async () => {
  const services = memoryServices();
  await assert.rejects(() => submitEvent(event("event-out-first", "CHECK_OUT", "2026-08-10T12:00:00.000Z"), user, services), /Cannot check out/);
  await submitEvent(event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z"), user, services);
  await assert.rejects(() => submitEvent(event("event-in-2", "CHECK_IN", "2026-08-10T13:00:00.000Z"), user, services), /Already checked in/);
});

test("sync is idempotent and partial batch failures do not block valid events", async () => {
  const services = memoryServices();
  const batch = await syncBatch(
    [
      event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z"),
      { ...event("event-bad-1", "CHECK_OUT", "2026-08-10T18:00:00.000Z"), latitude: 999 },
      event("event-out-1", "CHECK_OUT", "2026-08-10T20:00:00.000Z")
    ],
    user,
    services
  );
  assert.deepEqual(batch.results.map((result) => result.status), ["ACCEPTED", "REJECTED", "ACCEPTED"]);
  const duplicate = await syncBatch([event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z")], user, services);
  assert.equal(duplicate.results[0]?.status, "DUPLICATE");
});

test("read only and disabled modes block writes and sync", async () => {
  const services = memoryServices({ status: "READ_ONLY", message: "Paused", updatedAt: "2026-08-10T00:00:00.000Z", updatedBy: "test" });
  await assert.rejects(() => submitEvent(event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z"), user, services), /Paused/);
  const batch = await syncBatch([event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z")], user, services);
  assert.equal(batch.results[0]?.status, "BLOCKED");
});

test("authorization rejects another employee and malformed weekStart", async () => {
  const services = memoryServices();
  await assert.rejects(() => submitEvent({ ...event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z"), employeeId: "emp-2" }, user, services), /Not authorized/);
  await assert.rejects(() => buildWeeklyTimesheet(user, "08/10/2026", "America/New_York", services), /YYYY-MM-DD/);
});

test("a location must belong to the selected project", async () => {
  const services = memoryServices();
  await assert.rejects(
    () => submitEvent({ ...event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z"), projectId: "project-2" }, user, services),
    /Location does not belong/
  );
});

test("a delayed event cannot create an invalid sequence around later events", async () => {
  const services = memoryServices();
  await submitEvent(event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z"), user, services);
  await submitEvent(event("event-out-1", "CHECK_OUT", "2026-08-10T20:00:00.000Z"), user, services);
  await assert.rejects(() => submitEvent(event("event-out-delayed", "CHECK_OUT", "2026-08-10T16:00:00.000Z"), user, services), /Already checked out/);
});

test("only one check-in and one check-out are accepted per local day", async () => {
  const services = memoryServices();
  await submitEvent(event("event-in-1", "CHECK_IN", "2026-08-10T12:00:00.000Z"), user, services);
  await submitEvent(event("event-out-1", "CHECK_OUT", "2026-08-10T20:00:00.000Z"), user, services);
  await assert.rejects(() => submitEvent(event("event-in-2", "CHECK_IN", "2026-08-10T21:00:00.000Z"), user, services), /Already checked in today/);

  const overnight = memoryServices();
  await submitEvent(event("event-in-prev", "CHECK_IN", "2026-08-10T02:00:00.000Z"), user, overnight);
  await submitEvent(event("event-out-today", "CHECK_OUT", "2026-08-10T12:00:00.000Z"), user, overnight);
  await submitEvent(event("event-in-today", "CHECK_IN", "2026-08-10T16:00:00.000Z"), user, overnight);
  await assert.rejects(() => submitEvent(event("event-out-2", "CHECK_OUT", "2026-08-10T22:00:00.000Z"), user, overnight), /Already checked out today/);
});

test("weekly totals use the requested timezone for week and day boundaries", async () => {
  const services = memoryServices();
  await submitEvent(event("event-in-1", "CHECK_IN", "2026-08-11T03:00:00.000Z"), user, services);
  await submitEvent(event("event-out-1", "CHECK_OUT", "2026-08-11T05:00:00.000Z"), user, services);
  const week = await buildWeeklyTimesheet(user, "2026-08-10", "America/New_York", services);
  assert.equal(week.totalHours, 2);
  assert.equal(week.days[0]?.hours, 1);
  assert.equal(week.days[1]?.hours, 1);
});

function event(eventId: string, eventType: EventSubmission["eventType"], offlineCreatedAt: string): EventSubmission {
  return {
    eventId,
    employeeId: "emp-1",
    eventType,
    projectId: "project-1",
    locationId: "loc-1",
    locationName: "Main Office",
    latitude: 40.75,
    longitude: -73.99,
    accuracyMeters: 12,
    deviceId: "device-1",
    offlineCreatedAt,
    localTimezone: "America/New_York"
  };
}

function memoryServices(appStatus?: AppStatusRecord): DomainServices {
  const events: TrackingEventDto[] = [];
  const projects: ProjectDto[] = [{ projectId: "project-1", name: "Build Site", active: true }, { projectId: "project-2", name: "Other Site", active: true }];
  const locations: LocationDto[] = [{ locationId: "loc-1", projectId: "project-1", name: "Main Office", approximateAddress: null, latitude: 40.75, longitude: -73.99, active: true }];
  const status = appStatus ?? { status: "ACTIVE", message: "Active", updatedAt: "2026-08-10T00:00:00.000Z", updatedBy: "test" };
  return {
    clock: { now: () => new Date("2026-08-10T21:00:00.000Z") },
    appStatus: { get: async () => status, set: async (next) => Object.assign(status, next) },
    events: {
      findById: async (eventId) => events.find((item) => item.eventId === eventId) ?? null,
      listByEmployee: async (employeeId) => events.filter((item) => item.employeeId === employeeId),
      listByEmployeeBetween: async (employeeId, start, end) => events.filter((item) => item.employeeId === employeeId && item.offlineCreatedAt >= start && item.offlineCreatedAt < end),
      insert: async (eventItem) => {
        events.push(eventItem);
      }
    },
    projects: {
      listActive: async () => projects,
      findById: async (projectId) => projects.find((item) => item.projectId === projectId) ?? null,
      create: async (input) => ({ projectId: input.projectId ?? `project-${projects.length + 1}`, name: input.name, active: true })
    },
    locations: {
      listActive: async () => locations,
      findById: async (locationId) => locations.find((item) => item.locationId === locationId) ?? null,
      create: async (input) => ({ locationId: input.locationId ?? `loc-${locations.length + 1}`, projectId: input.projectId, name: input.name, approximateAddress: input.approximateAddress, latitude: input.latitude, longitude: input.longitude, active: true })
    }
  };
}
