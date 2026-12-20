import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Linking from "expo-linking";
import { Stack, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import {
  MutableRefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
  View,
  findNodeHandle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScreenCapturePickerView } from "react-native-webrtc";
import { WebView, WebViewNavigation } from "react-native-webview";
import type { ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";

import { fetchCurrentUser } from "../lib/auth";
import { castSupported, useCast } from "../lib/cast";
import {
  DirectTarget,
  findDirect,
  holdDirect,
  isDirectHealthy,
  releaseDirect,
} from "../lib/direct";
import {
  EXTERNAL_DISPLAY_MESSAGE,
  ExternalDisplayPageState,
  MAIN_OUTPUT_ID,
  externalDisplaySupported,
  pushStateScript,
  renderBaseFor,
  useExternalDisplay,
  withRenderer,
} from "../lib/externalDisplay";
import { useKeepAwakePreference } from "../lib/preferences";
import { setLastOrgSlug, setLastProject } from "../lib/projects";
import {
  SCREEN_SHARE_MESSAGE,
  ScreenShareHost,
  createScreenShareHost,
  screenShareMode,
} from "../lib/screenShare";
import { getServerUrl, isDefaultServer } from "../lib/server";
import { clearSession, restoreSession } from "../lib/session";
import { colors } from "../lib/theme";
import { USER_AGENT_SUFFIX, openPage } from "../lib/webPage";
import {
  hideExternalDisplay,
  showOnExternalDisplay,
} from "../modules/top-external-display";
import * as Iroh from "../modules/top-iroh";
import { evaluateInWebView } from "../modules/top-webview";
import { Button } from "./ui";

const KEEP_AWAKE_TAG = "remote";
const TV_KEEP_AWAKE_TAG = "tv";

const DIRECT_HEAD_START_MS = 1500;
const HEALTH_EVERY_MS = 4000;
const FAILURES_BEFORE_FALLBACK = 2;
const UPGRADE_EVERY_MS = 20_000;
const PENDING_TIMEOUT_MS = 20_000;
const DIRECT_FIRST_LOAD_TIMEOUT_MS = 10_000;
const UPGRADE_COOLDOWN_MS = 30_000;

const stripSlash = (url: string) => url.replace(/\/+$/, "");

// For sign-ins providers won't run in a WebView
const OPEN_BROWSER_MESSAGE = "top-open-browser";
const BROWSER_CLOSED_SCRIPT = `window.dispatchEvent(new Event("top-browser-closed")); true;`;
const BROWSER_RETURN_URL = Linking.createURL("browser-return");

// Posts top-ready once drawn, so a hidden copy can be swapped in without a flash
const injectedFor = (connection: "direct" | "cloud") => `
  window.__TOP_NATIVE_APP__ = ${JSON.stringify({
    platform: Platform.OS,
    version: Constants.expoConfig?.version ?? "",
    connection,
    screenShare: screenShareMode,
    externalDisplay: externalDisplaySupported,
    cast: castSupported,
    browserReturnUrl: BROWSER_RETURN_URL,
  })};
  (function () {
    // Newer Android WebViews also report the system bars, doubling the gap.
    // The remote now drops its padding itself; this stays for older Studios.
    var style = document.createElement("style");
    style.textContent =
      ".rt--app, .rt--mobile-drawer { padding: 0 !important; }";
    document.documentElement.appendChild(style);

    var timer = setInterval(function () {
      if (document.querySelector(".rt--main-body-container, .rt--app")) {
        clearInterval(timer);
        setTimeout(function () {
          window.ReactNativeWebView &&
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: "top-ready" }));
        }, 300);
      }
    }, 50);
  })();
  true;
`;

type Slot = {
  id: number;
  kind: "cloud" | "direct";
  origin: string;
  appPath: string | null;
  url: string;
};

let nextSlotId = 1;

type Props = {
  path: string;
  remember?: { org: string; project: string; title?: string };
  direct?: { org: string; project: string };
};

/**
 * Prefers a Studio running the project (over iroh), falling back to the cloud
 * and back by loading the other copy hidden and swapping once it's drawn.
 */
export default function RemoteView({ path, remember, direct }: Props) {
  const insets = useSafeAreaInsets();
  const server = getServerUrl();

  const leaving = useRef(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [active, setActive] = useState<Slot | null>(null);
  const [pending, setPending] = useState<Slot | null>(null);
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keepAwake] = useKeepAwakePreference();

  const activeRef = useRef<Slot | null>(null);
  const pendingRef = useRef<Slot | null>(null);
  activeRef.current = active;
  pendingRef.current = pending;
  const location = useRef<string | null>(null);
  const lastFallbackAt = useRef(0);
  const backHandlers = useRef(new Map<number, () => boolean>());

  // Opened from a link, the launch screen never got to hide it
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  // Make sure the WebView has the session before the first load
  useEffect(() => {
    restoreSession(server).finally(() => setSessionReady(true));
  }, [server]);

  const { org, project, title } = remember ?? {};
  useEffect(() => {
    if (!org || !project) return;
    setLastOrgSlug(org);
    setLastProject({
      orgSlug: org,
      projectSlug: project,
      title: title ?? project,
      openedAt: Date.now(),
    });
  }, [org, project, title]);

  useEffect(() => {
    if (!keepAwake) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [keepAwake]);

  // A TV on AirPlay (or a cable) shows the main output until told otherwise
  const display = useExternalDisplay();
  const [tvOutput, setTvOutput] = useState<string | null>(MAIN_OUTPUT_ID);
  const [tvBase, setTvBase] = useState<string | null>(null);
  const connected = !!display;

  useEffect(() => {
    if (!connected) setTvOutput(MAIN_OUTPUT_ID);
  }, [connected]);

  // The active copy may have moved between the cloud and a Studio
  useEffect(() => {
    if (active) setTvBase(renderBaseFor(active.url));
  }, [active]);

  const tvUrl =
    display && tvOutput && tvBase
      ? withRenderer(tvBase, tvOutput, display.name)
      : null;
  const tvShowing = !!display?.showing;
  const tvId = display?.id;
  useEffect(() => {
    if (tvUrl && tvId) showOnExternalDisplay(tvId, tvUrl, USER_AGENT_SUFFIX);
    else if (tvShowing) hideExternalDisplay();
  }, [tvUrl, tvId, tvShowing]);

  useEffect(() => () => void hideExternalDisplay(), []);

  // Locking the phone would stop AirPlay
  useEffect(() => {
    if (!tvShowing) return;
    activateKeepAwakeAsync(TV_KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(TV_KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [tvShowing]);

  // The receiver page lives on the default server, so only its projects
  const castBase =
    castSupported && isDefaultServer()
      ? renderBaseFor(`${server}${path}`)
      : null;
  const cast = useCast(castBase);

  const tvState: ExternalDisplayPageState = {
    display: display ? { name: display.name, kind: display.kind } : null,
    outputId: tvShowing ? tvOutput : null,
    cast: castBase ? cast.state : undefined,
  };
  const tvStateScript = pushStateScript(tvState);

  const { start: startCast, stop: stopCast } = cast;
  const onTvMessage = useCallback(
    (msg: { action?: string; outputId?: unknown; deviceId?: unknown }) => {
      if (msg.action === "show" && typeof msg.outputId === "string") {
        setTvOutput(msg.outputId);
      } else if (msg.action === "stop") {
        setTvOutput(null);
      } else if (msg.action === "cast" && typeof msg.outputId === "string") {
        startCast(
          msg.outputId,
          typeof msg.deviceId === "string" ? msg.deviceId : undefined,
        );
      } else if (msg.action === "stopCast") {
        stopCast();
      }
    },
    [startCast, stopCast],
  );

  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace("/projects");
  }, []);

  // A page's own "Sign in" link also lands here, so check before signing out
  const signedOut = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    fetchCurrentUser()
      .then((user) => (user ? "signedIn" : "signedOut"))
      .catch(() => "unknown")
      .then((state) => {
        if (state === "signedOut") {
          clearSession(server).finally(() => router.replace("/login"));
        } else if (router.canGoBack()) {
          router.back();
        } else {
          router.replace("/projects");
        }
      });
  }, [server]);

  const continueAt = useCallback(
    (kind: Slot["kind"], target: { origin: string; appPath: string }): Slot => {
      let rest = "";
      const from = activeRef.current;
      const here = location.current;
      if (from?.appPath && here) {
        try {
          const url = new URL(here);
          if (url.pathname.startsWith(from.appPath))
            rest = url.pathname.slice(from.appPath.length);
          url.searchParams.delete("pOrg");
          url.searchParams.delete("pEndpoint");
          const search = url.searchParams.toString();
          if (search) rest += `?${search}`;
        } catch {}
      }
      return {
        id: nextSlotId++,
        kind,
        ...target,
        url: `${target.origin}${target.appPath}${rest}`,
      };
    },
    [],
  );

  const cloudTarget = direct
    ? {
        origin: server,
        appPath: `/app/${encodeURIComponent(direct.org)}/${encodeURIComponent(direct.project)}`,
      }
    : null;

  const toCloud = useCallback(() => {
    if (!cloudTarget || pendingRef.current?.kind === "cloud") return;
    lastFallbackAt.current = Date.now();
    setPending(continueAt("cloud", cloudTarget));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [continueAt, cloudTarget?.origin, cloudTarget?.appPath]);

  const toDirect = useCallback(
    (target: DirectTarget) => {
      if (
        leaving.current ||
        activeRef.current?.kind !== "cloud" ||
        pendingRef.current
      )
        return;
      setPending(continueAt("direct", target));
    },
    [continueAt],
  );

  useEffect(() => {
    if (!sessionReady) return;
    let cancelled = false;
    if (!direct) {
      setActive({
        id: nextSlotId++,
        kind: "cloud",
        origin: server,
        appPath: null,
        url: `${server}${path}`,
      });
      return;
    }
    holdDirect();
    const search = path.includes("?") ? path.slice(path.indexOf("?")) : "";
    const finding = findDirect(direct.org, direct.project);
    const headStart = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), DIRECT_HEAD_START_MS),
    );
    Promise.race([finding, headStart]).then((found) => {
      if (cancelled) return;
      if (found) {
        setActive({
          id: nextSlotId++,
          kind: "direct",
          ...found,
          url: `${found.origin}${found.appPath}`,
        });
        return;
      }
      setActive({
        id: nextSlotId++,
        kind: "cloud",
        ...cloudTarget!,
        url: `${cloudTarget!.origin}${cloudTarget!.appPath}${search}`,
      });
      finding.then((late) => {
        if (!cancelled && late) toDirect(late);
      });
    });
    return () => {
      cancelled = true;
      releaseDirect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionReady]);

  useEffect(() => {
    if (active?.kind !== "direct") return;
    let failures = 0;
    let checking = false;
    const check = async () => {
      if (checking || pendingRef.current) return;
      checking = true;
      const ok = await isDirectHealthy(active.origin);
      checking = false;
      failures = ok ? 0 : failures + 1;
      if (failures >= FAILURES_BEFORE_FALLBACK) toCloud();
    };
    const timer = setInterval(check, HEALTH_EVERY_MS);
    const sub = Iroh.addIrohListener((e) => {
      if (e.event === "tunnel_closed") check();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [active, toCloud]);

  useEffect(() => {
    if (active?.kind !== "cloud" || !direct) return;
    let looking = false;
    const look = async () => {
      if (
        looking ||
        pendingRef.current ||
        Date.now() - lastFallbackAt.current < UPGRADE_COOLDOWN_MS
      )
        return;
      looking = true;
      const found = await findDirect(direct.org, direct.project);
      looking = false;
      if (found) toDirect(found);
    };
    const timer = setInterval(look, UPGRADE_EVERY_MS);
    const sub = AppState.addEventListener(
      "change",
      (state) => state === "active" && look(),
    );
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [active, direct, toDirect]);

  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      if (pendingRef.current?.id !== pending.id) return;
      if (pending.kind === "direct") lastFallbackAt.current = Date.now();
      setPending(null);
    }, PENDING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [pending]);

  // A tunnel can pass health checks while the page itself never loads
  useEffect(() => {
    if (active?.kind !== "direct" || firstLoadDone || !cloudTarget) return;
    const timer = setTimeout(() => {
      if (activeRef.current?.id !== active.id) return;
      lastFallbackAt.current = Date.now();
      setActive(continueAt("cloud", cloudTarget));
    }, DIRECT_FIRST_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    active,
    firstLoadDone,
    continueAt,
    cloudTarget?.origin,
    cloudTarget?.appPath,
  ]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const handler =
        activeRef.current && backHandlers.current.get(activeRef.current.id);
      if (handler?.()) return true;
      leave();
      return true;
    });
    return () => sub.remove();
  }, [leave]);

  const swapIn = useCallback((slot: Slot) => {
    if (pendingRef.current?.id !== slot.id) return;
    setActive(slot);
    setPending(null);
    // It loaded while hidden, so its own load events were ignored
    setFirstLoadDone(true);
  }, []);

  const onFailed = useCallback(
    (slot: Slot, message: string) => {
      if (pendingRef.current?.id === slot.id) {
        if (slot.kind === "direct") lastFallbackAt.current = Date.now();
        setPending(null);
        return;
      }
      if (activeRef.current?.id !== slot.id) return;
      if (slot.kind === "direct" && cloudTarget) {
        lastFallbackAt.current = Date.now();
        setActive(continueAt("cloud", cloudTarget));
        return;
      }
      setError(message);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [continueAt, cloudTarget?.origin, cloudTarget?.appPath],
  );

  const retry = () => {
    setError(null);
    setFirstLoadDone(false);
    if (active) setActive({ ...active, id: nextSlotId++ });
  };

  const slots = [active, pending].filter((s): s is Slot => !!s);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <StatusBar style="dark" />
      {/* Not padding: the frames fill this absolutely, which ignores it */}
      <View style={{ flex: 1, marginBottom: insets.bottom }}>
        {slots.map((slot) => (
          <RemoteFrame
            key={slot.id}
            slot={slot}
            visible={slot.id === active?.id}
            backHandlers={backHandlers}
            leave={leave}
            signedOut={signedOut}
            onLocation={(url) => {
              if (slot.id !== activeRef.current?.id) return;
              location.current = url;
              const base = renderBaseFor(url);
              if (base) setTvBase(base);
            }}
            tvStateScript={tvStateScript}
            onTvMessage={onTvMessage}
            onLoaded={() => {
              if (slot.id === activeRef.current?.id) setFirstLoadDone(true);
            }}
            onReady={() => swapIn(slot)}
            onFailed={(message) => onFailed(slot, message)}
          />
        ))}
      </View>

      {!firstLoadDone && !error ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator size="large" color={colors.text} />
        </View>
      ) : null}

      {error ? (
        <View style={[styles.overlay, styles.errorBox]}>
          <Ionicons
            name="cloud-offline-outline"
            size={40}
            color={colors.textMuted}
          />
          <Text style={styles.errorTitle}>Can't open this project</Text>
          <Text style={styles.errorText}>{error}</Text>
          <Button
            title="Try again"
            variant="dark"
            onPress={retry}
            style={{ alignSelf: "stretch" }}
          />
          <Button
            title="Back to projects"
            variant="outline"
            onPress={leave}
            style={{ alignSelf: "stretch" }}
          />
        </View>
      ) : null}
    </View>
  );
}

type FrameProps = {
  slot: Slot;
  visible: boolean;
  backHandlers: MutableRefObject<Map<number, () => boolean>>;
  leave: () => void;
  signedOut: () => void;
  onLocation: (url: string) => void;
  onLoaded: () => void;
  onReady: () => void;
  onFailed: (message: string) => void;
  tvStateScript: string;
  onTvMessage: (msg: {
    action?: string;
    outputId?: unknown;
    deviceId?: unknown;
  }) => void;
};

function RemoteFrame({
  slot,
  visible,
  backHandlers,
  leave,
  signedOut,
  onLocation,
  onLoaded,
  onReady,
  onFailed,
  tvStateScript,
  onTvMessage,
}: FrameProps) {
  const webRef = useRef<WebView>(null);
  const history = useRef<string[]>([]);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  const frameRef = useRef<View>(null);
  const pickerRef = useRef(null);
  const screenShare = useRef<ScreenShareHost | null>(null);
  useEffect(() => {
    const host = createScreenShareHost(
      async (msg) => {
        const script = `window.__TOP_SCREEN_SHARE__ && window.__TOP_SCREEN_SHARE__.receive(${JSON.stringify(msg)}); true;`;
        // injectJavaScript waits while the app is in the background
        const tag = frameRef.current && findNodeHandle(frameRef.current);
        if (tag && (await evaluateInWebView(tag, script))) return;
        webRef.current?.injectJavaScript(script);
      },
      getServerUrl(),
      () => {
        const tag = pickerRef.current && findNodeHandle(pickerRef.current);
        if (tag) NativeModules.ScreenCapturePickerViewManager?.show(tag);
      },
    );
    screenShare.current = host;
    return () => host.dispose();
  }, []);

  const tvStateRef = useRef(tvStateScript);
  tvStateRef.current = tvStateScript;
  const pushTvState = useCallback(() => {
    if (externalDisplaySupported || castSupported)
      webRef.current?.injectJavaScript(tvStateRef.current);
  }, []);
  useEffect(pushTvState, [tvStateScript, pushTvState]);

  // The remote redirects from its first URL, so going back there would bounce
  useEffect(() => {
    const handlers = backHandlers.current;
    handlers.set(slot.id, () => {
      const h = history.current;
      if (
        h.length > 2 ||
        (h.length === 2 && stripSlash(h[0]) !== stripSlash(slot.url))
      ) {
        webRef.current?.goBack();
        return true;
      }
      return false;
    });
    return () => {
      handlers.delete(slot.id);
    };
  }, [backHandlers, slot.id, slot.url]);

  const interceptUrl = useCallback(
    (url: string, isTopFrame = true) => {
      if (/^(about|blob|data):/.test(url)) return false;
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return false;
      }
      const act = visibleRef.current;
      if (!/^https?:$/.test(parsed.protocol)) {
        if (act) WebBrowser.openBrowserAsync(url).catch(() => {});
        return true;
      }
      const sameServer = `${parsed.protocol}//${parsed.host}` === slot.origin;
      if (!sameServer) {
        if (!isTopFrame) return false;
        if (act) WebBrowser.openBrowserAsync(url).catch(() => {});
        return true;
      }
      const pathname = parsed.pathname;
      if (pathname === "/login" || pathname.startsWith("/login/")) {
        if (act) signedOut();
        else onFailed("Signed out");
        return true;
      }
      // Screen pages (control, guest sign-in) lead into the remote, so stay
      const isScreenPage = /^\/o\/[^/]+\/screens\//.test(pathname);
      if (
        !isScreenPage &&
        (pathname === "/o" || pathname.startsWith("/o/") || pathname === "/")
      ) {
        if (isTopFrame && act) leave();
        return isTopFrame;
      }
      return false;
    },
    [slot.origin, leave, signedOut, onFailed],
  );

  const onShouldStartLoadWithRequest = useCallback(
    (req: ShouldStartLoadRequest) =>
      !interceptUrl(req.url, req.isTopFrame ?? true),
    [interceptUrl],
  );

  const onNavigationStateChange = useCallback(
    (nav: WebViewNavigation) => {
      const h = history.current;
      if (!nav.canGoBack) history.current = [nav.url];
      else if (h.length > 1 && h[h.length - 2] === nav.url) h.pop();
      else if (h[h.length - 1] !== nav.url) h.push(nav.url);
      onLocation(nav.url);
      // Client-side redirects don't always pass through onShouldStartLoadWithRequest
      if (!nav.loading) interceptUrl(nav.url);
    },
    [interceptUrl, onLocation],
  );

  return (
    <View
      ref={frameRef}
      collapsable={false}
      style={visible ? styles.frame : [styles.frame, styles.hidden]}
      pointerEvents={visible ? "auto" : "none"}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      accessibilityElementsHidden={!visible}
    >
      <WebView
        ref={webRef}
        source={{ uri: slot.url }}
        style={{ flex: 1, backgroundColor: colors.white }}
        originWhitelist={["*"]}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo
        allowsBackForwardNavigationGestures={false}
        pullToRefreshEnabled={false}
        bounces={false}
        overScrollMode="never"
        setSupportMultipleWindows
        textZoom={100}
        webviewDebuggingEnabled={__DEV__}
        applicationNameForUserAgent={USER_AGENT_SUFFIX}
        injectedJavaScriptBeforeContentLoaded={injectedFor(slot.kind)}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        onNavigationStateChange={onNavigationStateChange}
        onOpenWindow={(e) => {
          const url = e.nativeEvent.targetUrl;
          if (!visibleRef.current) return;
          if (/^https?:/i.test(url)) openPage(url, slot.origin);
          else interceptUrl(url);
        }}
        onMessage={(e) => {
          try {
            const msg = JSON.parse(e.nativeEvent.data);
            if (msg?.type === "top-ready") {
              pushTvState();
              onReady();
            } else if (msg?.type === SCREEN_SHARE_MESSAGE)
              screenShare.current?.handle(msg);
            else if (
              msg?.type === OPEN_BROWSER_MESSAGE &&
              visibleRef.current &&
              typeof msg.url === "string" &&
              /^https?:\/\//i.test(msg.url)
            )
              WebBrowser.openAuthSessionAsync(msg.url, BROWSER_RETURN_URL)
                .catch(() => {})
                .finally(() =>
                  webRef.current?.injectJavaScript(BROWSER_CLOSED_SCRIPT),
                );
            else if (
              msg?.type === EXTERNAL_DISPLAY_MESSAGE &&
              visibleRef.current
            )
              onTvMessage(msg);
          } catch {}
        }}
        // A reloaded page can't stop its old share
        onLoadStart={() => screenShare.current?.dispose()}
        onLoadEnd={() => {
          pushTvState();
          onLoaded();
        }}
        onLoadProgress={(e) => e.nativeEvent.progress >= 1 && onLoaded()}
        onError={(e) =>
          onFailed(e.nativeEvent.description || "Couldn't load the remote.")
        }
        onHttpError={(e) => {
          if (
            e.nativeEvent.statusCode >= 500 &&
            e.nativeEvent.url.startsWith(slot.url)
          ) {
            onFailed("The server had a problem loading this project.");
          }
        }}
        onContentProcessDidTerminate={() => webRef.current?.reload()}
        onRenderProcessGone={() => webRef.current?.reload()}
      />
      {Platform.OS === "ios" ? (
        <View style={styles.picker} pointerEvents="none">
          <ScreenCapturePickerView ref={pickerRef} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  frame: { ...StyleSheet.absoluteFillObject },
  // Hidden but still laid out, so it keeps loading
  hidden: { opacity: 0, zIndex: -1 },
  picker: { position: "absolute", width: 1, height: 1, opacity: 0 },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
  },
  errorBox: { padding: 32, gap: 12 },
  errorTitle: { fontSize: 18, fontWeight: "700", color: colors.text },
  errorText: {
    fontSize: 15,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: 8,
  },
});
