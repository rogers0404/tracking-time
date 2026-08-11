import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { LocationDto, ProjectDto } from "@tracking/contracts";
import { api } from "../src/api";
import { listRecentEvents } from "../src/db";
import { createPunch } from "../src/events";
import { syncPendingEvents } from "../src/sync";
import { refreshAppStatus } from "../src/status";
import { styles } from "../src/styles";

export default function CheckOutScreen() {
  const [project, setProject] = useState<ProjectDto | null>(null);
  const [location, setLocation] = useState<LocationDto | null>(null);
  const [message, setMessage] = useState("");

  useFocusEffect(useCallback(() => {
    void load();
  }, []));

  async function load() {
    const latest = (await listRecentEvents(1))[0];
    const [projectResponse, locationResponse] = await Promise.all([api.projects(), api.locations()]);
    setProject(projectResponse.projects.find((item) => item.projectId === latest?.projectId) ?? projectResponse.projects[0] ?? null);
    setLocation(locationResponse.locations.find((item) => item.locationId === latest?.locationId) ?? null);
  }

  async function checkOut() {
    const status = await refreshAppStatus();
    if (status.status !== "ACTIVE") {
      setMessage(status.message);
      return;
    }
    if (!project) {
      setMessage("No active project is available.");
      return;
    }
    await createPunch("CHECK_OUT", project, location);
    await syncPendingEvents();
    router.replace("/");
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Check Out</Text>
      <Text style={styles.body}>Location is captured once for this check-out.</Text>
      <Text style={styles.body}>Project: {project?.name ?? "Loading..."}</Text>
      {message ? <Text style={styles.warning}>{message}</Text> : null}
      <Pressable style={styles.primaryButton} onPress={checkOut}><Text style={styles.buttonText}>Confirm Check Out</Text></Pressable>
    </View>
  );
}
