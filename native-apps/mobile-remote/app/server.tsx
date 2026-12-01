import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Field, Notice } from "../components/ui";
import { syncAnalyticsToServer } from "../lib/analytics";
import { pingServer } from "../lib/api";
import { clearRemembered } from "../lib/projects";
import { queryClient } from "../lib/queryClient";
import {
  DEFAULT_SERVER_URL,
  displayHost,
  getServerUrl,
  normalizeServerUrl,
  setServerUrl,
} from "../lib/server";
import { colors } from "../lib/theme";

export default function ServerScreen() {
  const insets = useSafeAreaInsets();
  const current = getServerUrl();
  const [value, setValue] = useState(
    current === DEFAULT_SERVER_URL ? "" : displayHost(current),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async (input: string) => {
    setError(null);
    let url: string;
    try {
      url = normalizeServerUrl(input);
    } catch {
      setError("That address doesn't look right.");
      return;
    }
    setBusy(true);
    try {
      await pingServer(url);
    } catch (e: any) {
      // Retry plain http for local servers typed without a scheme
      if (!/^https?:\/\//i.test(input.trim())) {
        const httpUrl = url.replace(/^https:/, "http:");
        try {
          await pingServer(httpUrl);
          url = httpUrl;
        } catch {
          setError(e?.message ?? "Can't reach that server.");
          setBusy(false);
          return;
        }
      } else {
        setError(e?.message ?? "Can't reach that server.");
        setBusy(false);
        return;
      }
    }
    if (url !== current) {
      await setServerUrl(url);
      syncAnalyticsToServer();
      await clearRemembered();
      queryClient.clear();
    }
    setBusy(false);
    router.back();
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.white }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <StatusBar style="dark" />
      <View
        style={[
          styles.header,
          { paddingTop: Platform.OS === "android" ? insets.top + 8 : 16 },
        ]}
      >
        <Text style={styles.title}>Server</Text>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.body}>
        <Text style={styles.text}>
          Most people use TheOpenPresenter.com. If your church runs its own
          server, enter its address.
        </Text>

        {error ? <Notice>{error}</Notice> : null}

        <Field
          label="Server address"
          value={value}
          onChangeText={setValue}
          placeholder="presenter.yourchurch.org"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={() => value.trim() && apply(value)}
          editable={!busy}
        />
        <Button
          title="Connect"
          onPress={() => apply(value)}
          loading={busy}
          disabled={!value.trim()}
        />
        {current !== DEFAULT_SERVER_URL ? (
          <Button
            title="Use TheOpenPresenter.com"
            variant="outline"
            onPress={() => apply(DEFAULT_SERVER_URL)}
            disabled={busy}
          />
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  title: { fontSize: 22, fontWeight: "700", color: colors.text },
  body: {
    padding: 20,
    gap: 16,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center",
  },
  text: { fontSize: 15, color: colors.textMuted, lineHeight: 21 },
});
