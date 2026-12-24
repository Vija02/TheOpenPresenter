import { QueryClientProvider } from "@tanstack/react-query";
import { Stack, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { PostHogProvider } from "posthog-react-native";
import { ReactNode, useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  captureScreen,
  getPosthog,
  syncAnalyticsToServer,
} from "../lib/analytics";
import { queryClient } from "../lib/queryClient";
import { getServerUrl, initServerUrl } from "../lib/server";
import { restoreSession } from "../lib/session";
import { colors } from "../lib/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

// expo-router hides the navigation container, so screens are sent by hand.
// Route patterns, not paths, so ids don't split up the numbers.
function ScreenTracker() {
  const segments = useSegments();
  const route = "/" + segments.join("/");
  useEffect(() => {
    captureScreen(route);
  }, [route]);
  return null;
}

function Analytics({ children }: { children: ReactNode }) {
  const posthog = getPosthog();
  if (!posthog) return <>{children}</>;
  return (
    <PostHogProvider
      client={posthog}
      autocapture={{ captureTouches: true, captureScreens: false }}
    >
      <ScreenTracker />
      {children}
    </PostHogProvider>
  );
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      await initServerUrl();
      syncAnalyticsToServer();
      await restoreSession(getServerUrl()).catch(() => {});
      setReady(true);
    })();
  }, []);

  if (!ready) return null;

  return (
    <Analytics>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.white },
            }}
          >
            <Stack.Screen name="index" options={{ animation: "none" }} />
            <Stack.Screen name="login" options={{ animation: "fade" }} />
            <Stack.Screen name="projects" options={{ animation: "fade" }} />
            <Stack.Screen name="server" options={{ presentation: "modal" }} />
            <Stack.Screen name="settings" options={{ presentation: "modal" }} />
            <Stack.Screen name="page" options={{ presentation: "modal" }} />
            <Stack.Screen
              name="recordings"
              options={{ presentation: "fullScreenModal" }}
            />
            <Stack.Screen name="auth" options={{ animation: "none" }} />
            <Stack.Screen
              name="browser-return"
              options={{ animation: "none" }}
            />
          </Stack>
        </SafeAreaProvider>
      </QueryClientProvider>
    </Analytics>
  );
}
