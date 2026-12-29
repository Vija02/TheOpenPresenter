import ffmpegPath from "ffmpeg-static";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";

const files = vi.hoisted(() => new Map<string, string>());

vi.mock("@repo/backend-shared", async (importOriginal) => {
  const actual = await importOriginal<any>();
  const { createReadStream } = await import("node:fs");
  class FakeMediaHandler {
    store = {
      getReadable: async (name: string) => createReadStream(files.get(name)!),
    };
  }
  const fake = { mediaHandler: FakeMediaHandler };
  return { ...actual, media: { ...actual.media, file: fake, s3: fake } };
});

// The thread only runs once built
vi.mock("../src/transcription/analyse", async () => {
  const { readTrackAudio } = await import("../src/transcription/trackAudio");
  return { analyseTrack: readTrackAudio };
});

const { default: queueTask } = await import(
  "../src/tasks/capture_tracks__queue_voices"
);
const { default: detectTask } = await import(
  "../src/tasks/capture_tracks__detect_voice"
);
const { default: compareTask } = await import(
  "../src/tasks/capture_tracks__compare_mics"
);
const { default: transcribeTask } = await import(
  "../src/tasks/capture_tracks__transcribe"
);
const { saveSilent } = await import("../src/transcription/levels");

const ORG_PREFIX = "testcapturetranscribe";
const fetchMock = vi.fn();
let pool: Pool;
let dir: string;
let orgId: string;
let projectId: string;
let sourceId: string;
let takeId: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const withPgClient = async (callback: any) => {
  const client = await pool.connect();
  try {
    return await callback(client);
  } finally {
    client.release();
  }
};
const run = (task: any, payload: unknown = {}, attempts = 1) =>
  task(payload, {
    withPgClient,
    logger: { info: () => {} },
    job: { attempts, max_attempts: 8 },
  });
/** Listens to each track, then compares them */
const search = async (groupKey: string, trackIds: string[]) => {
  for (const trackId of trackIds) await run(detectTask, { trackId, groupKey });
  await query(`select graphile_worker.remove_job($1)`, [
    `capture_voices:${groupKey}`,
  ]);
  await run(compareTask, { groupKey });
};

const jobs = (identifier: string) =>
  query(
    `select j.key, j.priority, payload from graphile_worker.jobs j
       join graphile_worker._private_jobs p using (id)
      where task_identifier = $1 and j.key like any($2)`,
    [identifier, ["capture_voices:%", "capture_transcribe:%"]],
  );

const addMedia = async (file: string) => {
  const id = randomUUID();
  files.set(id, path.join(dir, file));
  await query(
    `insert into app_public.medias (id, media_name, file_offset, organization_id, is_complete)
     values ($1::uuid, $1::text, 0, $2, true)`,
    [id, orgId],
  );
  return id;
};

const addTrack = async (
  groupId: string,
  channel: number,
  file: string,
  {
    age = "20 minutes",
    opus = true,
    pieces = 3,
  }: { age?: string; opus?: boolean; pieces?: number } = {},
) => {
  const id = randomUUID();
  await query(
    `insert into app_public.capture_tracks
       (id, organization_id, project_id, take_id, source_id, mime_type, started_at, group_id, channels)
     values ($1, $2, $3, $4, $5, 'audio/flac', now(), $6, array[$7::int])`,
    [id, orgId, projectId, takeId, sourceId, groupId, channel],
  );
  await query(
    `insert into app_private.capture_track_uploads (track_id, last_seen_at)
     values ($1, now() - $2::interval)`,
    [id, age],
  );
  const media = await addMedia(file);
  // The timestamps trigger would set created_at to now
  await withPgClient(async (client: any) => {
    await client.query("begin");
    await client.query("set local session_replication_role = replica");
    await client.query(
      `insert into app_public.capture_track_versions
         (organization_id, project_id, track_id, media_id, opus_media_id, pieces_included, is_complete, created_at)
       values ($1, $2, $3, $4, $5, $6, false, now() - $7::interval)`,
      [orgId, projectId, id, media, opus ? media : null, pieces, age],
    );
    await client.query("commit");
  });
  return id;
};

const lines = (trackId: string) =>
  query(
    `select start_ms, end_ms, text from app_private.capture_transcript_lines
      where track_id = $1 order by start_ms`,
    [trackId],
  );

const usage = () =>
  query(
    `select organization_id, feature, profile, model, status, cost_usd
       from app_private.ai_usage where organization_id = $1`,
    [orgId],
  );

const reply = (...segments: [number, number, string][]) =>
  new Response(
    JSON.stringify({
      text: "",
      usage: { cost: 0.002 },
      segments: segments.map(([start, end, text]) => ({ start, end, text })),
    }),
  );

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "capture-transcribe-"));
  const speech = path.join(__dirname, "fixtures/speech.webm");
  const make = (name: string, filter: string) =>
    execFileSync(ffmpegPath!, [
      ...["-loglevel", "error", "-i", speech, "-ar", "16000"],
      ...["-af", `${filter},apad=whole_dur=60`, path.join(dir, name)],
    ]);
  make("first.wav", "anull");
  make("second.wav", "adelay=30000");
  make("silent.wav", "volume=0");
  fs.writeFileSync(path.join(dir, "broken.wav"), "");
  execFileSync(ffmpegPath!, [
    ...["-loglevel", "error", "-i", path.join(dir, "first.wav")],
    ...["-i", path.join(dir, "second.wav"), "-filter_complex"],
    "amix=inputs=2:normalize=0,volume=-22dB",
    path.join(dir, "room.wav"),
  ]);
});

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

beforeEach(async () => {
  vi.stubEnv("AI_API_KEY", "test-key");
  vi.stubEnv("AI_BASE_URL", "https://example.invalid/v1");
  vi.stubEnv("AI_RECORDINGS_TRANSCRIBE_MODEL", "fake-model");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  [{ id: orgId }] = (await query(
    `insert into app_public.organizations (slug, name) values ($1, 'T') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  )) as any;
  [{ id: projectId }] = (await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'p', 'P') returning id`,
    [orgId],
  )) as any;
  [{ id: sourceId }] = (await query(
    `insert into app_public.capture_sources (organization_id, project_id, device_key, label, kind)
     values ($1, $2, 'device-key-1', 'Desk', 'audio') returning id`,
    [orgId, projectId],
  )) as any;
  [{ id: takeId }] = (await query(
    `insert into app_public.capture_takes (organization_id, project_id)
     values ($1, $2) returning id`,
    [orgId, projectId],
  )) as any;
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await query(`delete from app_private.ai_usage where organization_id = $1`, [
    orgId,
  ]);
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await query(
    `select graphile_worker.remove_job(key) from graphile_worker.jobs
      where key like 'capture_voices:%' or key like 'capture_transcribe:%'`,
  );
});

describe("capture_tracks__queue_voices", () => {
  it("waits until every track of a recording is saved", async () => {
    const ready = randomUUID();
    await addTrack(ready, 1, "first.wav");
    await addTrack(ready, 2, "second.wav");
    const recent = randomUUID();
    await addTrack(recent, 1, "first.wav");
    await addTrack(recent, 2, "second.wav", { age: "1 minute" });
    const noOpus = randomUUID();
    await addTrack(noOpus, 1, "first.wav", { opus: false });
    const oldNoOpus = randomUUID();
    await addTrack(oldNoOpus, 1, "first.wav", { opus: false, age: "3 hours" });
    const old = randomUUID();
    await addTrack(old, 1, "first.wav", { age: "4 days" });
    // Recorded long ago, but only just uploaded
    const late = randomUUID();
    const lateTrack = await addTrack(late, 1, "first.wav");
    await withPgClient(async (client: any) => {
      await client.query("begin");
      await client.query("set local session_replication_role = replica");
      await client.query(
        `update app_public.capture_tracks set created_at = now() - interval '9 days' where id = $1`,
        [lateTrack],
      );
      await client.query("commit");
    });
    const joining = randomUUID();
    const track = await addTrack(joining, 1, "first.wav");
    await query(
      `update app_private.capture_track_uploads set join_status = 'running' where track_id = $1`,
      [track],
    );

    await run(queueTask);
    await run(queueTask);
    const queued = await jobs("capture_tracks__detect_voice");
    // A job per track
    expect(queued.map((j: any) => j.payload.groupKey).sort()).toEqual(
      [ready, ready, oldNoOpus, late].sort(),
    );
  });

  it("leaves deleted projects alone", async () => {
    await addTrack(randomUUID(), 1, "first.wav");
    await query(`delete from app_public.projects where id = $1`, [projectId]);
    // Kept, but hidden
    expect(
      await query(
        `select 1 from app_public.capture_tracks where project_id = $1`,
        [projectId],
      ),
    ).toHaveLength(1);
    await run(queueTask);
    expect(await jobs("capture_tracks__detect_voice")).toEqual([]);
  });

  it("does nothing until a model is chosen", async () => {
    vi.stubEnv("AI_RECORDINGS_TRANSCRIBE_MODEL", "");
    await addTrack(randomUUID(), 1, "first.wav");
    await run(queueTask);
    expect(await jobs("capture_tracks__detect_voice")).toEqual([]);
  });
});

describe("capture_tracks__compare_mics", () => {
  it("finds each person's mic", async () => {
    const group = randomUUID();
    const first = await addTrack(group, 1, "first.wav");
    const second = await addTrack(group, 2, "second.wav");
    const room = await addTrack(group, 3, "room.wav");
    const silent = await addTrack(group, 4, "silent.wav");

    await search(group, [first, second, room, silent]);
    const checks = await query(
      `select track_id, result from app_private.capture_voice_checks
        where track_id = any($1)`,
      [[first, second, room, silent]],
    );
    expect(
      Object.fromEntries(checks.map((c: any) => [c.track_id, c.result])),
    ).toEqual({
      [first]: "voice",
      [second]: "voice",
      [room]: "room_mic",
      [silent]: "silent",
    });
    const parts = await query(
      `select track_id, start_ms from app_private.capture_voice_parts
        where track_id = any($1) order by start_ms`,
      [[first, second, room, silent]],
    );
    expect(new Set(parts.map((p: any) => p.track_id))).toEqual(
      new Set([first, second]),
    );
    // It starts about 30 s in
    const { start_ms } = parts.find((p: any) => p.track_id === second)!;
    expect(start_ms).toBeGreaterThan(29_000);
    expect(start_ms).toBeLessThan(31_000);
  });

  it("compares the mics once the last is done", async () => {
    const group = randomUUID();
    const ids = [
      await addTrack(group, 1, "first.wav"),
      await addTrack(group, 2, "second.wav"),
    ];
    await run(queueTask);
    const queued = await jobs("capture_tracks__detect_voice");
    expect(queued.map((j: any) => j.payload.trackId).sort()).toEqual(
      [...ids].sort(),
    );
    await run(detectTask, queued[0]!.payload);
    expect(await jobs("capture_tracks__compare_mics")).toEqual([]);
    await run(detectTask, queued[1]!.payload);
    expect(await jobs("capture_tracks__compare_mics")).toHaveLength(1);

    await run(compareTask, { groupKey: group });
    expect(
      await query(
        `select 1 from app_private.capture_voice_levels where track_id = any($1)`,
        [ids],
      ),
    ).toEqual([]);
  });

  it("doesn't listen to mics whose waveform is silent", async () => {
    const group = randomUUID();
    const first = await addTrack(group, 1, "first.wav");
    const silent = await addTrack(group, 2, "silent.wav");
    const setPeak = (id: string, db: number) =>
      query(
        `update app_public.capture_track_versions set peak_db = $2 where track_id = $1`,
        [id, db],
      );
    await setPeak(first, -10);
    await setPeak(silent, -60);
    await run(queueTask);
    const queued = await jobs("capture_tracks__detect_voice");
    expect(queued.map((j: any) => j.payload.trackId)).toEqual([first]);

    await run(detectTask, queued[0]!.payload);
    expect(await jobs("capture_tracks__compare_mics")).toHaveLength(1);
    await run(compareTask, { groupKey: group });
    const checks = await query(
      `select track_id, result from app_private.capture_voice_checks
        where track_id = any($1)`,
      [[first, silent]],
    );
    expect(
      Object.fromEntries(checks.map((c: any) => [c.track_id, c.result])),
    ).toEqual({ [first]: "voice", [silent]: "silent" });

    // All of them silent
    const quiet = randomUUID();
    await setPeak(await addTrack(quiet, 1, "silent.wav"), -60);
    await run(queueTask);
    expect(await jobs("capture_tracks__detect_voice")).toHaveLength(1);
    expect(
      (await jobs("capture_tracks__compare_mics")).map(
        (j: any) => j.payload.groupKey,
      ),
    ).toContain(quiet);
    await run(compareTask, { groupKey: quiet });

    // A longer version arrives in between, without a waveform yet
    const longer = await addTrack(randomUUID(), 1, "first.wav");
    await withPgClient((client: any) => saveSilent(client, [longer]));
    expect(
      await query(
        `select 1 from app_private.capture_voice_levels where track_id = $1`,
        [longer],
      ),
    ).toEqual([]);
  });

  it("does only what's left if it was interrupted", async () => {
    const group = randomUUID();
    const first = await addTrack(group, 1, "first.wav");
    const second = await addTrack(group, 2, "second.wav");
    await run(detectTask, { trackId: first, groupKey: group });
    await run(queueTask);
    const queued = await jobs("capture_tracks__detect_voice");
    expect(queued.map((j: any) => j.payload.trackId)).toEqual([second]);

    // The last one it waited for is deleted
    await query(
      `select graphile_worker.remove_job(key) from graphile_worker.jobs
        where key like 'capture_voices:%'`,
    );
    await query(`delete from app_public.capture_tracks where id = $1`, [
      second,
    ]);
    await run(queueTask);
    expect(await jobs("capture_tracks__compare_mics")).toHaveLength(1);
  });

  it("copes with a broken track, unless they all are", async () => {
    const group = randomUUID();
    const broken = await addTrack(group, 1, "broken.wav");
    const listen = { trackId: broken, groupKey: group };
    await expect(run(detectTask, listen)).rejects.toThrow("decode");
    await run(detectTask, listen, 8);
    await expect(run(compareTask, { groupKey: group })).rejects.toThrow(
      "no track can be read",
    );

    const good = await addTrack(group, 2, "first.wav");
    await search(group, [good]);
    const checks = await query(
      `select track_id, result from app_private.capture_voice_checks
        where track_id = any($1)`,
      [[broken, good]],
    );
    expect(
      Object.fromEntries(checks.map((c: any) => [c.track_id, c.result])),
    ).toEqual({ [broken]: "unreadable", [good]: "voice" });
  });

  it("searches again only when more of the recording arrives", async () => {
    const group = randomUUID();
    const track = await addTrack(group, 1, "first.wav");
    await search(group, [track]);
    await run(queueTask);
    expect(await jobs("capture_tracks__detect_voice")).toEqual([]);

    await query(
      `update app_public.capture_track_versions set pieces_included = 9 where track_id = $1`,
      [track],
    );
    await run(queueTask);
    expect(await jobs("capture_tracks__detect_voice")).toHaveLength(1);
  });
});

describe("transcribing a recording", () => {
  it("transcribes each person's mic, and only that", async () => {
    const group = randomUUID();
    const first = await addTrack(group, 1, "first.wav");
    const second = await addTrack(group, 2, "second.wav");
    const room = await addTrack(group, 3, "room.wav");
    const silent = await addTrack(group, 4, "silent.wav");

    await search(group, [first, second, room, silent]);
    const queued = await jobs("capture_tracks__transcribe");
    expect(queued.map((j: any) => j.payload.trackId).sort()).toEqual(
      [first, second].sort(),
    );
    expect(queued.map((j: any) => j.priority)).toEqual([20, 20]);

    fetchMock.mockResolvedValue(reply([1, 3, " And so"], [3, 4, "*laughs*"]));
    await run(transcribeTask, { trackId: second });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://example.invalid/v1/audio/transcriptions");
    expect(init.body.get("model")).toBe("fake-model");
    const [line, ...others] = await lines(second);
    expect(others).toEqual([]);
    expect(line.text).toBe("And so");
    // It starts about 30 s in, and the line 1 s after that
    expect(line.start_ms).toBeGreaterThan(29_500);
    expect(line.start_ms).toBeLessThan(32_000);
    expect(await usage()).toEqual([
      {
        organization_id: orgId,
        feature: "recordings.transcribe",
        profile: "recordings.transcribe",
        model: "fake-model",
        status: "completed",
        cost_usd: "0.002",
      },
    ]);

    fetchMock.mockClear();
    await run(transcribeTask, { trackId: second });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await lines(second)).toHaveLength(1);
  });

  it("carries on past a block that's refused", async () => {
    const track = await addTrack(randomUUID(), 1, "first.wav");
    await query(
      `insert into app_private.capture_voice_checks values ($1, 'voice', 3)`,
      [track],
    );
    await query(
      `insert into app_private.capture_voice_parts (track_id, start_ms, end_ms)
       values ($1, 0, 5000), ($1, 11000, 14000), ($1, 20000, 23000),
              ($1, 29000, 32000), ($1, 38000, 41000)`,
      [track],
    );
    fetchMock.mockImplementation(async (_url, init) =>
      init.body.get("file").size > 150_000
        ? new Response("no", { status: 400 })
        : reply([0, 1, "Hello"]),
    );
    await expect(run(transcribeTask, { trackId: track })).rejects.toThrow(
      "400",
    );
    expect(await lines(track)).toHaveLength(4);
  });

  it("sends nothing once the project is deleted", async () => {
    const group = randomUUID();
    const track = await addTrack(group, 1, "first.wav");
    await search(group, [track]);
    await query(`delete from app_public.projects where id = $1`, [projectId]);
    await run(transcribeTask, { trackId: track });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const addParts = async (track: string, count: number) => {
    await query(
      `insert into app_private.capture_voice_checks values ($1, 'voice', 3)`,
      [track],
    );
    await query(
      `insert into app_private.capture_voice_parts (track_id, start_ms, end_ms)
       select $1, n * 7600, n * 7600 + 2500 from generate_series(0, $2 - 1) n`,
      [track, count],
    );
  };

  it("stops at once when there's no credit, and tries again later", async () => {
    const track = await addTrack(randomUUID(), 1, "first.wav");
    await addParts(track, 8);
    fetchMock.mockImplementation(
      async () => new Response("no credit", { status: 402 }),
    );
    await expect(run(transcribeTask, { trackId: track })).rejects.toThrow(
      "402",
    );
    expect((await usage())[0]).toMatchObject({
      status: "failed",
      cost_usd: null,
    });
    expect(fetchMock.mock.calls.length).toBeLessThan(5);

    const key = `capture_transcribe:${track}`;
    const setJob = (attempts: number, age: string) =>
      query(
        `update graphile_worker._private_jobs
            set attempts = $2, updated_at = now() - $3::interval where key = $1`,
        [key, attempts, age],
      );
    const attempts = async () =>
      (
        await query(
          `select attempts, max_attempts from graphile_worker.jobs where key = $1`,
          [key],
        )
      )[0];
    await run(queueTask);
    expect(await attempts()).toEqual({ attempts: 0, max_attempts: 2 });
    await setJob(2, "1 hour");
    await run(queueTask);
    expect(await attempts()).toMatchObject({ attempts: 2 });
    await setJob(2, "7 hours");
    await run(queueTask);
    expect(await attempts()).toMatchObject({ attempts: 0 });

    fetchMock.mockImplementation(async () => reply([0, 1, "Hello"]));
    await run(transcribeTask, { trackId: track });
    expect(await lines(track)).toHaveLength(8);
    await query(`select graphile_worker.remove_job($1)`, [key]);
    await run(queueTask);
    expect(await attempts()).toBeUndefined();
  });

  it("gets past the first ones being refused", async () => {
    const track = await addTrack(randomUUID(), 1, "first.wav");
    await addParts(track, 7);
    let calls = 0;
    fetchMock.mockImplementation(async () =>
      ++calls <= 4
        ? new Response("no", { status: 400 })
        : reply([0, 1, "Hello"]),
    );
    await expect(run(transcribeTask, { trackId: track })).rejects.toThrow(
      "400",
    );
    expect(await lines(track)).toHaveLength(3);
  });

  it("leaves out only the part that's refused", async () => {
    const track = await addTrack(randomUUID(), 1, "first.wav");
    await query(
      `insert into app_private.capture_voice_checks values ($1, 'voice', 3)`,
      [track],
    );
    // One on its own, then four sent together
    await query(
      `insert into app_private.capture_voice_parts (track_id, start_ms, end_ms)
       values ($1, 0, 2500), ($1, 10000, 12500), ($1, 13000, 15500),
              ($1, 16000, 18500), ($1, 19000, 24000)`,
      [track],
    );
    await query(
      `update app_private.capture_voice_parts set transcribed_at = now()
        where track_id = $1 and start_ms = 0`,
      [track],
    );
    fetchMock.mockImplementation(async (_url, init) =>
      init.body.get("file").size > 150_000 &&
      init.body.get("file").size !== 176_044
        ? new Response("no", { status: 400 })
        : reply([0, 1, "Hello"]),
    );
    await expect(run(transcribeTask, { trackId: track })).rejects.toThrow(
      "400",
    );
    const left = await query(
      `select start_ms from app_private.capture_voice_parts
        where track_id = $1 and transcribed_at is null`,
      [track],
    );
    expect(left).toEqual([{ start_ms: 19_000 }]);
    const before = await lines(track);
    expect(before.map((l: any) => l.start_ms)).toEqual([10_000, 16_000]);
    fetchMock.mockImplementation(async () => reply([0, 1, "Hello"]));
    await run(transcribeTask, { trackId: track });
    expect((await lines(track)).map((l: any) => l.start_ms)).toEqual([
      10_000, 16_000, 19_000,
    ]);
  });

  it("drops its lines if the voices were searched for again meanwhile", async () => {
    const group = randomUUID();
    const track = await addTrack(group, 1, "first.wav");
    await search(group, [track]);
    fetchMock.mockImplementation(async () => {
      await search(group, [track]);
      return reply([0, 1, "Hello"]);
    });
    await run(transcribeTask, { trackId: track });
    expect(await lines(track)).toEqual([]);
    const [{ left }] = (await query(
      `select count(*)::int as left from app_private.capture_voice_parts
        where track_id = $1 and transcribed_at is null`,
      [track],
    )) as any;
    expect(left).toBeGreaterThan(0);
  });

  it("keeps what worked, and does only the rest on a retry", async () => {
    const track = await addTrack(randomUUID(), 1, "first.wav");
    await query(
      `insert into app_private.capture_voice_checks values ($1, 'voice', 3)`,
      [track],
    );
    await query(
      `insert into app_private.capture_voice_parts (track_id, start_ms, end_ms)
       values ($1, 0, 4000), ($1, 20000, 25000), ($1, 40000, 41000)`,
      [track],
    );
    fetchMock.mockImplementation(async (_url, init) =>
      init.body.get("file").size > 150_000
        ? new Response("no", { status: 400 })
        : reply([0, 1, "Hello"]),
    );
    await expect(run(transcribeTask, { trackId: track })).rejects.toThrow(
      "400",
    );
    expect(await lines(track)).toEqual([
      { start_ms: 0, end_ms: 1000, text: "Hello" },
    ]);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(reply([1, 2, "Again"]));
    await run(transcribeTask, { trackId: track });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await lines(track)).map((l: any) => [l.start_ms, l.text])).toEqual([
      [0, "Hello"],
      [21_000, "Again"],
    ]);
  });

  it("starts again when more of the recording arrives", async () => {
    const group = randomUUID();
    const track = await addTrack(group, 1, "first.wav");
    await search(group, [track]);
    fetchMock.mockImplementation(async () => reply([0, 1, "Hello"]));
    await run(transcribeTask, { trackId: track });
    expect(await lines(track)).not.toEqual([]);

    await query(
      `update app_public.capture_track_versions set pieces_included = 9 where track_id = $1`,
      [track],
    );
    await search(group, [track]);
    expect(await lines(track)).toEqual([]);
  });
});
