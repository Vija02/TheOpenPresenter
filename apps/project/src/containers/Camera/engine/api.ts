import {
  CAPTURE_DEVICE_HEADER,
  CaptureClaimRequest,
  CaptureDeviceState,
  CaptureDeviceUpdate,
  CaptureHeartbeatRequest,
  CaptureHeartbeatResponse,
  CapturePairRequest,
  CapturePairResponse,
  CaptureTimeResponse,
  appData,
  capturePaths,
} from "@repo/lib";

export class CaptureApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const send = async <T>(
  path: string,
  {
    method = "GET",
    credential,
    body,
  }: { method?: string; credential?: string; body?: unknown } = {},
): Promise<T> => {
  const res = await fetch(path, {
    method,
    cache: "no-store",
    headers: {
      ...appData.getProxyConfig().headers,
      ...(credential ? { [CAPTURE_DEVICE_HEADER]: credential } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new CaptureApiError(
      json?.error ?? "Couldn't reach the server",
      res.status,
    );
  }
  return json as T;
};

export const cameraApi = {
  pair: (body: CapturePairRequest) =>
    send<CapturePairResponse>(capturePaths.pair, { method: "POST", body }),
  /** Another webcam of this browser, with the credential of one it has */
  claim: (credential: string, body: CaptureClaimRequest) =>
    send<CapturePairResponse>(capturePaths.claim, {
      method: "POST",
      credential,
      body,
    }),
  state: (credential: string) =>
    send<CaptureDeviceState>(capturePaths.device, { credential }),
  update: (credential: string, body: CaptureDeviceUpdate) =>
    send(capturePaths.device, { method: "POST", credential, body }),
  heartbeat: (
    trackId: string,
    credential: string,
    body: CaptureHeartbeatRequest,
  ) =>
    send<CaptureHeartbeatResponse>(capturePaths.heartbeat(trackId), {
      method: "POST",
      credential,
      body,
    }),

  /** Best effort while the page closes; `keepalive` lets it outlive the page */
  closing: (trackId: string, credential: string) => {
    try {
      void fetch(capturePaths.closing(trackId), {
        method: "POST",
        keepalive: true,
        headers: {
          ...appData.getProxyConfig().headers,
          [CAPTURE_DEVICE_HEADER]: credential,
        },
      }).catch(() => {});
    } catch {
      // Nothing to do while closing
    }
  },
};

/**
 * How far the server's clock is ahead of ours. Takes the quickest of a few
 * round trips, as its midpoint is the most accurate.
 */
export const measureClockOffset = async (): Promise<number> => {
  let best: { rtt: number; offset: number } | null = null;
  for (let i = 0; i < 3; i++) {
    const sent = Date.now();
    let now: number;
    try {
      // Bad Wi-Fi can hang rather than fail; recording mustn't wait on it
      const res = await fetch(capturePaths.time, {
        cache: "no-store",
        headers: appData.getProxyConfig().headers,
        signal: AbortSignal.timeout(2000),
      });
      if (!res.ok) continue;
      ({ now } = (await res.json()) as CaptureTimeResponse);
    } catch {
      // Timed out or offline: the others would too
      break;
    }
    const received = Date.now();
    const rtt = received - sent;
    const offset = Math.round(now - (sent + received) / 2);
    if (!best || rtt < best.rtt) best = { rtt, offset };
  }
  if (!best) throw new Error("Couldn't reach the server");
  return best.offset;
};
