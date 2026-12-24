import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

import { Button } from "../components/ui";
import { fetchCurrentUser } from "../lib/auth";
import { useKeepAwakePreference } from "../lib/preferences";
import { getServerUrl } from "../lib/server";
import { clearSession } from "../lib/session";
import { colors } from "../lib/theme";
import {
  USER_AGENT_SUFFIX,
  isRecordingsPath,
  isSameOrigin,
  openPage,
  originOf,
} from "../lib/webPage";

const KEEP_AWAKE_TAG = "recordings";
const SHARE_MESSAGE = "top-share";
const HEADER_READY_MESSAGE = "top-header-ready";
const CLOSE_MESSAGE = "top-close";
const HEADER_HEIGHT = 48;
/** Older servers never say their header is ready */
const HEADER_WITHIN_MS = 1500;

// Android WebViews have no share sheet of their own
const injected = `
  window.__TOP_NATIVE_APP__ = ${JSON.stringify({
    platform: Platform.OS,
    version: Constants.expoConfig?.version ?? "",
  })};
  if (!navigator.share) {
    navigator.canShare = function (data) { return !!(data && data.url); };
    navigator.share = function (data) {
      window.ReactNativeWebView.postMessage(
        JSON.stringify({ type: "${SHARE_MESSAGE}", url: data.url })
      );
      return Promise.resolve();
    };
  }
  true;
`;

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname.replace(/\/+$/, "");
  } catch {
    return "";
  }
};

const isPlayer = (path: string) => /^\/o\/[^/]+\/recordings\/[^/]+$/.test(path);
const isList = (path: string) => /^\/o\/[^/]+\/recordings$/.test(path);

export default function Recordings() {
  const { url } = useLocalSearchParams<{ url: string }>();
  const insets = useSafeAreaInsets();
  const server = getServerUrl();
  const origin = originOf(url) ?? "";
  const webRef = useRef<WebView>(null);
  const canGoBack = useRef(false);
  const leaving = useRef(false);
  const [path, setPath] = useState(() => pathOf(url));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [keepAwake] = useKeepAwakePreference();
  const inPlayer = isPlayer(path);
  const [webHeader, setWebHeader] = useState(false);
  const showHeader =
    loading || !!error || !(webHeader ? isRecordingsPath(path) : inPlayer);

  const loadTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(loadTimer.current), []);

  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace("/projects");
  }, []);

  const goBack = useCallback(() => {
    // The player's own back link adds to the history, so the list is the end
    if (canGoBack.current && !isList(path)) webRef.current?.goBack();
    else leave();
  }, [path, leave]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      goBack();
      return true;
    });
    return () => sub.remove();
  }, [goBack]);

  useEffect(() => {
    if (!keepAwake || !inPlayer) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [keepAwake, inPlayer]);

  const signedOut = useCallback(async () => {
    if (leaving.current) return;
    leaving.current = true;
    const user = await fetchCurrentUser().catch(() => undefined);
    if (user === null) {
      await clearSession(server);
      if (router.canDismiss()) router.dismissAll();
      router.replace("/login");
    } else if (router.canGoBack()) router.back();
    else router.replace("/projects");
  }, [server]);

  const openNatively = useCallback(
    (target: string) => {
      if (!isSameOrigin(target, origin)) return false;
      const to = pathOf(target);
      if (to === "/login") {
        signedOut();
        return true;
      }
      const project = /^\/app\/([^/]+)\/([^/]+)/.exec(to);
      if (!project && !/^\/o\/[^/]+$/.test(to)) return false;
      // On a Studio, projects have their own slugs. The remote is underneath
      if (origin !== server) {
        leave();
        return true;
      }
      if (leaving.current) return true;
      leaving.current = true;
      if (router.canDismiss()) router.dismissAll();
      if (project)
        router.push({
          pathname: "/remote/[org]/[project]",
          params: {
            org: decodeURIComponent(project[1]),
            project: decodeURIComponent(project[2]),
          },
        });
      else router.replace("/projects");
      return true;
    },
    [origin, server, leave, signedOut],
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.white,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <StatusBar style="dark" />
      <View style={{ flex: 1 }}>
        <WebView
          ref={webRef}
          source={{ uri: url }}
          style={{ flex: 1, backgroundColor: colors.white }}
          // Full size while loading, so the page doesn't move once it shows
          containerStyle={{
            marginTop: showHeader && !loading ? HEADER_HEIGHT : 0,
          }}
          originWhitelist={["*"]}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo
          bounces={false}
          overScrollMode="never"
          setSupportMultipleWindows
          textZoom={100}
          webviewDebuggingEnabled={__DEV__}
          applicationNameForUserAgent={USER_AGENT_SUFFIX}
          injectedJavaScriptBeforeContentLoaded={injected}
          onShouldStartLoadWithRequest={(req) => {
            if (req.isTopFrame === false) return true;
            if (/^(about|blob|data):/.test(req.url)) return true;
            if (openNatively(req.url)) return false;
            if (isSameOrigin(req.url, origin)) return true;
            openPage(req.url, origin);
            return false;
          }}
          onOpenWindow={(e) => {
            const target = e.nativeEvent.targetUrl;
            if (!openNatively(target)) openPage(target, origin);
          }}
          onNavigationStateChange={(nav) => {
            canGoBack.current = nav.canGoBack;
            // In-page navigation doesn't pass through onShouldStartLoadWithRequest
            if (!openNatively(nav.url)) setPath(pathOf(nav.url));
          }}
          onMessage={(e) => {
            try {
              const msg = JSON.parse(e.nativeEvent.data);
              if (msg?.type === SHARE_MESSAGE && typeof msg.url === "string")
                Share.share({ message: msg.url }).catch(() => {});
              else if (msg?.type === HEADER_READY_MESSAGE) {
                setWebHeader(true);
                setLoading(false);
              } else if (msg?.type === CLOSE_MESSAGE) leave();
            } catch {}
          }}
          onLoadEnd={() => {
            clearTimeout(loadTimer.current);
            loadTimer.current = setTimeout(
              () => setLoading(false),
              HEADER_WITHIN_MS,
            );
          }}
          onError={(e) =>
            setError(
              e.nativeEvent.description || "Couldn't load the recordings.",
            )
          }
          onContentProcessDidTerminate={() => webRef.current?.reload()}
          onRenderProcessGone={() => webRef.current?.reload()}
        />
        {error ? (
          <View style={[styles.overlay, { padding: 32, gap: 16 }]}>
            <Text style={styles.error}>{error}</Text>
            <Button
              title="Try again"
              variant="dark"
              onPress={() => {
                clearTimeout(loadTimer.current);
                setError(null);
                setLoading(true);
                webRef.current?.reload();
              }}
              style={{ alignSelf: "stretch" }}
            />
          </View>
        ) : loading ? (
          <View style={styles.overlay} pointerEvents="none">
            <ActivityIndicator size="large" color={colors.text} />
          </View>
        ) : null}
        {showHeader ? (
          <View style={styles.header}>
            <Pressable onPress={goBack} hitSlop={12} accessibilityLabel="Back">
              <Ionicons name="arrow-back" size={20} color={colors.textMuted} />
            </Pressable>
            <Text style={styles.title}>Recordings</Text>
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
    gap: 12,
    paddingHorizontal: 12,
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: HEADER_HEIGHT,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stroke,
  },
  title: { flex: 1, fontSize: 16, fontWeight: "500", color: colors.text },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
  },
  error: { fontSize: 15, color: colors.textMuted, textAlign: "center" },
});
