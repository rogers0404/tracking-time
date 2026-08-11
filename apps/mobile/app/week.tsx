import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { WeeklyTimesheetResponse } from "@tracking/contracts";
import { api } from "../src/api";
import { styles } from "../src/styles";

export default function WeekScreen() {
  const [offset, setOffset] = useState(0);
  const [week, setWeek] = useState<WeeklyTimesheetResponse | null>(null);
  const [message, setMessage] = useState("");

  useFocusEffect(useCallback(() => {
    void load();
  }, [offset]));

  async function load() {
    try {
      const weekStart = monday(offset);
      setWeek(await api.week(weekStart, Intl.DateTimeFormat().resolvedOptions().timeZone));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Weekly totals are unavailable offline until synchronized.");
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title}>My Week</Text>
      <View style={styles.row}>
        <Pressable style={styles.secondaryButton} onPress={() => setOffset(offset - 1)}><Text>Previous</Text></Pressable>
        <Pressable style={styles.secondaryButton} onPress={() => setOffset(offset + 1)}><Text>Next</Text></Pressable>
      </View>
      {message ? <Text style={styles.warning}>{message}</Text> : null}
      {week ? (
        <>
          <Text style={styles.hero}>{week.totalHours.toFixed(2)}h</Text>
          <Text style={styles.body}>{week.weekStart} to {week.weekEnd}</Text>
          <Text style={styles.kicker}>By Day</Text>
          {week.days.map((day) => <Text key={day.date} style={styles.listItem}>{day.date}: {day.hours.toFixed(2)}h</Text>)}
          <Text style={styles.kicker}>By Project</Text>
          {week.projects.map((project) => <Text key={project.projectId} style={styles.listItem}>{project.projectName}: {project.hours.toFixed(2)}h</Text>)}
          {week.openSession ? <Text style={styles.warning}>Open session since {new Date(week.openSession.offlineCreatedAt).toLocaleString()}</Text> : null}
        </>
      ) : null}
    </ScrollView>
  );
}

function monday(offsetWeeks: number): string {
  const start = new Date();
  const day = start.getDay();
  start.setDate(start.getDate() + (day === 0 ? -6 : 1 - day) + offsetWeeks * 7);
  return start.toISOString().slice(0, 10);
}
