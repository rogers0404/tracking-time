import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import type { WeeklyTimesheetResponse } from "@tracking/contracts";
import { api } from "../src/api";
import { styles } from "../src/styles";
import { AppButton, Card, Loading, Notice, Screen, SectionTitle } from "../src/components/ui";

export default function WeekScreen() {
  const [offset, setOffset] = useState(0);
  const [week, setWeek] = useState<WeeklyTimesheetResponse | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    void load();
  }, [offset]));

  async function load() {
    setLoading(true);
    setMessage("");
    try {
      const weekStart = monday(offset);
      setWeek(await api.week(weekStart, Intl.DateTimeFormat().resolvedOptions().timeZone));
    } catch (error) {
      setWeek(null);
      setMessage(error instanceof Error ? error.message : "Weekly totals are unavailable offline until synchronized.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen scroll>
      <Text style={styles.title}>My Week</Text>
      <View style={styles.row}>
        <AppButton label="Previous" variant="secondary" onPress={() => setOffset(offset - 1)} />
        <AppButton label="Next" variant="secondary" onPress={() => setOffset(offset + 1)} />
      </View>
      {message ? <Notice>{message}</Notice> : null}
      {loading ? <Loading label="Loading weekly totals…" /> : null}
      {week ? (
        <>
          <Card><Text style={styles.hero}>{week.totalHours.toFixed(2)}h</Text><Text style={styles.muted}>{week.weekStart} to {week.weekEnd}</Text></Card>
          <SectionTitle>By day</SectionTitle>
          {week.days.map((day) => <Card key={day.date}><Text style={styles.body}>{day.date}</Text><Text style={styles.muted}>{day.hours.toFixed(2)} hours</Text></Card>)}
          <SectionTitle>By project</SectionTitle>
          {week.projects.length === 0 ? <Card><Text style={styles.muted}>No completed work sessions in this week.</Text></Card> : week.projects.map((project) => <Card key={project.projectId}><Text style={styles.body}>{project.projectName}</Text><Text style={styles.muted}>{project.hours.toFixed(2)} hours</Text></Card>)}
          {week.openSession ? <Notice>Open session since {new Date(week.openSession.offlineCreatedAt).toLocaleString()}</Notice> : null}
        </>
      ) : null}
    </Screen>
  );
}

function monday(offsetWeeks: number): string {
  const start = new Date();
  const day = start.getDay();
  start.setDate(start.getDate() + (day === 0 ? -6 : 1 - day) + offsetWeeks * 7);
  return start.toISOString().slice(0, 10);
}
