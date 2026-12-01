import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandHeader } from "../components/BrandHeader";
import { Button, Divider, Field, Notice } from "../components/ui";
import { captureEvent } from "../lib/analytics";
import {
  isAppleSignInAvailable,
  loginWithApple,
  loginWithBrowser,
  loginWithPassword,
} from "../lib/auth";
import { queryClient } from "../lib/queryClient";
import { getServerUrl, serverLabel } from "../lib/server";
import { colors, radius } from "../lib/theme";

export default function Login() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"password" | "browser" | "apple" | null>(
    null,
  );
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState(getServerUrl());
  const passwordRef = useRef<TextInput>(null);

  useFocusEffect(useCallback(() => setServer(getServerUrl()), []));
  useEffect(() => {
    isAppleSignInAvailable().then(setAppleAvailable);
  }, []);

  const done = (method: "password" | "browser" | "apple") => {
    captureEvent("user_logged_in", { method });
    queryClient.clear();
    router.replace("/projects");
  };

  const onSubmit = async () => {
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setError(null);
    setBusy("password");
    try {
      await loginWithPassword(email.trim(), password);
      done("password");
    } catch (e: any) {
      setError(e?.message ?? "Sign in failed. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const withBusy =
    (
      kind: "browser" | "apple",
      login: () => Promise<"success" | "cancelled">,
    ) =>
    async () => {
      setError(null);
      setBusy(kind);
      try {
        if ((await login()) === "success") done(kind);
      } catch (e: any) {
        setError(e?.message ?? "Sign in failed. Try again.");
      } finally {
        setBusy(null);
      }
    };
  const onBrowser = withBusy("browser", loginWithBrowser);
  const onApple = withBusy("apple", loginWithApple);

  const AppleButton =
    appleAvailable && Platform.OS === "ios"
      ? (require("expo-apple-authentication") as typeof import("expo-apple-authentication"))
      : null;

  const openWeb = (path: string) =>
    WebBrowser.openBrowserAsync(`${server}${path}`).catch(() => {});

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <StatusBar style="light" />
      <BrandHeader />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.title}>Sign in</Text>
            <Text style={styles.subtitle}>
              Control your presentations from your phone.
            </Text>

            {error ? <Notice>{error}</Notice> : null}

            <Field
              label="E-mail"
              value={email}
              onChangeText={setEmail}
              placeholder="Enter your e-mail"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="email"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              editable={!busy}
            />
            <Field
              ref={passwordRef}
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              secureTextEntry={!showPassword}
              textContentType="password"
              autoComplete="password"
              returnKeyType="go"
              onSubmitEditing={onSubmit}
              editable={!busy}
              right={
                <Pressable
                  onPress={() => setShowPassword((s) => !s)}
                  hitSlop={10}
                  style={{ paddingHorizontal: 14 }}
                  accessibilityLabel={
                    showPassword ? "Hide password" : "Show password"
                  }
                >
                  <Ionicons
                    name={showPassword ? "eye-off-outline" : "eye-outline"}
                    size={20}
                    color={colors.textMuted}
                  />
                </Pressable>
              }
            />

            <Pressable
              onPress={() => openWeb("/forgot")}
              hitSlop={8}
              style={{ alignSelf: "flex-end" }}
            >
              <Text style={styles.link}>Forgot password?</Text>
            </Pressable>

            <Button
              title="Sign in"
              onPress={onSubmit}
              loading={busy === "password"}
              disabled={!!busy}
            />

            <Divider label="or" />

            {AppleButton ? (
              <View
                pointerEvents={busy ? "none" : "auto"}
                style={{ opacity: busy && busy !== "apple" ? 0.5 : 1 }}
              >
                <AppleButton.AppleAuthenticationButton
                  buttonType={AppleButton.AppleAuthenticationButtonType.SIGN_IN}
                  buttonStyle={AppleButton.AppleAuthenticationButtonStyle.BLACK}
                  cornerRadius={radius.md}
                  style={{ height: 48 }}
                  onPress={onApple}
                />
              </View>
            ) : null}

            <Button
              title="Sign in with browser"
              variant="outline"
              onPress={onBrowser}
              loading={busy === "browser"}
              disabled={!!busy}
              icon={
                <Ionicons name="globe-outline" size={18} color={colors.text} />
              }
            />
            <Text style={styles.hint}>
              For Google, GitHub, or if you're already signed in on the website.
            </Text>

            <Pressable
              onPress={() => openWeb("/register")}
              hitSlop={8}
              style={{ alignSelf: "center" }}
            >
              <Text style={styles.link}>Don't have an account? Sign up</Text>
            </Pressable>
          </View>

          <Pressable
            style={styles.serverRow}
            onPress={() => router.push("/server")}
            disabled={!!busy}
            accessibilityRole="button"
          >
            <Ionicons
              name="server-outline"
              size={16}
              color={colors.textMuted}
            />
            <Text style={styles.serverText} numberOfLines={1}>
              {serverLabel(server)}
            </Text>
            <Text style={styles.link}>Change</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 20,
    gap: 20,
    flexGrow: 1,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center",
  },
  card: { gap: 16 },
  title: { fontSize: 26, fontWeight: "700", color: colors.text },
  subtitle: { fontSize: 15, color: colors.textMuted, marginTop: -8 },
  link: { color: colors.success, fontSize: 14, fontWeight: "600" },
  hint: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: -8,
  },
  serverRow: {
    marginTop: "auto",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
  },
  serverText: { color: colors.textMuted, fontSize: 14, flexShrink: 1 },
});
