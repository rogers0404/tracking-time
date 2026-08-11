import * as Location from "expo-location";
import type { EventSubmission, LocationDto, ProjectDto } from "@tracking/contracts";
import { DEFAULT_EMPLOYEE_ID } from "./config";
import { saveLocalEvent } from "./db";

export async function createPunch(eventType: EventSubmission["eventType"], project: ProjectDto, location: LocationDto | null): Promise<EventSubmission> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== "granted") throw new Error("Location permission is required for check-in and check-out.");
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const event: EventSubmission = {
    eventId: randomId(),
    employeeId: DEFAULT_EMPLOYEE_ID,
    eventType,
    projectId: project.projectId,
    locationId: location?.locationId ?? null,
    locationName: location?.name ?? null,
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracyMeters: position.coords.accuracy ?? null,
    deviceId: "expo-device-local",
    offlineCreatedAt: new Date(position.timestamp).toISOString(),
    localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone
  };
  await saveLocalEvent(event);
  return event;
}

function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
