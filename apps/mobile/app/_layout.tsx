import { Stack } from "expo-router";

export default function Layout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: "Tracking Time" }} />
      <Stack.Screen name="login" options={{ title: "Login" }} />
      <Stack.Screen name="check-in" options={{ title: "Check In" }} />
      <Stack.Screen name="check-out" options={{ title: "Check Out" }} />
      <Stack.Screen name="week" options={{ title: "My Week" }} />
      <Stack.Screen name="activity" options={{ title: "Recent Activity" }} />
      <Stack.Screen name="settings" options={{ title: "Sync Status" }} />
    </Stack>
  );
}
