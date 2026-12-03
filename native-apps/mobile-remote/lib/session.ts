import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import NitroCookies from "react-native-nitro-cookies";

import { resetAnalytics } from "./analytics";

// The cookie store is shared with the WebView, but the OS or a WebView update
// can wipe it, so we keep a copy in the keychain too

const SESSION_COOKIE = "connect.sid";
// Matches the server's longest session (PERSISTENT_SESSION_MAX_AGE_MS)
const SESSION_DAYS = 400;

const secureKey = (serverUrl: string) =>
  `session.${serverUrl.replace(/[^a-zA-Z0-9]/g, "_")}`;

// iOS would also add its stored cookies, comma-joined with ours, which breaks the session
export const ownCookieCredentials = (
  sid: string | null,
): RequestCredentials | undefined =>
  sid && Platform.OS === "ios" ? "omit" : undefined;

export async function readSessionCookie(serverUrl: string) {
  try {
    const cookies = await NitroCookies.get(serverUrl);
    return cookies?.[SESSION_COOKIE]?.value ?? null;
  } catch {
    return null;
  }
}

export async function saveSession(
  serverUrl: string,
  setCookieHeader?: string | null,
) {
  if (setCookieHeader) {
    await NitroCookies.setFromResponse(serverUrl, setCookieHeader).catch(
      () => {},
    );
  }
  const sid = await readSessionCookie(serverUrl);
  if (!sid) return null;
  await writeCookie(serverUrl, sid);
  await SecureStore.setItemAsync(secureKey(serverUrl), sid);
  return sid;
}

export async function restoreSession(serverUrl: string) {
  const saved = await SecureStore.getItemAsync(secureKey(serverUrl)).catch(
    () => null,
  );
  const current = await readSessionCookie(serverUrl);
  if (current) {
    if (current !== saved) {
      await SecureStore.setItemAsync(secureKey(serverUrl), current).catch(
        () => {},
      );
    }
    if (Platform.OS === "ios") await syncToWebKit(serverUrl, current);
    return current;
  }
  if (!saved) return null;
  await writeCookie(serverUrl, saved);
  return saved;
}

export async function clearSession(serverUrl: string) {
  resetAnalytics();
  await SecureStore.deleteItemAsync(secureKey(serverUrl)).catch(() => {});
  // Not clearAll: keep other sites' cookies (e.g. Google sign-in in the remote)
  await writeCookie(serverUrl, "", new Date(0));
}

async function writeCookie(
  serverUrl: string,
  sid: string,
  expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
) {
  const cookie = {
    name: SESSION_COOKIE,
    value: sid,
    path: "/",
    httpOnly: true,
    secure: serverUrl.startsWith("https://"),
    expires: expires.toISOString(),
  };
  await NitroCookies.set(serverUrl, cookie).catch(() => {});
  if (Platform.OS === "ios")
    await NitroCookies.set(serverUrl, cookie, true).catch(() => {});
  if (Platform.OS === "android") await NitroCookies.flush().catch(() => {});
}

async function syncToWebKit(serverUrl: string, sid: string) {
  const web = await NitroCookies.get(serverUrl, true).catch(() => null);
  if (web?.[SESSION_COOKIE]?.value === sid) return;
  await writeCookie(serverUrl, sid);
}
