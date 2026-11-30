import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import EventSource from "react-native-sse";

import { ApiError, gql } from "./api";
import { getServerUrl } from "./server";
import { clearSession, readSessionCookie, saveSession } from "./session";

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
  const sid = await saveSession(serverUrl, res.headers.get("set-cookie"));
  if (!sid)
    throw new ApiError("Signed in, but the app couldn't save it. Try again.");
  return "success";
}

export async function logout() {
  const serverUrl = getServerUrl();
  if (await readSessionCookie(serverUrl)) {
    await gql(`mutation MobileLogout { logout { success } }`).catch(() => {});
  }
  await clearSession(serverUrl);
}
