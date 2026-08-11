import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Text } from "react-native";
import { listRecentEvents } from "../src/db";
import { syncPendingEvents } from "../src/sync";
import { refreshAppStatus } from "../src/status";
import { styles } from "../src/styles";
import { AppButton, Card, Loading, Screen } from "../src/components/ui";

export default function SettingsScreen() {
  const [summary, setSummary] = useState("Loading...");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useFocusEffect(useCallback(() => {
    void load();
  }, []));

  async function load() {
    setLoading(true);
    try {
      const [status, events] = await Promise.all([refreshAppStatus(), listRecentEvents(100)]);
      const pending = events.filter((event) => event.syncStatus !== "SYNCED").length;
      setSummary(`Service: ${status.status}\n${status.message}\nSync: ${pending === 0 ? "Up to date" : `${pending} pending`}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to load sync status.");
    } finally { setLoading(false); }
  }

  async function syncNow() {
    try {
      await syncPendingEvents();
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to sync now.");
    }
  }

  return (
    <Screen scroll>
      <Text style={styles.title}>Settings / Sync</Text>
      {message ? <Text style={styles.warning}>{message}</Text> : null}
      {loading ? <Loading /> : <Card><Text style={styles.body}>{summary}</Text></Card>}
      <Card><Text style={styles.muted}>Offline service status uses the last known server value for a limited TTL. A cloud kill switch cannot instantly affect a device with no network.</Text></Card>
      <AppButton label="Sync now" onPress={() => void syncNow()} />
    </Screen>
  );
}
