import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import EventSource from "react-native-sse";

import { identifyUser } from "./analytics";
import { ApiError, gql } from "./api";
import { getServerUrl } from "./server";
import {
  clearSession,
  ownCookieCredentials,
  readSessionCookie,
  saveSession,
} from "./session";

export type CurrentUser = {
  id: string;
  name: string | null;
  username: string;
  avatarUrl: string | null;
  organizationMemberships: {
    nodes: {
      id: string;
      organization: { id: string; name: string; slug: string } | null;
    }[];
  };
};

const CURRENT_USER_QUERY = /* GraphQL */ `
  query MobileCurrentUser {
    currentUser {
      id
      name
      username
      avatarUrl
      organizationMemberships(first: 50) {
        nodes {
          id
          organization {
            id
            name
            slug
          }
        }
      }
    }
  }
`;

export async function fetchCurrentUser() {
  const data = await gql<{ currentUser: CurrentUser | null }>(
    CURRENT_USER_QUERY,
  );
  if (data.currentUser) identifyUser(data.currentUser);
  return data.currentUser;
}

const LOGIN_ERRORS: Record<string, string> = {
  CREDS: "That email or password isn't right.",
  LOCKD: "Too many tries. Wait 5 minutes and try again.",
  PWRST: 'You need to reset your password first. Use "Forgot password".',
};

export async function loginWithPassword(username: string, password: string) {
  try {
    await gql(
      `mutation MobileLogin($username: String!, $password: String!) {
        login(input: { username: $username, password: $password }) {
          user { id }
        }
      }`,
      { username, password },
    );
  } catch (e) {
    if (e instanceof ApiError && e.code && LOGIN_ERRORS[e.code]) {
      throw new ApiError(LOGIN_ERRORS[e.code], e.code);
    }
    throw e;
  }
  const sid = await saveSession(getServerUrl());
  if (!sid)
    throw new ApiError("Signed in, but the app couldn't save it. Try again.");
}

type AppleModule = typeof import("expo-apple-authentication");

// iOS only; loaded on use so other platforms never touch it
const appleAuth = (): AppleModule | null =>
  Platform.OS === "ios" ? require("expo-apple-authentication") : null;

export async function isAppleSignInAvailable() {
  return (
    (await appleAuth()
      ?.isAvailableAsync()
      .catch(() => false)) ?? false
  );
}

export async function loginWithApple(): Promise<"success" | "cancelled"> {
  const Apple = appleAuth();
  if (!Apple) return "cancelled";
  let credential;
  try {
    credential = await Apple.signInAsync({
      requestedScopes: [
        Apple.AppleAuthenticationScope.FULL_NAME,
        Apple.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (e: any) {
    if (e?.code === "ERR_REQUEST_CANCELED") return "cancelled";
    throw new ApiError("Couldn't sign in with Apple. Try again.");
  }
  if (!credential.identityToken) {
    throw new ApiError("Couldn't sign in with Apple. Try again.");
  }

  const serverUrl = getServerUrl();
  let res: Response;
  try {
    res = await fetch(`${serverUrl}/auth/apple/native`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-top-csrf-protection": "1",
        "persist-session": "1",
      },
      body: JSON.stringify({
        identityToken: credential.identityToken,
        givenName: credential.fullName?.givenName,
        familyName: credential.fullName?.familyName,
      }),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(
      res.status === 404
        ? "This server doesn't support signing in with Apple. Use email and password."
        : (body?.error ?? "Couldn't sign in with Apple. Try again."),
    );
  }
  const sid = await saveSession(serverUrl, res.headers.get("set-cookie"));
  if (!sid)
    throw new ApiError("Signed in, but the app couldn't save it. Try again.");
  return "success";
}

/**
 * Reuses the "Login with phone" QR flow: the browser approves on /qr-auth/auth
 * and we swap the token for our own session.
 */
export async function loginWithBrowser(): Promise<"success" | "cancelled"> {
  const serverUrl = getServerUrl();
  const returnUrl = Linking.createURL("auth");

  const token = await new Promise<string | null>((resolve, reject) => {
    let settled = false;
    const es = new EventSource(`${serverUrl}/qr-auth/request`, {
      headers: { "x-top-csrf-protection": "1" },
      pollingInterval: 0,
    });
    const finish = (value: string | null, error?: Error) => {
      if (settled) return;
      settled = true;
      es.removeAllEventListeners();
      es.close();
      if (error) reject(error);
      else resolve(value);
    };

    es.addEventListener("message", async (event) => {
      if (!event.data) return;
      let data: any;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }

      if (data.id) {
        const next = `/native-app/return?to=${encodeURIComponent(returnUrl)}`;
        const authUrl = `${serverUrl}/qr-auth/auth?id=${encodeURIComponent(data.id)}&next=${encodeURIComponent(next)}`;
        const result = await WebBrowser.openAuthSessionAsync(
          authUrl,
          returnUrl,
        ).catch(() => null);
        // The token can arrive after the browser closes, or never if the
        // stream dropped while backgrounded
        setTimeout(
          () => finish(null),
          result?.type === "success" ? 10_000 : 1500,
        );
      }
      if (data.done && data.token) {
        finish(data.token);
        // Not on every platform; the return link closes it anyway
        Promise.resolve()
          .then(() => WebBrowser.dismissBrowser())
          .catch(() => {});
      }
    });
    es.addEventListener("error", (event: any) => {
      const status = event?.xhrStatus;
      finish(
        null,
        new ApiError(
          status === 500
            ? "This server doesn't support signing in with the browser. Use email and password."
            : "Can't reach the server. Check your connection.",
        ),
      );
    });
  });

  if (!token) return "cancelled";

  const res = await fetch(
    `${serverUrl}/qr-auth/login?token=${encodeURIComponent(token)}&persist-session=1&next=${encodeURIComponent("/native-app/return")}`,
    { headers: { "x-top-csrf-protection": "1" } },
  );
  if (res.status === 400)
    throw new ApiError("Sign-in didn't go through. Try again.");
  const sid = await saveSession(serverUrl, res.headers.get("set-cookie"));
  if (!sid)
    throw new ApiError("Signed in, but the app couldn't save it. Try again.");
  return "success";
}

/** A one-minute token another device swaps for its own session at /qr-auth/login */
export async function getHandoffToken(): Promise<string | null> {
  const serverUrl = getServerUrl();
  try {
    const sid = await readSessionCookie(serverUrl);
    const res = await fetch(`${serverUrl}/qr-auth/handoff`, {
      method: "POST",
      credentials: ownCookieCredentials(sid),
      headers: {
        "x-top-csrf-protection": "1",
        ...(sid ? { cookie: `connect.sid=${sid}` } : {}),
      },
    });
    const { token } = res.ok ? await res.json() : {};
    return typeof token === "string" ? token : null;
  } catch {
    return null;
  }
}

/** Opens a website page signed in as the app's user; falls back to a plain link. */
export async function openWebsiteSignedIn(path: string) {
  const serverUrl = getServerUrl();
  const token = await getHandoffToken();
  const url = token
    ? `${serverUrl}/qr-auth/login?token=${encodeURIComponent(token)}&persist-session=1&next=${encodeURIComponent(path)}`
    : `${serverUrl}${path}`;
  await WebBrowser.openBrowserAsync(url).catch(() => {});
}

export async function logout() {
  const serverUrl = getServerUrl();
  if (await readSessionCookie(serverUrl)) {
    await gql(`mutation MobileLogout { logout { success } }`).catch(() => {});
  }
  await clearSession(serverUrl);
}
