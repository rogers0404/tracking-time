import { router } from "expo-router";
import { Text } from "react-native";
import { styles } from "../src/styles";
import { AppButton, Card, Screen } from "../src/components/ui";

export default function LoginScreen() {
  return (
    <Screen>
      <Text style={styles.title}>Tracking Time</Text>
      <Card><Text style={styles.body}>Local MVP signs in as emp-1. Production identity will come from Cognito through the same authenticated-user contract.</Text></Card>
      <AppButton label="Continue" onPress={() => router.replace("/")} />
    </Screen>
  );
}
