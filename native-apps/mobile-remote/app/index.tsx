import { router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { View } from "react-native";

import { ApiError } from "../lib/api";
import { fetchCurrentUser } from "../lib/auth";
import { queryClient } from "../lib/queryClient";
import { getServerUrl } from "../lib/server";
import { readSessionCookie } from "../lib/session";
import { colors } from "../lib/theme";

export default function Index() {
  useEffect(() => {
    (async () => {
      const hasSession = !!(await readSessionCookie(getServerUrl()));
      let destination: "/login" | "/projects" = hasSession
        ? "/projects"
        : "/login";

      if (hasSession) {
        try {
          const user = await fetchCurrentUser();
          if (user)
            queryClient.setQueryData(["currentUser", getServerUrl()], user);
          else destination = "/login";
        } catch (e) {
          // Offline: stay signed in; projects shows a retry
          if (!(e instanceof ApiError && e.isNetwork)) destination = "/login";
        }
      }

      router.replace(destination);
      SplashScreen.hideAsync().catch(() => {});
    })();
  }, []);

  return <View style={{ flex: 1, backgroundColor: colors.black }} />;
}
