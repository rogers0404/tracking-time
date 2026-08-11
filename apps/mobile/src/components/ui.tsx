import type { PropsWithChildren } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { styles } from "../styles";

export function Screen({ children, scroll = false }: PropsWithChildren<{ scroll?: boolean }>) {
  const content = <View style={styles.screen}>{children}</View>;
  return <SafeAreaView style={styles.safeArea}>{scroll ? <ScrollView contentContainerStyle={styles.scrollContent}>{content}</ScrollView> : content}</SafeAreaView>;
}

export function AppButton({ label, onPress, disabled = false, variant = "primary", accessibilityLabel }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger";
  accessibilityLabel?: string;
}) {
  const variantStyle: Record<typeof variant, StyleProp<ViewStyle>> = {
    primary: styles.primaryButton,
    secondary: styles.secondaryButton,
    danger: styles.dangerButton
  };
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, variantStyle[variant], (pressed || disabled) && styles.buttonMuted]}
    >
      <Text style={variant === "secondary" ? styles.secondaryButtonText : styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Notice({ children, tone = "warning" }: PropsWithChildren<{ tone?: "warning" | "error" | "info" }>) {
  const toneStyle = tone === "error" ? styles.errorNotice : tone === "info" ? styles.infoNotice : styles.warningNotice;
  return <View accessibilityRole="alert" style={[styles.notice, toneStyle]}><Text style={styles.noticeText}>{children}</Text></View>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <View style={styles.loading}><ActivityIndicator color="#0b6bcb" /><Text style={styles.muted}>{label}</Text></View>;
}

export function SectionTitle({ children }: PropsWithChildren) {
  return <Text style={styles.kicker}>{children}</Text>;
}
