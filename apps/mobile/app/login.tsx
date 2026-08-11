import { Link } from "expo-router";
import { Text, View } from "react-native";
import { styles } from "../src/styles";

export default function LoginScreen() {
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Tracking Time</Text>
      <Text style={styles.body}>Local MVP signs in as emp-1. Production identity will come from Cognito through the same authenticated-user contract.</Text>
      <Link href="/" style={styles.primaryButton}>Continue</Link>
    </View>
  );
}
