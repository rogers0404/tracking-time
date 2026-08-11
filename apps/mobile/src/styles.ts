import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f4f7fb" },
  scrollContent: { flexGrow: 1 },
  screen: {
    flex: 1,
    padding: 20,
    gap: 16
  },
  row: {
    flexDirection: "row",
    gap: 12,
    flexWrap: "wrap"
  },
  title: {
    fontSize: 30,
    fontWeight: "700",
    color: "#1f2933"
  },
  hero: {
    fontSize: 36,
    fontWeight: "800",
    color: "#183b56"
  },
  kicker: {
    fontSize: 13,
    fontWeight: "700",
    color: "#52606d",
    textTransform: "uppercase"
  },
  body: {
    fontSize: 16,
    lineHeight: 24,
    color: "#334e68"
  },
  warning: {
    padding: 12,
    backgroundColor: "#fff3cd",
    color: "#594214",
    borderRadius: 8
  },
  card: { padding: 16, gap: 8, borderRadius: 14, backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#d9e2ec" },
  notice: { padding: 13, borderRadius: 10 },
  warningNotice: { backgroundColor: "#fff3cd" },
  errorNotice: { backgroundColor: "#ffe3e3" },
  infoNotice: { backgroundColor: "#dbeafe" },
  noticeText: { color: "#243b53", lineHeight: 20 },
  muted: { color: "#627d98", lineHeight: 20 },
  loading: { minHeight: 100, alignItems: "center", justifyContent: "center", gap: 10 },
  button: { minHeight: 50, justifyContent: "center", alignItems: "center", paddingHorizontal: 18, borderRadius: 10 },
  primaryButton: {
    backgroundColor: "#0b6bcb",
  },
  secondaryButton: {
    backgroundColor: "#d9e2ec",
  },
  dangerButton: { backgroundColor: "#b42318" },
  buttonMuted: { opacity: 0.55 },
  buttonText: {
    color: "#ffffff",
    fontWeight: "700"
  },
  secondaryButtonText: { color: "#102a43", fontWeight: "700" },
  link: {
    fontSize: 17,
    color: "#0b6bcb",
    paddingVertical: 6
  },
  listItem: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#d9e2ec",
    color: "#243b53"
  },
  choiceList: { gap: 8 },
  choice: { minHeight: 48, paddingHorizontal: 14, justifyContent: "center", borderWidth: 1, borderColor: "#bcccdc", borderRadius: 10, backgroundColor: "#ffffff" },
  choiceSelected: { borderColor: "#0b6bcb", backgroundColor: "#e6f0ff" },
  choiceText: { color: "#334e68", fontWeight: "600" },
  choiceTextSelected: { color: "#084a91" }
});
