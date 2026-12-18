import { beforeEach, describe, expect, it, vi } from "vitest";

const { saved } = vi.hoisted(() => ({ saved: new Map<string, unknown>() }));

vi.mock("../src/main/settings/store", () => ({
  store: {
    get: (key: string) => saved.get(key) ?? null,
    set: (key: string, value: unknown) => saved.set(key, value),
  },
}));

const { getRules, getSessions, knownSetups, saveRule, setSession } =
  await import("../src/main/autoRecord/rules");

const LOCAL = { kind: "local" } as const;
const channels = [
  { channels: [1], label: " Vocals ", record: true },
  { channels: [17, 18], label: "Main", record: false },
];
const what = (patch: object = {}) => ({
  kind: "audio",
  deviceId: "asio:XR18",
  deviceName: "XR18",
  channels,
  ...patch,
});
const church = {
  kind: "organization",
  orgName: "Church",
  places: [{ source: LOCAL, slug: "church" }],
};

describe("saved rules", () => {
  beforeEach(() => saved.clear());

  it("keeps a device, its channels and when", () => {
    const rule = saveRule({ what: what(), scope: church });
    expect(getRules()).toEqual([rule]);
    expect(rule.what.channels[0]!.label).toBe("Vocals");
  });

  it("refuses rules that aren't whole", () => {
    for (const bad of [
      { what: what({ channels: [] }), scope: church },
      {
        what: what({ channels: [{ ...channels[0], record: false }] }),
        scope: church,
      },
      { what: what({ channels: [channels[0], channels[0]] }), scope: church },
      { what: what(), scope: { ...church, places: [] } },
      // One project is the Recording window's, for as long as it runs
      {
        what: what(),
        scope: {
          kind: "project",
          source: LOCAL,
          projectId: "p",
          projectName: "P",
        },
      },
    ]) {
      expect(() => saveRule(bad)).toThrow(/valid/);
    }
    expect(getRules()).toEqual([]);
  });
});

describe("sessions", () => {
  beforeEach(() => {
    saved.clear();
    for (const { scope } of getSessions()) {
      if (scope.kind === "project") {
        setSession(scope.source, { id: scope.projectId, name: "" }, null);
      }
    }
  });

  it("records one device per project until it's stopped, without saving", () => {
    const project = { id: "p1", name: "Sunday" };
    setSession(LOCAL, project, what());
    setSession(LOCAL, project, what({ deviceId: "usb", deviceName: "USB" }));
    expect(getSessions()).toMatchObject([
      {
        what: { deviceId: "usb" },
        scope: { kind: "project", projectId: "p1" },
      },
    ]);
    expect(saved.size).toBe(0);
    setSession(LOCAL, project, null);
    expect(getSessions()).toEqual([]);
  });

  it("needs channels to record", () => {
    expect(() =>
      setSession(LOCAL, { id: "p1", name: "P" }, what({ channels: [] })),
    ).toThrow(/channels/);
  });

  it("starts each device as it was set up last", () => {
    saveRule({ what: what({ channels: [channels[0]] }), scope: church });
    setSession(LOCAL, { id: "p1", name: "P" }, what());
    expect(knownSetups()).toEqual([
      {
        deviceId: "asio:XR18",
        deviceName: "XR18",
        channels: getSessions()[0]!.what.channels,
      },
    ]);
  });
});
