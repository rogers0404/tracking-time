import { useEffect, useMemo, useState } from "react";
import type { AppStatus, AppStatusRecord, EmployeeCreatedResponse, EmployeeDto, EmployeeLoginResponse, EventSubmission, LocationDto, ProjectDto, TrackingEventDto, WeeklyTimesheetResponse } from "@tracking/contracts";
import { api, setApiSessionToken } from "./api";
import { ADMIN_TOKEN, LOCAL_EMPLOYEE_ID } from "./config";
import { currentMonday, dateKeyInTimeZone, formatDateTime, localTimezone } from "./dates";
import { captureLocation } from "./location";
import { clearEmployeeSession, getDeviceId, getEmployeeSession, listLocalEvents, saveEmployeeSession, saveLocalEvent, setLastKnownStatus } from "./storage";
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
  const [authSession, setAuthSession] = useState<EmployeeLoginResponse | null>(null);
  const [loginEmployeeId, setLoginEmployeeId] = useState("");
  const [loginAccessCode, setLoginAccessCode] = useState("");
  const [status, setStatus] = useState<AppStatusRecord>(defaultStatus);
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [locations, setLocations] = useState<LocationDto[]>([]);
  const [employees, setEmployees] = useState<EmployeeDto[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [weekStart, setWeekStart] = useState(currentMonday());
  const [weekly, setWeekly] = useState<WeeklyTimesheetResponse | null>(null);
  const [localEvents, setLocalEvents] = useState<LocalQueuedEvent[]>([]);
  const [adminToken, setAdminToken] = useState(ADMIN_TOKEN);
  const [adminStatus, setAdminStatus] = useState<AppStatus>("ACTIVE");
  const [adminMessage, setAdminMessage] = useState("Service is available.");
  const [lastCreatedEmployee, setLastCreatedEmployee] = useState<EmployeeCreatedResponse | null>(null);
  const [newEmployeeName, setNewEmployeeName] = useState("");
  const [newEmployeeCellphone, setNewEmployeeCellphone] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newLocationName, setNewLocationName] = useState("");
  const [newLocationProjectId, setNewLocationProjectId] = useState("");
  const [newLocationAddress, setNewLocationAddress] = useState("");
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
    const saved = getEmployeeSession();
    if (saved) {
      setAuthSession(saved);
      setEmployeeId(saved.employee.employeeId);
      setApiSessionToken(saved.session.token);
      void boot();
    }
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

  async function refreshEmployees(): Promise<void> {
    try {
      const result = await api.employees(adminToken);
      setEmployees(result.employees);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not load employees.");
    }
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

  async function login(): Promise<void> {
    setBusy(true);
    try {
      const next = await api.login(loginEmployeeId.trim(), loginAccessCode.trim(), getDeviceId());
      saveEmployeeSession(next);
      setApiSessionToken(next.session.token);
      setAuthSession(next);
      setEmployeeId(next.employee.employeeId);
      setLoginEmployeeId("");
      setLoginAccessCode("");
      setNotice(`Signed in as ${next.employee.displayName}.`);
      await boot();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  function logout(): void {
    clearEmployeeSession();
    setApiSessionToken(null);
    setAuthSession(null);
    setWeekly(null);
    setLocalEvents([]);
    setNotice("");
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

  async function saveEmployee(): Promise<void> {
    setBusy(true);
    try {
      const displayName = newEmployeeName.trim();
      const created = await api.createEmployee({ displayName, cellphone: newEmployeeCellphone.trim() || undefined }, adminToken);
      setEmployees((current) => [...current.filter((item) => item.userId !== created.employee.userId), created.employee].sort((a, b) => a.displayName.localeCompare(b.displayName)));
      setNewEmployeeName("");
      setNewEmployeeCellphone("");
      setLastCreatedEmployee(created);
      setNotice(`Added employee ${created.employee.displayName} as ${created.employee.employeeId}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not add employee.");
    } finally {
      setBusy(false);
    }
  }

  async function saveProject(): Promise<void> {
    setBusy(true);
    try {
      const name = newProjectName.trim();
      const created = await api.createProject({ name }, adminToken);
      setProjects((current) => [...current.filter((item) => item.projectId !== created.projectId), created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewProjectName("");
      setNotice(`Added project ${created.name} as ${created.projectId}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not add project.");
    } finally {
      setBusy(false);
    }
  }

  async function saveLocation(): Promise<void> {
    setBusy(true);
    try {
      const name = newLocationName.trim();
      const created = await api.createLocation({
        projectId: newLocationProjectId || null,
        name,
        approximateAddress: newLocationAddress.trim()
      }, adminToken);
      setLocations((current) => [...current.filter((item) => item.locationId !== created.locationId), created].sort((a, b) => a.name.localeCompare(b.name)));
      setNewLocationName("");
      setNewLocationProjectId("");
      setNewLocationAddress("");
      setNotice(`Added location ${created.name} as ${created.locationId}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not add location.");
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

      {!authSession && (
        <section className="panel login-panel">
          <h2>Employee sign in</h2>
          <label>
            Employee ID
            <input value={loginEmployeeId} onChange={(event) => setLoginEmployeeId(event.target.value)} />
          </label>
          <label>
            Access code
            <input inputMode="numeric" value={loginAccessCode} onChange={(event) => setLoginAccessCode(event.target.value)} />
          </label>
          <button disabled={busy} onClick={() => void login()}>Sign In</button>
        </section>
      )}

      {authSession && (
        <>

      <section className="identity-row">
        <div className="signed-in-box">
          <span>Signed in</span>
          <strong>{authSession.employee.displayName}</strong>
          <small>{authSession.employee.employeeId}</small>
        </div>
        <label>
          Week start
          <input type="date" value={weekStart} onChange={(event) => setWeekStart(event.target.value)} />
        </label>
        <button className="secondary" onClick={() => void refreshWeek()}>Refresh Week</button>
        <button className="secondary" onClick={logout}>Sign Out</button>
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
        <section className="panel admin-panel">
          <div className="section-heading">
            <h2>Admin</h2>
            <button className="secondary" disabled={busy} onClick={() => void refreshEmployees()}>Load Employees</button>
          </div>

          <div className="admin-grid">
            <section className="admin-section">
              <h3>Owner status switch</h3>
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

            <section className="admin-section">
              <h3>Add employee</h3>
              <label>
                Display name
                <input value={newEmployeeName} onChange={(event) => setNewEmployeeName(event.target.value)} />
              </label>
              <label>
                Cellphone
                <input inputMode="tel" value={newEmployeeCellphone} onChange={(event) => setNewEmployeeCellphone(event.target.value)} />
              </label>
              <button disabled={busy} onClick={() => void saveEmployee()}>Add Employee</button>
              {lastCreatedEmployee && <AccessCodePanel created={lastCreatedEmployee} />}
            </section>

            <section className="admin-section">
              <h3>Add project</h3>
              <label>
                Project name
                <input value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} />
              </label>
              <button disabled={busy} onClick={() => void saveProject()}>Add Project</button>
            </section>

            <section className="admin-section">
              <h3>Add location</h3>
              <label>
                Location name
                <input value={newLocationName} onChange={(event) => setNewLocationName(event.target.value)} />
              </label>
              <label>
                Project
                <select value={newLocationProjectId} onChange={(event) => setNewLocationProjectId(event.target.value)}>
                  <option value="">Any project</option>
                  {projects.map((project) => <option key={project.projectId} value={project.projectId}>{project.name}</option>)}
                </select>
              </label>
              <label>
                Approximate address
                <input value={newLocationAddress} onChange={(event) => setNewLocationAddress(event.target.value)} />
              </label>
              <button disabled={busy} onClick={() => void saveLocation()}>Add Location</button>
            </section>
          </div>

          <div className="admin-lists">
            <AdminList title="Employees" empty="Load employees to view them." items={employees.map((item) => `${item.displayName} · ${item.employeeId}${item.cellphone ? ` · ${item.cellphone}` : ""}`)} />
            <AdminList title="Projects" empty="No projects." items={projects.map((item) => `${item.name} · ${item.projectId}`)} />
            <AdminList title="Locations" empty="No locations." items={locations.map((item) => `${item.name} · ${item.approximateAddress ?? "No address"}`)} />
          </div>
        </section>
      )}
        </>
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

function AdminList({ title, empty, items }: { title: string; empty: string; items: string[] }) {
  return (
    <section className="admin-list">
      <h3>{title}</h3>
      {items.length === 0 ? <p className="helper-text">{empty}</p> : items.map((item) => <p key={item}>{item}</p>)}
    </section>
  );
}

function AccessCodePanel({ created }: { created: EmployeeCreatedResponse }) {
  const message = `Hello ${created.employee.displayName}, your time tracking login is: Employee ID: ${created.employee.employeeId} Access Code: ${created.accessCode}`;
  const phoneDigits = created.employee.cellphone ? digitsOnly(created.employee.cellphone) : "";
  const whatsappHref = phoneDigits ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}` : "";
  const smsHref = phoneDigits ? `sms:+${phoneDigits}?body=${encodeURIComponent(message)}` : "";
  return (
    <div className="access-code">
      <strong>{created.employee.displayName}: {created.employee.employeeId} / {created.accessCode}</strong>
      {created.employee.cellphone && (
        <div className="send-links">
          <a href={whatsappHref} target="_blank" rel="noreferrer">WhatsApp</a>
          <a href={smsHref}>SMS</a>
        </div>
      )}
    </div>
  );
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}
