import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/main/settings/store", () => ({
  store: { get: () => null, set: () => {} },
}));

const { AutoRecorder, channelSpec } = await import(
  "../src/main/autoRecord/engine"
);
type Deps = ConstructorParameters<typeof AutoRecorder>[0];
type RunningTake = Awaited<ReturnType<Deps["runningTakes"]>>[number];
type Rule = ReturnType<Deps["rules"]>[number];

const LOCAL = { kind: "local" } as const;
const CLOUD = { kind: "remote", host: "https://cloud" } as const;

const take = (id: string, patch: Partial<RunningTake["project"]> = {}) => ({
  id,
  startedAt: `2026-12-18T10:00:0${id.slice(-1)}Z`,
  stopsAt: null as string | null,
  project: {
    id: `project-${id}`,
    name: `Project ${id}`,
    categoryId: null,
    organization: { slug: "church", name: "Church" },
    ...patch,
  },
});

const rule = (scope: Rule["scope"], deviceId = "XR18"): Rule => ({
  id: `rule-${deviceId}-${scope.kind}`,
  what: {
    kind: "audio",
    deviceId,
    deviceName: `${deviceId} name`,
    channels: [
      { channels: [1], label: "Vocals", record: true },
      { channels: [2], label: "", record: false },
      { channels: [17, 18], label: "Main, left", record: true },
    ],
  },
  scope,
});

let dir: string;
let log: string;
let takes: Record<string, RunningTake[] | Error>;
let rules: Rule[];
let events: string[];
let levels: string[];
let recorder: InstanceType<typeof AutoRecorder>;

const lines = () => {
  try {
    return readFileSync(log, "utf8").trim().split("\n").filter(Boolean);
  } catch {
    return [];
  }
};

/** Records into a folder of its own until stdin closes, like the real one */
const helperScript = (startLine = "") => `#!/bin/sh
echo "$* credential=$TOP_CAPTURE_CREDENTIAL" >> "${log}"
if [ "$2" = "upload" ]; then exit 0; fi
${startLine}
out="$8/$$"
mkdir -p "$out" && echo '{}' > "$out/upload.json"
echo "{\\"event\\":\\"started\\",\\"dir\\":\\"$out\\"}"
echo '{"event":"levels","peaks":[0.5,0.25]}'
cat >/dev/null
echo '{"event":"saved"}'
`;

const makeRecorder = (patch: Partial<Deps> = {}) => {
  const helper = join(dir, "helper.sh");
  writeFileSync(helper, helperScript());
  chmodSync(helper, 0o755);
  recorder = new AutoRecorder({
    helperPath: () => helper,
    outDir: () => join(dir, "out"),
    servers: async () => [
      { source: LOCAL, base: "http://local", label: "This computer" },
      { source: CLOUD, base: "https://cloud", label: "Cloud" },
    ],
    runningTakes: async (base) => {
      const found = takes[base] ?? [];
      if (found instanceof Error) throw found;
      return found;
    },
    registerSource: async (base, projectId, deviceKey) =>
      `${base}/${projectId}/${deviceKey}:secret`,
    rules: () => rules,
    deviceKey: (id) => `key-${id}`,
    hold: (id, reason) => events.push(`hold ${id}: ${reason}`),
    release: (id) => events.push(`release ${id}`),
    levels: (id, peaks) => levels.push(`${id} ${peaks.join(",")}`),
    log: () => {},
    onChange: () => {},
    ...patch,
  });
  return recorder;
};

const recording = () => lines().filter((l) => l.startsWith("audio record"));

describe.skipIf(process.platform === "win32")("auto recording", () => {
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "auto-record-"));
    log = join(dir, "log");
    takes = {};
    rules = [];
    events = [];
    levels = [];
  });
  afterEach(async () => {
    await recorder?.close();
  });

  it("records a matching take, stops with it, then sends the rest", async () => {
    rules = [rule({ kind: "all" })];
    makeRecorder();
    takes["http://local"] = [take("t1")];
    await recorder.tick();
    await vi.waitFor(() =>
      expect(recorder.status().devices[0]?.state).toBe("recording"),
    );
    expect(recording()).toEqual([
      `audio record --device XR18 --server http://local --out ${dir}/out --json --channels 1=Vocals,17+18=Main  left credential=http://local/project-t1/key-XR18:secret`,
    ]);
    expect(events).toEqual(["hold XR18: Recording for Project t1"]);
    // For the meters, which can't open the device while it records
    await vi.waitFor(() => expect(levels).toEqual(["XR18 0.5,0.25"]));

    takes["http://local"] = [];
    await recorder.tick();
    await vi.waitFor(() =>
      expect(lines().some((l) => l.startsWith("audio upload"))).toBe(true),
    );
    expect(events).toEqual([
      "hold XR18: Recording for Project t1",
      "release XR18",
    ]);
    expect(recorder.status().devices).toEqual([]);
  });

  it("adds a device before it records, and records with that", async () => {
    let added = 0;
    makeRecorder({
      registerSource: async (base, projectId, deviceKey) => {
        added++;
        return `src-1:${base}/${projectId}/${deviceKey}`;
      },
    });
    expect(recorder.sourceId("http://local", "project-t1", "XR18")).toBe(null);
    expect(
      await recorder.register(
        "http://local",
        "project-t1",
        "XR18",
        "XR18 name",
      ),
    ).toBe("src-1");
    expect(recorder.sourceId("http://local", "project-t1", "XR18")).toBe(
      "src-1",
    );

    rules = [rule({ kind: "all" })];
    takes["http://local"] = [take("t1")];
    await recorder.tick();
    await vi.waitFor(() => expect(recording()).toHaveLength(1));
    expect(added).toBe(1);
  });

  it("follows only what the rule says", async () => {
    makeRecorder();
    takes["http://local"] = [
      take("t1", { organization: { slug: "other", name: "Other" } }),
      take("t2", { categoryId: "sunday" }),
      take("t3"),
    ];
    const org = {
      orgName: "Church",
      places: [{ source: LOCAL, slug: "church" }],
    };
    const cases: [Rule["scope"], string | undefined][] = [
      [{ kind: "organization", ...org }, "project-t2"],
      [
        { kind: "category", ...org, categoryId: "sunday", categoryName: "S" },
        "project-t2",
      ],
      [
        {
          kind: "project",
          source: LOCAL,
          projectId: "project-t3",
          projectName: "P",
        },
        "project-t3",
      ],
      [
        {
          kind: "organization",
          orgName: "Church",
          places: [{ source: CLOUD, slug: "church" }],
        },
        undefined,
      ],
      [{ kind: "all" }, "project-t1"],
    ];
    for (const [scope, project] of cases) {
      rules = [rule(scope)];
      expect((await recorder.wanted()).get("XR18")?.take.project.id).toBe(
        project,
      );
    }
  });

  it("records a take synced to two servers once, from this computer", async () => {
    rules = [rule({ kind: "all" })];
    makeRecorder();
    takes["https://cloud"] = [take("t1")];
    takes["http://local"] = [take("t1")];
    expect((await recorder.wanted()).get("XR18")?.server.base).toBe(
      "http://local",
    );
  });

  it("follows an organization on whichever server it's on", async () => {
    // The local copy of a cloud organization may have another slug
    rules = [
      rule({
        kind: "organization",
        orgName: "Church",
        places: [
          { source: LOCAL, slug: "church-copy" },
          { source: CLOUD, slug: "church" },
        ],
      }),
    ];
    makeRecorder();
    takes["https://cloud"] = [take("t1")];
    expect((await recorder.wanted()).get("XR18")?.server.base).toBe(
      "https://cloud",
    );
    takes["http://local"] = [
      take("t1", { organization: { slug: "church-copy", name: "Church" } }),
    ];
    expect((await recorder.wanted()).get("XR18")?.server.base).toBe(
      "http://local",
    );
  });

  it("follows a project from the server its rule came from", async () => {
    rules = [
      rule({
        kind: "project",
        source: CLOUD,
        projectId: "project-t1",
        projectName: "P",
      }),
    ];
    makeRecorder();
    // The same take, synced: the local project has another id
    takes["http://local"] = [take("t1", { id: "local-project" })];
    takes["https://cloud"] = [take("t1")];
    expect((await recorder.wanted()).get("XR18")?.server.base).toBe(
      "https://cloud",
    );
  });

  it("stops on time though the server can't say so", async () => {
    rules = [rule({ kind: "all" })];
    makeRecorder();
    takes["http://local"] = [
      { ...take("t1"), stopsAt: new Date(Date.now() - 1000).toISOString() },
    ];
    expect((await recorder.wanted()).size).toBe(0);
  });

  it("gives each device the earliest take its rules match", async () => {
    rules = [
      rule({
        kind: "project",
        source: CLOUD,
        projectId: "project-t2",
        projectName: "P",
      }),
      rule({
        kind: "project",
        source: CLOUD,
        projectId: "project-t1",
        projectName: "P",
      }),
      rule({ kind: "all" }, "USB mic"),
    ];
    makeRecorder();
    takes["https://cloud"] = [take("t2"), take("t1")];
    const wanted = await recorder.wanted();
    expect(wanted.get("XR18")?.take.id).toBe("t1");
    expect(wanted.get("USB mic")?.take.id).toBe("t1");
  });

  it("keeps recording when the server can't be reached for a moment", async () => {
    rules = [rule({ kind: "all" })];
    makeRecorder();
    takes["http://local"] = [take("t1")];
    await recorder.tick();
    await vi.waitFor(() => expect(recording()).toHaveLength(1));
    takes["http://local"] = new Error("offline");
    await recorder.tick();
    expect(recorder.status()).toMatchObject({
      devices: [{ deviceId: "XR18" }],
      problems: ["This computer: offline"],
    });
    expect(events).not.toContain("release XR18");
  });

  it("doesn't keep trying a take the device is turned off for", async () => {
    rules = [rule({ kind: "all" })];
    makeRecorder();
    writeFileSync(
      join(dir, "helper.sh"),
      helperScript(
        `echo "Error: The project isn't recording, or this device is turned off there" >&2; exit 1`,
      ),
    );
    takes["http://local"] = [take("t1")];
    await recorder.tick();
    await vi.waitFor(() => expect(recorder.status().devices).toEqual([]));
    await recorder.tick();
    await recorder.tick();
    expect(recording()).toHaveLength(1);
  });

  it("starts the next take only once the last one is saved", async () => {
    rules = [rule({ kind: "all" })];
    makeRecorder();
    // Takes a moment to save, as finishing the files does
    writeFileSync(
      join(dir, "helper.sh"),
      helperScript().replace(`cat >/dev/null\n`, `cat >/dev/null\nsleep 0.5\n`),
    );
    takes["http://local"] = [take("t1")];
    await recorder.tick();
    await vi.waitFor(() => expect(recording()).toHaveLength(1));
    takes["http://local"] = [take("t2")];
    await recorder.tick();
    expect(recording()).toHaveLength(1);
    await vi.waitFor(async () => {
      await recorder.tick();
      expect(recording()).toHaveLength(2);
    });
    expect(recording()[1]).toContain("project-t2");
  });

  it("sends recordings an earlier session didn't finish sending", async () => {
    makeRecorder();
    const left = join(dir, "out", "old");
    await import("fs").then((fs) => {
      fs.mkdirSync(left, { recursive: true });
      fs.writeFileSync(join(left, "upload.json"), "{}");
      fs.mkdirSync(join(dir, "out", "sent"));
    });
    recorder.resumeUploads();
    await vi.waitFor(() =>
      expect(lines()).toEqual([`audio upload ${left} --json credential=`]),
    );
  });
});

describe("channelSpec", () => {
  it("lists what's recorded, as the helper reads it", () => {
    expect(
      channelSpec([
        { channels: [1], label: "Kick, in", record: true },
        { channels: [3, 4], label: "", record: true },
        { channels: [5], label: "Off", record: false },
      ]),
    ).toBe("1=Kick  in,3+4");
  });
});
