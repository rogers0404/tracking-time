import { StyleSheet } from "react-native";

export const styles = StyleSheet.create({
  screen: {
    flexGrow: 1,
    padding: 24,
    gap: 14,
    backgroundColor: "#f7f7f4"
  },
  row: {
    flexDirection: "row",
    gap: 12,
    flexWrap: "wrap"
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: "#1f2933"
  },
  hero: {
    fontSize: 34,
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
  primaryButton: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: "#0b6bcb",
    color: "#ffffff",
    overflow: "hidden"
  },
  secondaryButton: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 8,
    backgroundColor: "#d9e2ec",
    color: "#102a43",
    overflow: "hidden"
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "700"
  },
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
  }
});
