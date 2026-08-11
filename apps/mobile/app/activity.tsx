import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Text } from "react-native";
import { listRecentEvents, type LocalEvent } from "../src/db";
import { styles } from "../src/styles";
import { Card, Loading, Screen } from "../src/components/ui";

export default function ActivityScreen() {
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void listRecentEvents()
      .then((next) => { if (active) setEvents(next); })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "Unable to load activity."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []));

  return (
    <Screen scroll>
      <Text style={styles.title}>Recent Activity</Text>
      {message ? <Text style={styles.warning}>{message}</Text> : null}
      {loading ? <Loading /> : null}
      {!loading && events.length === 0 ? <Card><Text style={styles.muted}>No check-ins or check-outs have been saved yet.</Text></Card> : null}
      {events.map((event) => (
        <Card key={event.eventId}><Text style={styles.body}>
          {event.eventType.replace("_", " ")} · {new Date(event.offlineCreatedAt).toLocaleString()} · {event.syncStatus}
        </Text></Card>
      ))}
    </Screen>
  );
}
