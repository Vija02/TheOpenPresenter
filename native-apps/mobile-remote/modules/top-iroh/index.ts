import {
  EventSubscription,
  requireOptionalNativeModule,
} from "expo-modules-core";

export type IrohHost = { id: string; name: string; port: number | null };

export type IrohClient = {
  peer: string;
  name: string | null;
  localUrl: string;
  connected: boolean;
};

export type IrohEvent =
  | { event: "host_discovered"; host: IrohHost }
  | { event: "host_expired"; id: string }
  | { event: "tunnel_closed"; peer: string };

type NativeModule = {
  isAvailable(): boolean;
  call(request: string): Promise<string>;
  addListener(
    name: "onEvent",
    listener: (e: { json: string }) => void,
  ): EventSubscription;
};

// Missing in builds from before this module, which can still get OTA updates
const native = requireOptionalNativeModule<NativeModule>("TopIroh");

export class IrohError extends Error {}

export function isIrohAvailable() {
  try {
    return !!native?.isAvailable();
  } catch {
    return false;
  }
}

async function call<T>(
  cmd: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (!native || !isIrohAvailable())
    throw new IrohError("Not supported on this phone");
  const reply = JSON.parse(await native.call(JSON.stringify({ cmd, ...args })));
  if (!reply.ok) throw new IrohError(reply.error ?? "Something went wrong");
  return reply.result as T;
}

type RawClient = {
  peer: string;
  name: string | null;
  local_url: string;
  connected: boolean;
};
const toClient = (c: RawClient | null): IrohClient | null =>
  c && {
    peer: c.peer,
    name: c.name,
    localUrl: c.local_url,
    connected: c.connected,
  };

/** `peer` is a ticket or endpoint ID. `port` is preferred if free. */
export async function connect(peer: string, port?: number) {
  return toClient(await call<RawClient>("connect", { peer, port }))!;
}

export async function disconnect() {
  await call("disconnect");
}

export async function status() {
  const s = await call<{ client: RawClient | null; hosts: IrohHost[] }>(
    "status",
  );
  return { client: toClient(s.client), hosts: s.hosts };
}

/** More arrive as `host_discovered` events. */
export async function startDiscovery() {
  return (await call<{ hosts: IrohHost[] }>("discover_start")).hosts;
}

export async function stopDiscovery() {
  await call("discover_stop");
}

export async function nodeId() {
  return (await call<{ nodeId: string }>("node_id")).nodeId;
}

export function addIrohListener(listener: (event: IrohEvent) => void) {
  if (!native) return { remove() {} };
  return native.addListener("onEvent", ({ json }) => {
    try {
      listener(JSON.parse(json));
    } catch {}
  });
}
