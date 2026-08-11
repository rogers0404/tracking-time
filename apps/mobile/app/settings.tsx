import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { listRecentEvents } from "../src/db";
import { syncPendingEvents } from "../src/sync";
import { refreshAppStatus } from "../src/status";
import { styles } from "../src/styles";

export default function SettingsScreen() {
  const [summary, setSummary] = useState("Loading...");

  useFocusEffect(useCallback(() => {
    void load();
  }, []));

  async function load() {
    const [status, events] = await Promise.all([refreshAppStatus(), listRecentEvents(100)]);
    const pending = events.filter((event) => event.syncStatus !== "SYNCED").length;
    setSummary(`Service: ${status.status}\n${status.message}\nSync: ${pending === 0 ? "Up to date" : `${pending} pending`}`);
  }

  async function syncNow() {
    await syncPendingEvents();
    await load();
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Settings / Sync</Text>
      <Text style={styles.body}>{summary}</Text>
      <Text style={styles.body}>Offline service status uses the last known server value for a limited TTL. A cloud kill switch cannot instantly affect a device with no network.</Text>
      <Pressable style={styles.primaryButton} onPress={syncNow}><Text style={styles.buttonText}>Sync Now</Text></Pressable>
    </View>
  );
}
