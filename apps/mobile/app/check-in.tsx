import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { LocationDto, ProjectDto } from "@tracking/contracts";
import { api } from "../src/api";
import { createPunch } from "../src/events";
import { syncPendingEvents } from "../src/sync";
import { refreshAppStatus } from "../src/status";
import { styles } from "../src/styles";

export default function CheckInScreen() {
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [locations, setLocations] = useState<LocationDto[]>([]);
  const [message, setMessage] = useState("");

  useFocusEffect(useCallback(() => {
    void Promise.all([api.projects(), api.locations()]).then(([projectResponse, locationResponse]) => {
      setProjects(projectResponse.projects);
      setLocations(locationResponse.locations);
    }).catch(() => setMessage("Using cached local mode; projects require a first online load in this MVP."));
  }, []));

  async function checkIn() {
    const status = await refreshAppStatus();
    if (status.status !== "ACTIVE") {
      setMessage(status.message);
      return;
    }
    const project = projects[0];
    if (!project) {
      setMessage("No active project is available.");
      return;
    }
    await createPunch("CHECK_IN", project, locations.find((location) => location.projectId === project.projectId) ?? null);
    await syncPendingEvents();
    router.replace("/");
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Check In</Text>
      <Text style={styles.body}>Location is captured once for this check-in. The app does not request background location or continuously track you.</Text>
      <Text style={styles.body}>Project: {projects[0]?.name ?? "Loading..."}</Text>
      {message ? <Text style={styles.warning}>{message}</Text> : null}
      <Pressable style={styles.primaryButton} onPress={checkIn}><Text style={styles.buttonText}>Confirm Check In</Text></Pressable>
    </View>
  );
}
