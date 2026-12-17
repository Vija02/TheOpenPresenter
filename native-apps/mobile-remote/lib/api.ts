import { getServerUrl } from "./server";
import {
  ownCookieCredentials,
  readSessionCookie,
  saveSession,
} from "./session";
import { USER_AGENT_SUFFIX } from "./webPage";

export class ApiError extends Error {
  constructor(
    message: string,
    public code?: string,
    public isNetwork = false,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 15000;

export async function gql<T>(
  query: string,
  variables?: Record<string, unknown>,
  serverUrl = getServerUrl(),
): Promise<T> {
  // RN doesn't reliably attach platform cookies, so send the session ourselves
  const sid = await readSessionCookie(serverUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${serverUrl}/graphql`, {
      method: "POST",
      signal: controller.signal,
      credentials: ownCookieCredentials(sid),
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        // Server skips CSRF checks for native clients that send this
        "x-top-csrf-protection": "1",
        "persist-session": "1",
        "user-agent": USER_AGENT_SUFFIX,
        ...(sid ? { cookie: `connect.sid=${sid}` } : {}),
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch (e) {
    throw new ApiError(
      "Can't reach the server. Check your connection.",
      undefined,
      true,
    );
  } finally {
    clearTimeout(timer);
  }

  const setCookie = res.headers.get("set-cookie");
  if (setCookie) await saveSession(serverUrl, setCookie);

  let json: any;
  try {
    json = await res.json();
  } catch {
    throw new ApiError(
      res.status === 404
        ? "That doesn't look like a TheOpenPresenter server."
        : `The server had a problem (${res.status}).`,
      undefined,
      true,
    );
  }

  if (json.errors?.length) {
    const err = json.errors[0];
    throw new ApiError(
      err.message,
      err.extensions?.code ?? err.extensions?.exception?.code ?? err.code,
    );
  }
  return json.data as T;
}

export async function pingServer(serverUrl: string) {
  await gql<{ __typename: string }>("{ __typename }", undefined, serverUrl);
}
