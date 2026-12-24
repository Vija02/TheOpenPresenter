import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import Constants from "expo-constants";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fetchCurrentUser, logout } from "../lib/auth";
import { useKeepAwakePreference } from "../lib/preferences";
import { fetchRecordingsEnabled, findCurrentOrg } from "../lib/projects";
import { queryClient } from "../lib/queryClient";
import { getServerUrl, serverLabel } from "../lib/server";
import { colors, radius } from "../lib/theme";

export default function Settings() {
  const insets = useSafeAreaInsets();
  const server = getServerUrl();
  const { data: user } = useQuery({
    queryKey: ["currentUser", server],
    queryFn: fetchCurrentUser,
  });
  const { data: recordingsOrg } = useQuery({
    queryKey: ["recordingsOrg", server, user?.id],
    queryFn: async () => {
      const org = await findCurrentOrg(
        user!.organizationMemberships.nodes.flatMap((m) =>
          m.organization ? [m.organization] : [],
        ),
      );
      return org && (await fetchRecordingsEnabled(org.slug)) ? org : null;
    },
    enabled: !!user,
    // The org can be switched between visits
    gcTime: 0,
  });
  const [keepAwake, setKeepAwake] = useKeepAwakePreference();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = () => {
    Alert.alert(
      "Sign out?",
      "You'll need to sign in again to use the remote.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign out",
          style: "destructive",
          onPress: async () => {
            setSigningOut(true);
            await logout();
            queryClient.clear();
            router.dismissAll();
            router.replace("/login");
          },
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surfaceAlt }}>
      <StatusBar style="dark" />
      <View
        style={[
          styles.header,
          { paddingTop: Platform.OS === "android" ? insets.top + 8 : 16 },
        ]}
      >
        <Text style={styles.title}>Settings</Text>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: 16,
          gap: 24,
          paddingBottom: insets.bottom + 24,
        }}
      >
        <Group title="Account">
          <Row
            label={user?.name || user?.username || "Signed in"}
            detail={
              user?.username && user?.name ? `@${user.username}` : undefined
            }
          />
          <Row
            label="Manage account"
            onPress={() =>
              WebBrowser.openBrowserAsync(`${server}/settings`).catch(() => {})
            }
            icon="open-outline"
          />
        </Group>

        {recordingsOrg ? (
          <Group title={recordingsOrg.name}>
            <Row
              label="Recordings"
              detail="Watch your services back."
              onPress={() =>
                router.push({
                  pathname: "/recordings",
                  params: {
                    url: `${server}/o/${encodeURIComponent(recordingsOrg.slug)}/recordings`,
                  },
                })
              }
              icon="chevron-forward"
            />
          </Group>
        ) : null}

        <Group title="Remote">
          <Row
            label="Keep screen on"
            detail="Your phone won't go to sleep while a project or recording is open."
            right={
              <Switch
                value={keepAwake}
                onValueChange={setKeepAwake}
                trackColor={{ true: colors.success, false: undefined }}
              />
            }
          />
        </Group>

        <Group title="Server">
          <Row label={serverLabel(server)} />
        </Group>

        {__DEV__ ? (
          <Group title="Developer">
            <Row
              label="iroh test"
              onPress={() => router.push("/dev-iroh")}
              icon="chevron-forward"
            />
          </Group>
        ) : null}

        <Group>
          <Row
            label={signingOut ? "Signing out…" : "Sign out"}
            destructive
            onPress={signingOut ? undefined : signOut}
          />
        </Group>

        <Text style={styles.version}>
          Version {Constants.expoConfig?.version}
        </Text>
      </ScrollView>
    </View>
  );
}

function Group({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      {title ? <Text style={styles.groupTitle}>{title}</Text> : null}
      <View style={styles.group}>{children}</View>
    </View>
  );
}

function Row({
  label,
  detail,
  onPress,
  right,
  icon,
  destructive,
}: {
  label: string;
  detail?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  icon?: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && onPress && { backgroundColor: colors.surfaceAlt },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={[
            styles.rowLabel,
            destructive && { color: colors.destructive },
          ]}
        >
          {label}
        </Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      {right}
      {icon ? (
        <Ionicons name={icon} size={18} color={colors.textFaint} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 8,
    backgroundColor: colors.surfaceAlt,
  },
  title: { fontSize: 22, fontWeight: "700", color: colors.text },
  groupTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    paddingHorizontal: 4,
  },
  group: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stroke,
  },
  rowLabel: { fontSize: 16, color: colors.text },
  rowDetail: { fontSize: 13, color: colors.textMuted },
  version: { textAlign: "center", color: colors.textFaint, fontSize: 13 },
});
