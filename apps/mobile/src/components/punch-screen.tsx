import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { LocationDto, ProjectDto } from "@tracking/contracts";
import { api } from "../api";
import { listRecentEvents } from "../db";
import { createPunch } from "../events";
import { syncPendingEvents } from "../sync";
import { refreshAppStatus } from "../status";
import { styles } from "../styles";
import { AppButton, Card, Loading, Notice, Screen, SectionTitle } from "./ui";

type PunchType = "CHECK_IN" | "CHECK_OUT";

export function PunchScreen({ type }: { type: PunchType }) {
  const isCheckIn = type === "CHECK_IN";
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [locations, setLocations] = useState<LocationDto[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const selectedProject = useMemo(() => projects.find((project) => project.projectId === selectedProjectId) ?? null, [projects, selectedProjectId]);
  const availableLocations = useMemo(() => locations.filter((location) => location.projectId === null || location.projectId === selectedProjectId), [locations, selectedProjectId]);
  const selectedLocation = useMemo(() => availableLocations.find((location) => location.locationId === selectedLocationId) ?? null, [availableLocations, selectedLocationId]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [type]));

  async function load() {
    setLoading(true);
    setMessage("");
    try {
      const latest = (await listRecentEvents(1))[0];
      if (!isCheckIn && (!latest || latest.eventType !== "CHECK_IN")) {
        setMessage("There is no local open check-in to check out.");
        return;
      }
      const [projectResponse, locationResponse] = await Promise.all([api.projects(), api.locations()]);
      const preferredProjectId = isCheckIn ? projectResponse.projects[0]?.projectId : latest?.projectId;
      const project = projectResponse.projects.find((item) => item.projectId === preferredProjectId) ?? projectResponse.projects[0] ?? null;
      setProjects(projectResponse.projects);
      setLocations(locationResponse.locations);
      setSelectedProjectId(project?.projectId ?? null);
      setSelectedLocationId(!isCheckIn ? latest?.locationId ?? null : null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to load projects and locations.");
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    if (!selectedProject || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const status = await refreshAppStatus();
      if (status.status !== "ACTIVE") throw new Error(status.message);
      const event = await createPunch(type, selectedProject, selectedLocation);
      const syncResponse = await syncPendingEvents();
      const result = syncResponse?.results.find((item) => item.eventId === event.eventId);
      if (result?.status === "REJECTED") {
        throw new Error(`Saved on this device, but the server rejected it: ${result.message ?? "Please review your activity and contact a supervisor if needed."}`);
      }
      router.replace("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `Unable to save ${isCheckIn ? "check-in" : "check-out"}.`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen scroll>
      <Text style={styles.title}>{isCheckIn ? "Check in" : "Check out"}</Text>
      <Text style={styles.body}>Your location is captured once when you confirm. Background location tracking is never requested.</Text>
      {message ? <Notice tone="error">{message}</Notice> : null}
      {loading ? <Loading label="Loading job details…" /> : (
        <>
          <SectionTitle>Project</SectionTitle>
          <View accessibilityRole="radiogroup" accessibilityLabel="Project" style={styles.choiceList}>
            {projects.map((project) => <Choice key={project.projectId} label={project.name} selected={project.projectId === selectedProjectId} onPress={() => { setSelectedProjectId(project.projectId); setSelectedLocationId(null); }} />)}
          </View>
          <SectionTitle>Location</SectionTitle>
          <View accessibilityRole="radiogroup" accessibilityLabel="Location" style={styles.choiceList}>
            <Choice label="No location selected" selected={selectedLocationId === null} onPress={() => setSelectedLocationId(null)} />
            {availableLocations.map((location) => <Choice key={location.locationId} label={location.name} selected={location.locationId === selectedLocationId} onPress={() => setSelectedLocationId(location.locationId)} />)}
          </View>
          <Card><Text style={styles.muted}>The event will be saved on this device first, then synced when the service is available.</Text></Card>
          <AppButton disabled={!selectedProject || saving} label={saving ? "Saving…" : isCheckIn ? "Confirm check in" : "Confirm check out"} onPress={() => void submit()} />
        </>
      )}
    </Screen>
  );
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress} style={[styles.choice, selected && styles.choiceSelected]}><Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text></Pressable>;
}
