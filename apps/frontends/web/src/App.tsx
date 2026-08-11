import { useEffect, useMemo, useState } from "react";
import type { AppStatus, AppStatusRecord, EventSubmission, LocationDto, ProjectDto, TrackingEventDto, WeeklyTimesheetResponse } from "@tracking/contracts";
import { api } from "./api";
import { ADMIN_TOKEN, LOCAL_EMPLOYEE_ID } from "./config";
import { currentMonday, dateKeyInTimeZone, formatDateTime, localTimezone } from "./dates";
import { captureLocation } from "./location";
import { getDeviceId, listLocalEvents, saveLocalEvent, setLastKnownStatus } from "./storage";
import { syncQueuedEvents } from "./sync";
import type { LocalQueuedEvent } from "./types";
import "./styles.css";

type View = "clock" | "week" | "events" | "admin";

const defaultStatus: AppStatusRecord = {
  status: "ACTIVE",
  message: "Checking service status...",
  updatedAt: new Date(0).toISOString(),
  updatedBy: "web"
};

export default function App() {
  const [view, setView] = useState<View>("clock");
  const [employeeId, setEmployeeId] = useState(LOCAL_EMPLOYEE_ID);
  const [status, setStatus] = useState<AppStatusRecord>(defaultStatus);
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [locations, setLocations] = useState<LocationDto[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [weekStart, setWeekStart] = useState(currentMonday());
  const [weekly, setWeekly] = useState<WeeklyTimesheetResponse | null>(null);
  const [localEvents, setLocalEvents] = useState<LocalQueuedEvent[]>([]);
  const [adminToken, setAdminToken] = useState(ADMIN_TOKEN);
  const [adminStatus, setAdminStatus] = useState<AppStatus>("ACTIVE");
  const [adminMessage, setAdminMessage] = useState("Service is available.");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const timezone = useMemo(localTimezone, []);
  const writable = status.status === "ACTIVE";
  const locationsForProject = useMemo(
    () => locations.filter((location) => location.projectId === null || location.projectId === selectedProjectId),
    [locations, selectedProjectId]
  );
  const selectedProject = projects.find((project) => project.projectId === selectedProjectId);
  const selectedLocation = locations.find((location) => location.locationId === selectedLocationId) ?? null;
  const queuedCount = localEvents.filter((event) => event.syncStatus === "PENDING" || event.syncStatus === "FAILED").length;
  const todayKey = dateKeyInTimeZone(new Date().toISOString(), timezone);
  const todayEvents = getTodayEvents(weekly, localEvents, todayKey, timezone);
  const checkedInToday = todayEvents.some((event) => event.eventType === "CHECK_IN");
  const checkedOutToday = todayEvents.some((event) => event.eventType === "CHECK_OUT");
  const canCheckIn = writable && !busy && !checkedInToday;
  const canCheckOut = writable && !busy && checkedInToday && !checkedOutToday;

  useEffect(() => {
    void boot();
    const onOnline = () => void syncAndRefresh();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  useEffect(() => {
    if (projects.length && !selectedProjectId) setSelectedProjectId(projects[0]!.projectId);
  }, [projects, selectedProjectId]);

  useEffect(() => {
    const filtered = locationsForProject;
    if (filtered.length && !filtered.some((location) => location.locationId === selectedLocationId)) {
      setSelectedLocationId(filtered[0]!.locationId);
    }
  }, [locationsForProject, selectedLocationId]);

  async function boot(): Promise<void> {
    await refreshStatus();
    await refreshReferenceData();
    await refreshWeek();
    await refreshLocalEvents();
    await syncAndRefresh();
  }

  async function refreshStatus(): Promise<AppStatusRecord | null> {
    try {
      const next = await api.appStatus();
      setStatus(next);
      setAdminStatus(next.status);
      setAdminMessage(next.message);
      await setLastKnownStatus(next);
      return next;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load app status.");
      return null;
    }
  }

  async function refreshReferenceData(): Promise<void> {
    const [projectResult, locationResult] = await Promise.all([api.projects(), api.locations()]);
    setProjects(projectResult.projects);
    setLocations(locationResult.locations);
  }

  async function refreshWeek(): Promise<void> {
    try {
      setWeekly(await api.week(weekStart, timezone));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not refresh weekly summary.");
    }
  }

  async function refreshLocalEvents(): Promise<void> {
    setLocalEvents(await listLocalEvents());
  }

  async function syncAndRefresh(): Promise<void> {
    const latestStatus = await refreshStatus();
    if (latestStatus && latestStatus.status !== "ACTIVE") return;
    try {
      const synced = await syncQueuedEvents();
      if (synced > 0) setNotice(`Synced ${synced} event${synced === 1 ? "" : "s"}.`);
      await refreshLocalEvents();
      await refreshWeek();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Sync failed.");
      await refreshLocalEvents();
    }
  }

  async function punch(eventType: EventSubmission["eventType"]): Promise<void> {
    if (eventType === "CHECK_IN" && checkedInToday) {
      setNotice("You already checked in today.");
      return;
    }
    if (eventType === "CHECK_OUT" && checkedOutToday) {
      setNotice("You already checked out today.");
      return;
    }
    if (eventType === "CHECK_OUT" && !checkedInToday) {
      setNotice("Check in first before checking out today.");
      return;
    }
    if (!writable) {
      setNotice(status.status === "DISABLED" ? "The owner disabled the service." : "The service is read-only.");
      return;
    }
    if (!selectedProject) {
      setNotice("Choose a project before recording time.");
      return;
    }
    setBusy(true);
    try {
      const position = await captureLocation();
      const event: EventSubmission = {
        eventId: crypto.randomUUID(),
        employeeId,
        eventType,
        projectId: selectedProject.projectId,
        locationId: selectedLocation?.locationId ?? null,
        locationName: selectedLocation?.name ?? null,
        latitude: position.latitude,
        longitude: position.longitude,
        accuracyMeters: position.accuracyMeters,
        deviceId: getDeviceId(),
        offlineCreatedAt: position.capturedAt,
        localTimezone: timezone
      };
      await saveLocalEvent(event);
      setNotice(`${eventType === "CHECK_IN" ? "Check-in" : "Check-out"} saved locally.`);
      await refreshLocalEvents();
      await syncAndRefresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save event.");
    } finally {
      setBusy(false);
    }
  }

  async function saveStatus(): Promise<void> {
    setBusy(true);
    try {
      const next = await api.setAppStatus(adminStatus, adminMessage, adminToken);
      setStatus(next);
      await setLastKnownStatus(next);
      setNotice(`Application status changed to ${next.status}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">React web frontend</p>
          <h1>Employee Time Tracking</h1>
        </div>
        <div className={navigator.onLine ? "pill success" : "pill danger"}>{navigator.onLine ? "Online" : "Offline"}</div>
      </header>

      {status.status !== "ACTIVE" && (
        <section className={status.status === "DISABLED" ? "banner danger" : "banner warning"}>
          <strong>{status.status === "DISABLED" ? "Service unavailable" : "Read-only mode"}</strong>
          <span>{status.message || "Writes are paused."}</span>
        </section>
      )}

      {notice && <section className="banner neutral">{notice}</section>}

      <section className="identity-row">
        <label>
          Employee ID
          <input value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} />
        </label>
        <label>
          Week start
          <input type="date" value={weekStart} onChange={(event) => setWeekStart(event.target.value)} />
        </label>
        <button className="secondary" onClick={() => void refreshWeek()}>Refresh Week</button>
      </section>

      <nav className="tabs">
        {(["clock", "week", "events", "admin"] as View[]).map((item) => (
          <button key={item} className={view === item ? "active" : ""} onClick={() => setView(item)}>
            {item}
          </button>
        ))}
      </nav>

      {view === "clock" && (
        <section className="panel grid-two">
          <div>
            <h2>Clock</h2>
            <label>
              Project
              <select value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)}>
                {projects.map((project) => <option key={project.projectId} value={project.projectId}>{project.name}</option>)}
              </select>
            </label>
            <label>
              Location
              <select value={selectedLocationId} onChange={(event) => setSelectedLocationId(event.target.value)}>
                {locationsForProject.map((location) => <option key={location.locationId} value={location.locationId}>{location.name}</option>)}
              </select>
            </label>
            <div className="action-row">
              <button disabled={!canCheckIn} onClick={() => void punch("CHECK_IN")}>Check In</button>
              <button disabled={!canCheckOut} onClick={() => void punch("CHECK_OUT")}>Check Out</button>
              <button className="secondary" disabled={busy || !writable} onClick={() => void syncAndRefresh()}>Sync Now</button>
            </div>
            <p className="helper-text">{buttonGuidance(writable, checkedInToday, checkedOutToday)}</p>
          </div>
          <aside className="summary-box">
            <span>Queued</span>
            <strong>{queuedCount}</strong>
            <p>{status.status} · {status.message}</p>
            <p>Today: {checkedInToday ? "checked in" : "not checked in"} · {checkedOutToday ? "checked out" : "not checked out"}</p>
          </aside>
        </section>
      )}

      {view === "week" && (
        <section className="panel">
          <div className="section-heading">
            <h2>This week</h2>
            <strong className="hours">{weekly?.totalHours ?? 0}h</strong>
          </div>
          <div className="metric-grid">
            {weekly?.days.map((day) => (
              <div className="metric" key={day.date}>
                <span>{day.date}</span>
                <strong>{day.hours}h</strong>
              </div>
            ))}
          </div>
          <h3>Projects</h3>
          <div className="rows">
            {(weekly?.projects.length ? weekly.projects : []).map((project) => (
              <Row key={project.projectId} left={project.projectName} right={`${project.hours}h`} />
            ))}
          </div>
        </section>
      )}

      {view === "events" && (
        <section className="panel">
          <h2>Recent events</h2>
          <div className="rows">
            {(weekly?.recentEvents.length ? weekly.recentEvents : localEvents).map((event) => (
              <EventRow key={event.eventId} event={event} />
            ))}
          </div>
        </section>
      )}

      {view === "admin" && (
        <section className="panel">
          <h2>Owner status switch</h2>
          <label>
            Admin token
            <input value={adminToken} onChange={(event) => setAdminToken(event.target.value)} />
          </label>
          <label>
            Status
            <select value={adminStatus} onChange={(event) => setAdminStatus(event.target.value as AppStatus)}>
              <option value="ACTIVE">ACTIVE</option>
              <option value="READ_ONLY">READ_ONLY</option>
              <option value="DISABLED">DISABLED</option>
            </select>
          </label>
          <label>
            Message
            <input value={adminMessage} onChange={(event) => setAdminMessage(event.target.value)} />
          </label>
          <button disabled={busy} onClick={() => void saveStatus()}>Save Status</button>
        </section>
      )}
    </main>
  );
}

function EventRow({ event }: { event: TrackingEventDto | LocalQueuedEvent }) {
  const status = "syncStatus" in event ? ` · ${event.syncStatus}` : "";
  return <Row left={event.eventType} right={`${formatDateTime(event.offlineCreatedAt)} · ${event.locationName ?? "No location"}${status}`} />;
}

function getTodayEvents(weekly: WeeklyTimesheetResponse | null, localEvents: LocalQueuedEvent[], todayKey: string, timezone: string): Array<TrackingEventDto | LocalQueuedEvent> {
  const byId = new Map<string, TrackingEventDto | LocalQueuedEvent>();
  for (const event of weekly?.recentEvents ?? []) {
    if (dateKeyInTimeZone(event.offlineCreatedAt, timezone) === todayKey) byId.set(event.eventId, event);
  }
  for (const event of localEvents) {
    if (dateKeyInTimeZone(event.offlineCreatedAt, timezone) === todayKey) byId.set(event.eventId, event);
  }
  if (weekly?.openSession && dateKeyInTimeZone(weekly.openSession.offlineCreatedAt, timezone) === todayKey) {
    byId.set(weekly.openSession.eventId, weekly.openSession);
  }
  return [...byId.values()];
}

function buttonGuidance(writable: boolean, checkedInToday: boolean, checkedOutToday: boolean): string {
  if (!writable) return "Writes are disabled by the current service status.";
  if (!checkedInToday) return "Check In is available for today. Check Out unlocks after today's check-in.";
  if (!checkedOutToday) return "Check In is complete for today. Check Out is available.";
  return "Today's check-in and check-out are complete.";
}

function Row({ left, right }: { left: string; right: string }) {
  return (
    <div className="row">
      <strong>{left}</strong>
      <span>{right}</span>
    </div>
  );
}
