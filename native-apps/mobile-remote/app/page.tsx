import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { colors } from "../lib/theme";
import { USER_AGENT_SUFFIX, isSameOrigin, originOf } from "../lib/webPage";

const injected = `
  window.__TOP_NATIVE_APP__ = ${JSON.stringify({
    platform: Platform.OS,
    version: Constants.expoConfig?.version ?? "",
  })};
  true;
`;

/** One of our own pages, opened from the remote. Shares its sign-in. */
export default function Page() {
  const { url } = useLocalSearchParams<{ url: string }>();
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebView>(null);
  const [title, setTitle] = useState("");
  const [current, setCurrent] = useState(url);
  const [loading, setLoading] = useState(true);
  const canGoBack = useRef(false);
  const origin = originOf(url) ?? "";

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack.current) webRef.current?.goBack();
      else router.back();
      return true;
    });
    return () => sub.remove();
  }, []);

  const open = (target: string) => {
    if (isSameOrigin(target, origin)) {
      webRef.current?.injectJavaScript(
        `location.href = ${JSON.stringify(target)}; true;`,
      );
    } else {
      WebBrowser.openBrowserAsync(target).catch(() => {});
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.white }}>
      <StatusBar style="dark" />
      <View
        style={[
          styles.header,
          { paddingTop: Platform.OS === "android" ? insets.top + 8 : 16 },
        ]}
      >
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Pressable
          onPress={() => WebBrowser.openBrowserAsync(current).catch(() => {})}
          hitSlop={12}
          accessibilityLabel="Open in browser"
        >
          <Ionicons name="open-outline" size={22} color={colors.text} />
        </Pressable>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
      </View>
      <View style={{ flex: 1, marginBottom: insets.bottom }}>
        <WebView
          ref={webRef}
          source={{ uri: url }}
          style={{ flex: 1, backgroundColor: colors.white }}
          originWhitelist={["*"]}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          setSupportMultipleWindows
          textZoom={100}
          webviewDebuggingEnabled={__DEV__}
          applicationNameForUserAgent={USER_AGENT_SUFFIX}
          injectedJavaScriptBeforeContentLoaded={injected}
          onShouldStartLoadWithRequest={(req) => {
            if (req.isTopFrame === false) return true;
            if (/^(about|blob|data):/.test(req.url)) return true;
            if (isSameOrigin(req.url, origin)) return true;
            WebBrowser.openBrowserAsync(req.url).catch(() => {});
            return false;
          }}
          onOpenWindow={(e) => open(e.nativeEvent.targetUrl)}
          onNavigationStateChange={(nav) => {
            canGoBack.current = nav.canGoBack;
            setCurrent(nav.url);
            if (nav.title && !/^https?:/.test(nav.title)) setTitle(nav.title);
          }}
          onLoadEnd={() => setLoading(false)}
          onContentProcessDidTerminate={() => webRef.current?.reload()}
          onRenderProcessGone={() => webRef.current?.reload()}
        />
        {loading ? (
          <View style={styles.overlay} pointerEvents="none">
            <ActivityIndicator size="large" color={colors.text} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stroke,
  },
  title: { flex: 1, fontSize: 17, fontWeight: "600", color: colors.text },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
  },
});
