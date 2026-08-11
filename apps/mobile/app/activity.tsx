import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text } from "react-native";
import { listRecentEvents, type LocalEvent } from "../src/db";
import { styles } from "../src/styles";

export default function ActivityScreen() {
  const [events, setEvents] = useState<LocalEvent[]>([]);
  useFocusEffect(useCallback(() => {
    void listRecentEvents().then(setEvents);
  }, []));

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title}>Recent Activity</Text>
      {events.map((event) => (
        <Text key={event.eventId} style={styles.listItem}>
          {event.eventType.replace("_", " ")} · {new Date(event.offlineCreatedAt).toLocaleString()} · {event.syncStatus}
        </Text>
      ))}
    </ScrollView>
  );
}
