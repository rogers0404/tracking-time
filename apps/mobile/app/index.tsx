import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import type { AppStatusRecord } from "@tracking/contracts";
import { listRecentEvents, type LocalEvent } from "../src/db";
import { installSyncTriggers, syncPendingEvents } from "../src/sync";
import { refreshAppStatus } from "../src/status";
import { styles } from "../src/styles";
import { AppButton, Card, Loading, Notice, Screen, SectionTitle } from "../src/components/ui";

export default function HomeScreen() {
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [status, setStatus] = useState<AppStatusRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const latest = events[0];
  const checkedIn = latest?.eventType === "CHECK_IN";
  const pending = events.filter((event) => event.syncStatus !== "SYNCED").length;
  const syncLabel = pending === 0 ? "Up to date" : `${pending} pending`;

  useFocusEffect(useCallback(() => {
    const cleanup = installSyncTriggers();
    void refresh();
    return cleanup;
  }, []));

  const elapsed = useMemo(() => {
    if (!checkedIn) return "";
    const hours = (Date.now() - Date.parse(latest.offlineCreatedAt)) / 36e5;
    return `${Math.max(0, hours).toFixed(1)}h elapsed`;
  }, [checkedIn, latest]);

  async function refresh() {
    setLoading(true);
    try {
      setEvents(await listRecentEvents());
      setStatus(await refreshAppStatus());
      await syncPendingEvents();
      setEvents(await listRecentEvents());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to refresh the dashboard.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen scroll>
      <Text style={styles.kicker}>Today</Text>
      <Text style={styles.hero}>{checkedIn ? "Checked in" : "Ready to work"}</Text>
      {message ? <Notice tone="error">{message}</Notice> : null}
      {loading ? <Loading label="Refreshing your time status…" /> : <>
        <Card>
          <SectionTitle>Current session</SectionTitle>
          {checkedIn ? <Text style={styles.body}>Project: {latest.projectId}{"\n"}Started: {new Date(latest.offlineCreatedAt).toLocaleString()}{"\n"}{elapsed}</Text> : <Text style={styles.muted}>No open session. Check in when you begin work.</Text>}
          <Text style={styles.muted}>Sync: {syncLabel}</Text>
        </Card>
        {status && status.status !== "ACTIVE" ? <Notice>{status.status}: {status.message}</Notice> : null}
        <AppButton label="Check in" disabled={checkedIn} onPress={() => router.push("/check-in")} />
        <AppButton label="Check out" disabled={!checkedIn} variant="secondary" onPress={() => router.push("/check-out")} />
        <View style={styles.row}>
          <Link href="/week" style={styles.link}>My week</Link>
          <Link href="/activity" style={styles.link}>Activity</Link>
          <Link href="/settings" style={styles.link}>Sync settings</Link>
        </View>
      </>}
    </Screen>
  );
}
