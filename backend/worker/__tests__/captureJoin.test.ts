import { execFileSync } from "child_process";
import { createHash, randomUUID } from "crypto";
import ffmpegPath from "ffmpeg-static";
import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { typeidUnboxed } from "typeid-js";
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

const env = vi.hoisted(() => {
  // Before @repo/backend-shared loads: it reads these once
  const dir = `${process.env.TMPDIR ?? "/tmp"}/capture-join-${process.pid}-${Date.now()}`;
  process.env.STORAGE_TYPE = "file";
  process.env.UPLOADS_PATH = dir;
  return { uploadsDir: dir };
});

const stored = vi.hoisted(() => ({
  uploads: [] as {
    mediaId: string;
    data: Buffer;
    extension: string;
    name: string;
  }[],
}));

vi.mock("@repo/backend-shared", async (importOriginal) => {
  const actual = await importOriginal<any>();
  class FakeMediaHandler {
    constructor(private withPgClient: any) {}
    async uploadMedia({
      file,
      fileExtension,
      organizationId,
      originalFileName,
    }: any) {
      const chunks: Buffer[] = [];
      for await (const chunk of file()) chunks.push(Buffer.from(chunk));
      const mediaId = typeidUnboxed("media");
      const { toUUID } = await import("typeid-js");
      await this.withPgClient((client: any) =>
        client.query(
          `insert into app_public.medias
             (id, media_name, file_offset, organization_id, is_complete)
           values ($1, $2, 0, $3, true)`,
          [
            toUUID(mediaId as any),
            `${mediaId}.${fileExtension}`,
            organizationId,
          ],
        ),
      );
      stored.uploads.push({
        mediaId,
        data: Buffer.concat(chunks),
        extension: fileExtension,
        name: originalFileName,
      });
      return {
        mediaId,
        fileExtension,
        fileName: `${mediaId}.${fileExtension}`,
      };
    }
    async getReadable(mediaName: string) {
      const { Readable } = await import("stream");
      const upload = stored.uploads.find((u) =>
        mediaName.startsWith(u.mediaId),
      )!;
      return Readable.from([upload.data]);
    }
    async createDependency(parent: string, child: string) {
      const { toUUID } = await import("typeid-js");
      await this.withPgClient((client: any) =>
        client.query(
          `insert into app_public.media_dependencies (parent_media_id, child_media_id)
           values ($1, $2)`,
          [parent, toUUID(child as any)],
        ),
      );
    }
  }
  const fake = { ...actual.media.file, mediaHandler: FakeMediaHandler };
  return { ...actual, media: { ...actual.media, file: fake, s3: fake } };
});

// Imported after the mock and the env above
const { capture } = await import("@repo/backend-shared");
const { default: task } = await import("../src/tasks/capture_tracks__join");
const { default: sweep } = await import("../src/tasks/capture_tracks__sweep");
const { default: peaksTask } = await import(
  "../src/tasks/capture_track_versions__peaks"
);
const { default: opusTask } = await import("../src/tasks/capture_tracks__opus");
const { extractMetadata } = await import("../src/transcode/ffmpeg");
const { queueOpus } = await import("../src/capture/opus");

const ORG_PREFIX = "testcapturejoin";

let pool: Pool;
let orgId: string;
let projectId: string;
let sourceId: string;
let takeId: string;
let video: Buffer;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const sha256 = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");

const withPgClient = async (callback: any) => {
  const client = await pool.connect();
  try {
    return await callback(client);
  } finally {
    client.release();
  }
};

const run = (trackId: string, attempts = 1) =>
  (task as any)(
    { trackId },
    { withPgClient, job: { attempts, max_attempts: 3 } },
  );

/** Splits the video into byte pieces, the way the recorder cuts them */
const split = (data: Buffer, count: number) => {
  const size = Math.ceil(data.length / count);
  return Array.from({ length: count }, (_, i) =>
    data.subarray(i * size, (i + 1) * size),
  );
};

const createTrack = async (startedAt = "now()") => {
  const trackId = randomUUID();
  await query(
    `insert into app_public.capture_tracks
       (id, organization_id, project_id, take_id, source_id, mime_type, started_at)
     values ($1, $2, $3, $4, $5, 'video/webm;codecs=vp8,opus', ${startedAt})`,
    [trackId, orgId, projectId, takeId, sourceId],
  );
  await query(
    `insert into app_private.capture_track_uploads (track_id) values ($1)`,
    [trackId],
  );
  return trackId;
};

/** What the upload routes keep up to date */
const setProgress = async (
  trackId: string,
  { contiguous, pieceCount }: { contiguous: number; pieceCount?: number },
) => {
  await query(
    `update app_private.capture_track_uploads set contiguous_pieces = $2
      where track_id = $1`,
    [trackId, contiguous],
  );
  if (pieceCount !== undefined) {
    await query(
      `update app_public.capture_tracks set piece_count = $2 where id = $1`,
      [trackId, pieceCount],
    );
  }
};

const addPieces = async (trackId: string, pieces: Buffer[], from = 0) => {
  const store = capture.getCapturePieceStore();
  for (const [i, piece] of pieces.entries()) {
    const seq = from + i;
    await store.put(trackId, seq, sha256(piece), piece);
    await query(
      `insert into app_private.capture_track_pieces (track_id, seq, size, sha256)
       values ($1, $2, $3, $4)`,
      [trackId, seq, piece.length, sha256(piece)],
    );
  }
};

const versions = (trackId: string) =>
  query(
    `select * from app_public.capture_track_versions
      where track_id = $1 order by created_at`,
    [trackId],
  );

const durationOf = async (data: Buffer, extension: string) => {
  const file = path.join(env.uploadsDir, `check-${randomUUID()}.${extension}`);
  fs.writeFileSync(file, data);
  try {
    return (await extractMetadata(file)).duration ?? 0;
  } finally {
    fs.rmSync(file);
  }
};

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  fs.mkdirSync(env.uploadsDir, { recursive: true });
  // A real recording-like file: VP8 + Opus in WebM, 3 seconds
  const out = path.join(env.uploadsDir, "source.webm");
  execFileSync(
    ffmpegPath!,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc=size=320x240:rate=30",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440",
      "-t",
      "3",
      "-c:v",
      "libvpx",
      "-b:v",
      "300k",
      "-c:a",
      "libopus",
      out,
    ],
    { stdio: "ignore" },
  );
  video = fs.readFileSync(out);
});

afterAll(() => {
  fs.rmSync(env.uploadsDir, { recursive: true, force: true });
});

beforeEach(async () => {
  stored.uploads.length = 0;
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name) values ($1, 'Join') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'p', 'P') returning id`,
    [orgId],
  );
  [{ id: sourceId }] = await query(
    `insert into app_public.capture_sources (organization_id, project_id, device_key, label)
     values ($1, $2, 'device-key-1', 'Balcony') returning id`,
    [orgId, projectId],
  );
  [{ id: takeId }] = await query(
    `insert into app_public.capture_takes (organization_id, project_id)
     values ($1, $2) returning id`,
    [orgId, projectId],
  );
});

afterEach(async () => {
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await query(
    `select graphile_worker.remove_job(key) from graphile_worker.jobs
      where key like 'capture_peaks:%' or key like 'capture_opus:%'
         or key like 'capture_join:%'`,
  );
});

describe("capture_tracks__join", () => {
  it("joins pieces in number order into a playable video, then deletes them", async () => {
    const trackId = await createTrack();
    const pieces = split(video, 3);
    // Stored in the wrong order on purpose
    await addPieces(trackId, [pieces[2]!], 2);
    await addPieces(trackId, [pieces[0]!, pieces[1]!], 0);
    await setProgress(trackId, { contiguous: 3, pieceCount: 3 });

    await run(trackId);

    const [version] = await versions(trackId);
    expect(version).toMatchObject({ is_complete: true, pieces_included: 3 });
    expect(stored.uploads).toHaveLength(1);
    const upload = stored.uploads[0]!;
    expect(upload.extension).toBe("webm");
    expect(upload.name).toMatch(
      /^Camera Balcony - \d{4}-\d\d-\d\d \d\d:\d\d\.webm$/,
    );
    // Remuxed, so the duration is known
    expect(await durationOf(upload.data, "webm")).toBeCloseTo(3, 0);
    const [media] = await query(
      `select tags from app_public.medias where id = $1`,
      [version.media_id],
    );
    expect(media.tags).toEqual(["recording", "camera"]);

    const [row] = await query(
      `select join_status from app_private.capture_track_uploads where track_id = $1`,
      [trackId],
    );
    expect(row.join_status).toBe("done");
    expect(fs.existsSync(path.join(env.uploadsDir, "captures", trackId))).toBe(
      false,
    );
  });

  it("makes a partial video from the unbroken start, and a full one later", async () => {
    const trackId = await createTrack();
    const pieces = split(video, 4);
    await addPieces(trackId, [pieces[0]!, pieces[1]!]);
    await setProgress(trackId, { contiguous: 2 });

    await run(trackId);
    let all = await versions(trackId);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ is_complete: false, pieces_included: 2 });
    expect(stored.uploads[0]!.name).toContain("(incomplete)");
    // Kept: more may join them
    expect(fs.existsSync(path.join(env.uploadsDir, "captures", trackId))).toBe(
      true,
    );

    // Nothing new: no new version
    await run(trackId);
    expect(await versions(trackId)).toHaveLength(1);

    await addPieces(trackId, [pieces[2]!, pieces[3]!], 2);
    await setProgress(trackId, { contiguous: 4, pieceCount: 4 });
    await run(trackId);
    all = await versions(trackId);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ is_complete: true, pieces_included: 4 });
    expect(await durationOf(stored.uploads[1]!.data, "webm")).toBeCloseTo(3, 0);

    // The partial video is queued for deletion
    const jobs = await query(
      `select j.id from graphile_worker._private_jobs j
         join graphile_worker._private_tasks t on t.id = j.task_id
        where t.identifier = 'medias__delete' and j.payload->>'id' = $1`,
      [all[0]!.media_id],
    );
    expect(jobs).toHaveLength(1);
    await query(
      `delete from graphile_worker._private_jobs where id = any($1)`,
      [jobs.map((j) => j.id)],
    );
  });

  it("finishes a partial video that already had every piece once the end arrives", async () => {
    const trackId = await createTrack();
    const pieces = split(video, 2);
    await addPieces(trackId, pieces);
    // Joined after the camera went quiet, before it said it had ended
    await setProgress(trackId, { contiguous: 2 });
    await run(trackId);
    expect(await versions(trackId)).toMatchObject([{ is_complete: false }]);

    // The end brings no new piece
    await setProgress(trackId, { contiguous: 2, pieceCount: 2 });
    await run(trackId);
    const all = await versions(trackId);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ is_complete: true, pieces_included: 2 });
    expect(fs.existsSync(path.join(env.uploadsDir, "captures", trackId))).toBe(
      false,
    );

    // And only once
    await run(trackId);
    expect(await versions(trackId)).toHaveLength(2);
  });

  it("refuses to join when the database and the pieces disagree", async () => {
    const trackId = await createTrack();
    const pieces = split(video, 3);
    await addPieces(trackId, [pieces[0]!, pieces[2]!], 0);
    // Claims an unbroken run that isn't there
    await setProgress(trackId, { contiguous: 3 });
    await expect(run(trackId)).rejects.toThrow(/unbroken run/);
    expect(await versions(trackId)).toHaveLength(0);
    const status = async () =>
      (
        await query(
          `select join_status, join_failed_at from app_private.capture_track_uploads
            where track_id = $1`,
          [trackId],
        )
      )[0];
    // Graphile tries again; only the last attempt counts as failed
    expect((await status()).join_status).toBe("queued");
    await expect(run(trackId, 3)).rejects.toThrow(/unbroken run/);
    expect((await status()).join_status).toBe("failed");
    expect((await status()).join_failed_at).not.toBeNull();
  });

  it("names a camera's later tracks in the same recording as parts", async () => {
    await createTrack("now() - interval '1 hour'");
    const trackId = await createTrack();
    await addPieces(trackId, [video]);
    await setProgress(trackId, { contiguous: 1, pieceCount: 1 });
    await run(trackId);
    expect(stored.uploads[0]!.name).toMatch(/ - part 2\.webm$/);
  });

  describe("audio", () => {
    const pcm = (file: string) =>
      execFileSync(
        ffmpegPath!,
        ["-v", "error", "-i", file, "-f", "s24le", "-"],
        { maxBuffer: 64 * 1024 * 1024 },
      );

    /** As the recorder sends it: 24-bit, its length never filled in */
    const recordFlac = () => {
      const file = path.join(env.uploadsDir, `${randomUUID()}.flac`);
      const noise = "anoisesrc=r=48000:d=3:a=0.9:seed=1";
      execFileSync(ffmpegPath!, [
        ...["-v", "error", "-f", "lavfi", "-i", noise],
        ...["-c:a", "flac", "-sample_fmt", "s32", file],
      ]);
      const data = fs.readFileSync(file);
      data[21]! &= 0xf0;
      data.fill(0, 22, 26);
      fs.writeFileSync(file, data);
      return { file, data };
    };

    const createAudioTrack = async (channels: number[], label?: string) => {
      const trackId = await createTrack();
      await query(
        `update app_public.capture_sources set kind = 'audio', label = 'XR18'
          where id = $1`,
        [sourceId],
      );
      await query(
        `update app_public.capture_tracks
            set mime_type = 'audio/flac', channels = $2, label = $3
          where id = $1`,
        [trackId, channels, label],
      );
      return trackId;
    };

    const lengthOf = (data: Buffer) =>
      Number(data.readBigUInt64BE(18) & 0xfffffffffn) / 48000;

    it("is joined without changing a sample, with its length filled in", async () => {
      const { file, data } = recordFlac();
      const trackId = await createAudioTrack([1], "Vocals");
      await addPieces(trackId, split(data, 3));
      await setProgress(trackId, { contiguous: 3, pieceCount: 3 });
      await run(trackId);

      const upload = stored.uploads[0]!;
      expect(upload.extension).toBe("flac");
      expect(upload.name).toMatch(/^XR18 01 Vocals - .*\d\d:\d\d\.flac$/);
      const joined = path.join(env.uploadsDir, "joined-check.flac");
      fs.writeFileSync(joined, upload.data);
      expect(pcm(joined).equals(pcm(file))).toBe(true);
      const info = upload.data.readBigUInt64BE(18);
      expect(Number((info >> 36n) & 31n) + 1).toBe(24);
      expect(lengthOf(upload.data)).toBe(3);
      const [media] = await query(
        `select m.tags from app_public.medias m
           join app_public.capture_track_versions v on v.media_id = m.id
          where v.track_id = $1`,
        [trackId],
      );
      expect(media.tags).toEqual(["recording", "audio"]);
    });

    it("gets a waveform, 50 points a second, kept with the recording", async () => {
      const { data } = recordFlac();
      const trackId = await createAudioTrack([1]);
      await addPieces(trackId, [data]);
      await setProgress(trackId, { contiguous: 1, pieceCount: 1 });
      await run(trackId);
      const [version] = await query(
        `select id, media_id from app_public.capture_track_versions where track_id = $1`,
        [trackId],
      );
      const jobs = await query(
        `select 1 from graphile_worker.jobs where key = $1`,
        [`capture_peaks:${version.id}`],
      );
      expect(jobs).toHaveLength(1);

      await (peaksTask as any)({ versionId: version.id }, { withPgClient });
      const peaks = stored.uploads[1]!;
      expect(peaks.extension).toBe("bin");
      expect(peaks.data).toHaveLength(150);
      // Noise at 0.9: close to full scale
      expect(Math.min(...peaks.data)).toBeGreaterThan(240);
      const [saved] = await query(
        `select v.peaks_media_id, v.peak_db, d.parent_media_id
           from app_public.capture_track_versions v
           join app_public.media_dependencies d on d.child_media_id = v.peaks_media_id
          where v.id = $1`,
        [version.id],
      );
      expect(saved.parent_media_id).toBe(version.media_id);
      expect(saved.peak_db).toBeGreaterThan(-3);
    });

    const opusJob = async (trackId: string) =>
      (
        await query(
          `select queue_name, priority, extract(epoch from run_at - now()) as wait
             from graphile_worker.jobs where key = $1`,
          [`capture_opus:${trackId}`],
        )
      )[0];

    it("gets a smaller Opus copy to play, kept with the recording", async () => {
      const { data } = recordFlac();
      const trackId = await createAudioTrack([1]);
      await addPieces(trackId, [data]);
      await setProgress(trackId, { contiguous: 1, pieceCount: 1 });
      await run(trackId);
      const job = await opusJob(trackId);
      expect(job.queue_name).toBe(`capture_opus:${trackId}`);
      expect(Number(job.wait)).toBeLessThan(5);

      await (opusTask as any)({ trackId }, { withPgClient });
      const opus = stored.uploads.find((u) => u.extension === "webm")!;
      expect(opus.data.length).toBeLessThan(data.length / 4);
      const file = path.join(env.uploadsDir, "opus-check.webm");
      fs.writeFileSync(file, opus.data);
      // Mono, 3 bytes a sample
      expect(pcm(file).length / 3 / 48000).toBeCloseTo(3, 2);
      const [saved] = await query(
        `select v.media_id, d.parent_media_id
           from app_public.capture_track_versions v
           join app_public.media_dependencies d on d.child_media_id = v.opus_media_id
          where v.track_id = $1`,
        [trackId],
      );
      expect(saved.parent_media_id).toBe(saved.media_id);
    });

    it("gets its own queue a track, behind other slow work", async () => {
      const trackId = await createAudioTrack([1]);
      await withPgClient((client: any) =>
        capture.queueCaptureJoin(client, trackId),
      );
      await withPgClient((client: any) => queueOpus(client, trackId, 0));
      const jobs = await query(
        `select task_identifier, queue_name, priority from graphile_worker.jobs
          where key = any($1)`,
        [[`capture_join:${trackId}`, `capture_opus:${trackId}`]],
      );
      const byTask = Object.fromEntries(
        jobs.map((j) => [j.task_identifier, j]),
      );
      expect(byTask.capture_tracks__opus.queue_name).toBe(
        `capture_opus:${trackId}`,
      );
      expect(byTask.capture_tracks__opus.priority).toBeGreaterThan(
        byTask.capture_tracks__join.priority,
      );
    });

    it("encodes a track still recording only once it settles", async () => {
      const { data } = recordFlac();
      const pieces = split(data, 2);
      const trackId = await createAudioTrack([1]);
      await addPieces(trackId, [pieces[0]!]);
      await setProgress(trackId, { contiguous: 1 });
      await run(trackId);
      expect(Number((await opusJob(trackId)).wait)).toBeGreaterThan(9 * 60);

      await addPieces(trackId, [pieces[1]!], 1);
      await setProgress(trackId, { contiguous: 2, pieceCount: 2 });
      await run(trackId);
      expect(Number((await opusJob(trackId)).wait)).toBeLessThan(5);
    });

    it("keeps what can be played of one that stopped partway", async () => {
      const { data } = recordFlac();
      const trackId = await createAudioTrack([1]);
      await addPieces(trackId, [split(data, 3)[0]!]);
      await setProgress(trackId, { contiguous: 1 });
      await run(trackId);
      expect(stored.uploads[0]!.name).toContain("(incomplete)");
      const seconds = lengthOf(stored.uploads[0]!.data);
      expect(seconds).toBeGreaterThan(0.8);
      expect(seconds).toBeLessThan(1.1);
    });

    it("doesn't count other channels as earlier parts", async () => {
      const { data } = recordFlac();
      await createAudioTrack([1]);
      await createAudioTrack([2]);
      const trackId = await createAudioTrack([17, 18], "Main");
      await addPieces(trackId, [data]);
      await setProgress(trackId, { contiguous: 1, pieceCount: 1 });
      await run(trackId);
      expect(stored.uploads[0]!.name).toMatch(/^XR18 17\+18 Main - /);
      expect(stored.uploads[0]!.name).not.toContain("part");
    });
  });
});

describe("capture_tracks__sweep", () => {
  const sweepJobs = (trackId: string) =>
    query(`select id from graphile_worker.jobs where key = $1`, [
      `capture_join:${trackId}`,
    ]);

  afterEach(async () => {
    await query(
      `select graphile_worker.remove_job(key) from graphile_worker.jobs
        where key like 'capture_join:%'`,
    );
  });

  it("joins what a camera that went quiet has sent", async () => {
    const quiet = await createTrack();
    const active = await createTrack();
    const finished = await createTrack();
    for (const id of [quiet, active, finished]) {
      await setProgress(id, { contiguous: 2 });
    }
    await setProgress(finished, { contiguous: 2, pieceCount: 2 });
    await query(
      `update app_private.capture_track_uploads
          set last_seen_at = now() - interval '10 minutes'
        where track_id = any($1)`,
      [[quiet, finished]],
    );

    await (sweep as any)({}, { withPgClient });

    expect(await sweepJobs(quiet)).toHaveLength(1);
    // Still sending, or already joined when it completed
    expect(await sweepJobs(active)).toHaveLength(0);
    expect(await sweepJobs(finished)).toHaveLength(0);

    // Not again for pieces it has already joined
    await query(`select graphile_worker.remove_job($1)`, [
      `capture_join:${quiet}`,
    ]);
    await query(
      `update app_private.capture_track_uploads set join_status = 'done'
        where track_id = $1`,
      [quiet],
    );
    const [{ id: mediaId }] = await query(
      `insert into app_public.medias (id, media_name, file_offset, organization_id, is_complete)
       values (gen_random_uuid(), 'x.webm', 0, $1, true) returning id`,
      [orgId],
    );
    await query(
      `insert into app_public.capture_track_versions
         (organization_id, project_id, track_id, media_id, pieces_included, is_complete)
       values ($1, $2, $3, $4, 2, false)`,
      [orgId, projectId, quiet, mediaId],
    );
    await (sweep as any)({}, { withPgClient });
    expect(await sweepJobs(quiet)).toHaveLength(0);
  });

  it("marks a join failed when its worker died on the last attempt", async () => {
    const live = await createTrack();
    const dead = await createTrack();
    for (const id of [live, dead]) {
      await setProgress(id, { contiguous: 1, pieceCount: 1 });
      await query(
        `update app_private.capture_track_uploads set join_status = 'running'
          where track_id = $1`,
        [id],
      );
    }
    await query(
      `select graphile_worker.add_job('capture_tracks__join',
         json_build_object('trackId', $1::text),
         job_key := 'capture_join:' || $1::text,
         run_at := now() + interval '1 hour')`,
      [live],
    );

    await (sweep as any)({}, { withPgClient });

    const status = async (id: string) =>
      (
        await query(
          `select join_status from app_private.capture_track_uploads
            where track_id = $1`,
          [id],
        )
      )[0].join_status;
    expect(await status(live)).toBe("running");
    expect(await status(dead)).toBe("failed");
  });

  it("tries a failed join again later, a few times", async () => {
    const trackId = await createTrack();
    await setProgress(trackId, { contiguous: 1, pieceCount: 1 });
    const fail = (ago: string, retries: number) =>
      query(
        `update app_private.capture_track_uploads
            set join_status = 'failed', join_failed_at = now() - $2::interval,
                join_retries = $3
          where track_id = $1`,
        [trackId, ago, retries],
      );

    await fail("10 minutes", 0);
    await (sweep as any)({}, { withPgClient });
    expect(await sweepJobs(trackId)).toHaveLength(0);

    await fail("2 hours", 0);
    await (sweep as any)({}, { withPgClient });
    expect(await sweepJobs(trackId)).toHaveLength(1);
    await query(`select graphile_worker.remove_job($1)`, [
      `capture_join:${trackId}`,
    ]);

    // Out of retries
    await fail("100 days", 5);
    await (sweep as any)({}, { withPgClient });
    expect(await sweepJobs(trackId)).toHaveLength(0);
  });

  it("closes a track a week quiet once its video is saved", async () => {
    const trackId = await createTrack();
    await addPieces(trackId, [video]);
    await setProgress(trackId, { contiguous: 1 });
    await run(trackId);
    expect(await versions(trackId)).toHaveLength(1);
    // The rest never came
    await query(
      `update app_private.capture_track_uploads
          set last_seen_at = now() - interval '8 days', join_status = 'done'
        where track_id = $1`,
      [trackId],
    );

    await (sweep as any)({}, { withPgClient });

    const [upload] = await query(
      `select pieces_deleted_at from app_private.capture_track_uploads
        where track_id = $1`,
      [trackId],
    );
    expect(upload.pieces_deleted_at).not.toBeNull();
    expect(
      await query(
        `select 1 from app_private.capture_track_pieces where track_id = $1`,
        [trackId],
      ),
    ).toHaveLength(0);
    // The video stays
    expect(await versions(trackId)).toHaveLength(1);
  });
});
