import { Link, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import type { AppStatusRecord } from "@tracking/contracts";
import { listRecentEvents, type LocalEvent } from "../src/db";
import { installSyncTriggers, syncPendingEvents } from "../src/sync";
import { refreshAppStatus } from "../src/status";
import { styles } from "../src/styles";

export default function HomeScreen() {
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [status, setStatus] = useState<AppStatusRecord | null>(null);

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
    setEvents(await listRecentEvents());
    setStatus(await refreshAppStatus());
    await syncPendingEvents();
    setEvents(await listRecentEvents());
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.kicker}>Current Status</Text>
      <Text style={styles.hero}>{checkedIn ? "CHECKED IN" : "NOT CHECKED IN"}</Text>
      {checkedIn ? <Text style={styles.body}>Project: {latest.projectId}{"\n"}Started: {new Date(latest.offlineCreatedAt).toLocaleString()}{"\n"}{elapsed}</Text> : null}
      {status?.status !== "ACTIVE" ? <Text style={styles.warning}>{status?.status}: {status?.message}</Text> : null}
      <Text style={styles.body}>Sync: {syncLabel}</Text>
      <View style={styles.row}>
        <Link href="/check-in" style={styles.primaryButton}>Check In</Link>
        <Link href="/check-out" style={styles.secondaryButton}>Check Out</Link>
      </View>
      <Link href="/week" style={styles.link}>My Week</Link>
      <Link href="/activity" style={styles.link}>Recent Activity</Link>
      <Link href="/settings" style={styles.link}>Settings / Sync</Link>
    </View>
  );
}
