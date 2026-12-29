import { createHash, randomUUID } from "crypto";
import express from "express";
import fs from "fs";
import { AddressInfo } from "net";
import os from "os";
import path from "path";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";

const ORG_PREFIX = "testcapture";
const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "capture-test-"));

let pool: Pool;
let baseUrl: string;
let server: ReturnType<express.Express["listen"]>;
let orgId: string;
let projectId: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const sha256 = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

const call = (
  method: string,
  url: string,
  {
    credential,
    json,
    body,
    headers = {},
  }: {
    credential?: string;
    json?: unknown;
    body?: Buffer;
    headers?: Record<string, string>;
  } = {},
) =>
  fetch(baseUrl + url, {
    method,
    headers: {
      ...(credential ? { "x-capture-device": credential } : {}),
      ...(json !== undefined ? { "content-type": "application/json" } : {}),
      ...(body ? { "content-type": "application/octet-stream" } : {}),
      ...headers,
    },
    body: json !== undefined ? JSON.stringify(json) : body,
  });

/** What the "Add a camera" QR holds */
const makeCode = async (expiresIn = "1 day") => {
  const code = randomUUID();
  await query(
    `insert into app_private.capture_invites
       (token_hash, organization_id, project_id, expires_at)
     values ($1, $2, $3, now() + $4::interval)`,
    [sha256(code), orgId, projectId, expiresIn],
  );
  return code;
};

const pair = async (deviceKey = "device-key-1", label = "Balcony") => {
  const res = await call("POST", "/capture/pair", {
    json: { code: await makeCode(), deviceKey, label },
  });
  expect(res.status).toBe(200);
  const body = await res.json();
  return {
    sourceId: body.sourceId as string,
    credential: `${body.sourceId}:${body.secret}`,
  };
};

const startTake = async () => {
  const [take] = await query(
    `insert into app_public.capture_takes (organization_id, project_id)
     values ($1, $2) returning id`,
    [orgId, projectId],
  );
  return take.id as string;
};

const putPiece = (
  trackId: string,
  credential: string,
  seq: number,
  data: Buffer,
  claimed = sha256(data),
) =>
  call("PUT", `/capture/tracks/${trackId}/pieces/${seq}`, {
    credential,
    body: data,
    headers: { "x-capture-sha256": claimed },
  });

const setUpTrack = async () => {
  const { sourceId, credential } = await pair();
  const takeId = await startTake();
  const trackId = randomUUID();
  const res = await call("POST", "/capture/tracks", {
    credential,
    json: {
      id: trackId,
      takeId,
      mimeType: "video/webm;codecs=vp8,opus",
      startedAt: Date.now(),
      clockOffsetMs: 12,
    },
  });
  expect(res.status).toBe(200);
  return { trackId, credential, takeId, sourceId };
};

const track = async (id: string) =>
  (
    await query(
      `select t.*, u.* from app_public.capture_tracks t
         join app_private.capture_track_uploads u on u.track_id = t.id
        where t.id = $1`,
      [id],
    )
  )[0];

beforeAll(async () => {
  process.env.STORAGE_TYPE = "file";
  process.env.UPLOADS_PATH = uploadsDir;
  pool = poolFromUrl(TEST_DATABASE_URL);

  const { default: installCapture } = await import(
    "../src/middleware/installCapture"
  );
  const app = express();
  app.set("rootPgPool", pool);
  installCapture(app);
  await new Promise<void>((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(uploadsDir, { recursive: true, force: true });
});

beforeEach(async () => {
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name, experimental_features_enabled)
     values ($1, 'Capture', true) returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'p', 'Sunday') returning id`,
    [orgId],
  );
});

afterEach(async () => {
  await query(
    `select graphile_worker.remove_job(key) from graphile_worker.jobs
      where key like 'capture_join:%'`,
  );
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
});

describe("joining", () => {
  it("turns the device into a camera, and finds the same one again", async () => {
    const first = await pair("device-key-1", "Balcony");
    await query(
      `update app_public.capture_sources set is_enabled = false, label = 'Front'
        where id = $1`,
      [first.sourceId],
    );
    const again = await pair("device-key-1", "Phone");
    expect(again.sourceId).toBe(first.sourceId);
    // A new secret: the old one stops working
    expect(again.credential).not.toBe(first.credential);
    expect(
      (await call("GET", "/capture/device", { credential: first.credential }))
        .status,
    ).toBe(401);
    const source = async () =>
      (
        await query(
          `select label, is_enabled from app_public.capture_sources where id = $1`,
          [first.sourceId],
        )
      )[0];
    // Keeps the name it was given, and stays off
    expect(await source()).toEqual({ label: "Front", is_enabled: false });

    // Removed: starts afresh
    await query(
      `update app_public.capture_sources set removed_at = now() where id = $1`,
      [first.sourceId],
    );
    await pair("device-key-1", "Phone");
    expect(await source()).toEqual({ label: "Phone", is_enabled: true });
  });

  it("refuses expired codes and organizations without experiments", async () => {
    const expired = await call("POST", "/capture/pair", {
      json: {
        code: await makeCode("-1 minute"),
        deviceKey: "device-key-1",
        label: "Phone",
      },
    });
    expect(expired.status).toBe(404);

    const code = await makeCode();
    await query(
      `update app_public.organizations set experimental_features_enabled = false
        where id = $1`,
      [orgId],
    );
    const off = await call("POST", "/capture/pair", {
      json: { code, deviceKey: "device-key-1", label: "Phone" },
    });
    expect(off.status).toBe(404);
  });

  it("refuses requests without the camera's secret", async () => {
    const { sourceId } = await pair();
    for (const credential of [undefined, `${sourceId}:wrong`, "nonsense"]) {
      const res = await call("GET", "/capture/device", { credential });
      expect(res.status).toBe(401);
    }
  });
});

describe("what to record", () => {
  it("follows the project's recording, until the camera is removed", async () => {
    const { credential, sourceId } = await pair();
    const state = () =>
      call("GET", "/capture/device", { credential }).then((r) => r.json());

    expect(await state()).toMatchObject({
      projectId,
      projectName: "Sunday",
      label: "Balcony",
      isEnabled: true,
      take: null,
      nextStartsAt: null,
    });

    const [planned] = await query(
      `insert into app_public.capture_takes
         (organization_id, project_id, started_at, stops_at, is_planned)
       values ($1, $2, now() + interval '1 hour', now() + interval '2 hours', true)
       returning started_at`,
      [orgId, projectId],
    );
    expect(new Date((await state()).nextStartsAt).getTime()).toBe(
      planned.started_at.getTime(),
    );

    const takeId = await startTake();
    expect((await state()).take).toMatchObject({ id: takeId, stopsAt: null });

    await query(
      `update app_public.capture_sources set is_enabled = false where id = $1`,
      [sourceId],
    );
    expect(await state()).toMatchObject({ isEnabled: false, take: null });
  });

  it("notes when it was last open", async () => {
    const { credential, sourceId } = await pair();
    await query(
      `update app_private.capture_source_secrets
          set last_seen_at = now() - interval '1 hour'
        where source_id = $1`,
      [sourceId],
    );
    await call("GET", "/capture/device", { credential });
    const [{ seconds }] = await query(
      `select extract(epoch from now() - last_seen_at) as seconds
         from app_private.capture_source_secrets where source_id = $1`,
      [sourceId],
    );
    expect(Number(seconds)).toBeLessThan(5);
  });

  it("can be renamed, and turned off and on, from the device", async () => {
    const { credential, sourceId } = await pair();
    const update = (json: unknown) =>
      call("POST", "/capture/device", { credential, json });
    const source = async () =>
      (
        await query(
          `select label, is_enabled from app_public.capture_sources where id = $1`,
          [sourceId],
        )
      )[0];

    expect((await update({ label: "  Back of hall  " })).status).toBe(200);
    expect((await update({ isEnabled: false })).status).toBe(200);
    expect(await source()).toEqual({
      label: "Back of hall",
      is_enabled: false,
    });
    // Off, it hears of no recording
    await startTake();
    expect(
      await (await call("GET", "/capture/device", { credential })).json(),
    ).toMatchObject({ isEnabled: false, take: null });

    expect((await update({ isEnabled: true })).status).toBe(200);
    expect((await source()).is_enabled).toBe(true);
    expect((await update({ label: " " })).status).toBe(400);
    expect((await update({})).status).toBe(400);
  });

  it("adds another webcam of the same browser, without a code", async () => {
    const { credential, sourceId } = await pair("browser-1:webcam-a");
    const claim = (deviceKey: string, as = credential) =>
      call("POST", "/capture/device/claim", {
        credential: as,
        json: { deviceKey, label: "Front" },
      });

    const res = await claim("browser-1:webcam-b");
    expect(res.status).toBe(200);
    const other = await res.json();
    expect(other.sourceId).not.toBe(sourceId);
    // Same webcam again: the same camera
    expect((await (await claim("browser-1:webcam-b")).json()).sourceId).toBe(
      other.sourceId,
    );
    // Not another browser's, nor without a working secret
    expect((await claim("browser-2:webcam-a")).status).toBe(400);
    expect(
      (await claim("browser-1:webcam-c", `${sourceId}:wrong`)).status,
    ).toBe(401);
  });

  it("doesn't bring back a webcam someone removed", async () => {
    const { credential } = await pair("browser-1:webcam-a");
    const claim = (deviceKey: string) =>
      call("POST", "/capture/device/claim", {
        credential,
        json: { deviceKey, label: "Front" },
      });
    const { sourceId: other } = await (
      await claim("browser-1:webcam-b")
    ).json();
    await query(
      `update app_public.capture_sources set removed_at = now() where id = $1`,
      [other],
    );
    expect((await claim("browser-1:webcam-b")).status).toBe(403);
    // The code still does
    await pair("browser-1:webcam-b");
    expect(
      (
        await query(
          `select removed_at from app_public.capture_sources where id = $1`,
          [other],
        )
      )[0].removed_at,
    ).toBeNull();

    await query(
      `update app_public.organizations set experimental_features_enabled = false where id = $1`,
      [orgId],
    );
    expect((await claim("browser-1:webcam-c")).status).toBe(403);
  });

  it("signs a removed camera out, even if its secret survived", async () => {
    const { credential, sourceId } = await pair();
    // Removed on the other server, arriving by sync: the trigger signs it out
    await query(
      `update app_public.capture_sources set removed_at = now() where id = $1`,
      [sourceId],
    );
    expect(
      await query(
        `select 1 from app_private.capture_source_secrets where source_id = $1`,
        [sourceId],
      ),
    ).toHaveLength(0);
    // A secret left behind anyway is refused
    await query(
      `insert into app_private.capture_source_secrets (source_id, secret_hash)
       values ($1, $2)`,
      [sourceId, sha256(credential.split(":")[1]!)],
    );
    expect((await call("GET", "/capture/device", { credential })).status).toBe(
      401,
    );
  });
});

describe("registering tracks", () => {
  it("is safe to retry, and only for this project's recordings", async () => {
    const { trackId, credential, takeId } = await setUpTrack();
    const register = (id: string, take = takeId, as = credential) =>
      call("POST", "/capture/tracks", {
        credential: as,
        json: {
          id,
          takeId: take,
          mimeType: "video/webm",
          startedAt: Date.now(),
          clockOffsetMs: 0,
        },
      });

    expect((await register(trackId)).status).toBe(200);

    // Another camera can't claim it
    const other = await pair("device-key-2", "Front");
    expect((await register(trackId, takeId, other.credential)).status).toBe(
      409,
    );

    const [otherProject] = await query(
      `insert into app_public.projects (organization_id, slug, name)
       values ($1, 'q', 'Q') returning id`,
      [orgId],
    );
    const [elsewhere] = await query(
      `insert into app_public.capture_takes (organization_id, project_id)
       values ($1, $2) returning id`,
      [orgId, otherProject.id],
    );
    expect((await register(randomUUID(), elsewhere.id)).status).toBe(400);
  });

  it("still takes a track for a recording that has stopped", async () => {
    const { credential } = await pair();
    const takeId = await startTake();
    await query(
      `update app_public.capture_takes set stopped_at = now() where id = $1`,
      [takeId],
    );
    const res = await call("POST", "/capture/tracks", {
      credential,
      json: {
        id: randomUUID(),
        takeId,
        mimeType: "video/webm",
        startedAt: Date.now() - 60_000,
        clockOffsetMs: 0,
      },
    });
    expect(res.status).toBe(200);
  });
});

describe("pieces", () => {
  it("joins only once every piece up to the end is here, in number order", async () => {
    const { trackId, credential } = await setUpTrack();
    const pieces = [
      Buffer.from("zero"),
      Buffer.from("one"),
      Buffer.from("two"),
    ];

    // Out of order: nothing playable until piece 0 lands
    let res = await putPiece(trackId, credential, 1, pieces[1]!);
    expect(await res.json()).toEqual({ contiguousPieces: 0 });
    res = await putPiece(trackId, credential, 0, pieces[0]!);
    expect(await res.json()).toEqual({ contiguousPieces: 2 });

    const list = await (
      await call("GET", `/capture/tracks/${trackId}/pieces`, { credential })
    ).json();
    expect(list).toEqual({ seqs: [0, 1], contiguousPieces: 2, ended: false });

    const end = await call("POST", `/capture/tracks/${trackId}/end`, {
      credential,
      json: {
        pieceCount: 3,
        reason: "stopped",
        durationMs: 3000,
        endedAt: Date.now(),
      },
    });
    expect(end.status).toBe(200);
    expect((await track(trackId)).join_status).toBe("none");

    res = await putPiece(trackId, credential, 2, pieces[2]!);
    expect(await res.json()).toEqual({ contiguousPieces: 3 });
    const done = await track(trackId);
    expect(done).toMatchObject({
      join_status: "queued",
      piece_count: 3,
      pieces_received: 3,
      contiguous_pieces: 3,
      ended_reason: "stopped",
    });
    expect(Number(done.bytes_received)).toBe(10);
    expect(Number(done.duration_ms)).toBe(3000);
    const jobs = await query(
      // The public view leaves out the payload
      `select j.key, p.payload from graphile_worker.jobs j
         join graphile_worker._private_jobs p on p.id = j.id
        where j.key = $1`,
      [`capture_join:${trackId}`],
    );
    expect(jobs.map((j) => j.payload)).toEqual([{ trackId }]);

    // Stored under keys that include the checksum
    const dir = path.join(uploadsDir, "captures", trackId);
    expect(fs.readdirSync(dir).sort()).toEqual([
      `000000-${sha256(pieces[0]!).slice(0, 16)}`,
      `000001-${sha256(pieces[1]!).slice(0, 16)}`,
      `000002-${sha256(pieces[2]!).slice(0, 16)}`,
    ]);
  });

  it("accepts a resend of the same bytes and refuses different ones", async () => {
    const { trackId, credential } = await setUpTrack();
    const data = Buffer.from("piece");
    expect((await putPiece(trackId, credential, 0, data)).status).toBe(200);
    expect((await putPiece(trackId, credential, 0, data)).status).toBe(200);
    expect(
      (await putPiece(trackId, credential, 0, Buffer.from("other"))).status,
    ).toBe(409);
    expect((await track(trackId)).pieces_received).toBe(1);
  });

  it("refuses damaged pieces, other cameras and pieces past the end", async () => {
    const { trackId, credential } = await setUpTrack();
    const data = Buffer.from("piece");
    expect(
      (await putPiece(trackId, credential, 0, data, sha256("something else")))
        .status,
    ).toBe(400);
    const other = await pair("device-key-2", "Front");
    expect((await putPiece(trackId, other.credential, 0, data)).status).toBe(
      404,
    );

    await call("POST", `/capture/tracks/${trackId}/end`, {
      credential,
      json: {
        pieceCount: 1,
        reason: "stopped",
        durationMs: 1000,
        endedAt: Date.now(),
      },
    });
    expect((await putPiece(trackId, credential, 1, data)).status).toBe(409);
  });

  it("only agrees to the same end twice", async () => {
    const { trackId, credential } = await setUpTrack();
    await putPiece(trackId, credential, 0, Buffer.from("a"));
    await putPiece(trackId, credential, 1, Buffer.from("b"));
    const end = (pieceCount: number) =>
      call("POST", `/capture/tracks/${trackId}/end`, {
        credential,
        json: {
          pieceCount,
          reason: "interrupted",
          durationMs: 1,
          endedAt: Date.now(),
        },
      });
    // Fewer pieces than the server already has can't be right
    expect((await end(1)).status).toBe(409);
    expect((await end(2)).status).toBe(200);
    expect((await end(2)).status).toBe(200);
    expect((await end(3)).status).toBe(409);
    expect((await track(trackId)).join_status).toBe("queued");
  });

  it("keeps uploading after the camera was turned off", async () => {
    const { trackId, credential, sourceId } = await setUpTrack();
    await query(
      `update app_public.capture_sources set is_enabled = false where id = $1`,
      [sourceId],
    );
    expect(
      (await putPiece(trackId, credential, 0, Buffer.from("a"))).status,
    ).toBe(200);
  });
});

describe("a deleted project", () => {
  it("tells its camera it's gone, but still takes what it recorded", async () => {
    const { trackId, credential } = await setUpTrack();
    await query(`delete from app_public.projects where id = $1`, [projectId]);

    expect((await call("GET", "/capture/device", { credential })).status).toBe(
      404,
    );
    const data = Buffer.from("recorded before the delete");
    expect((await putPiece(trackId, credential, 0, data)).status).toBe(200);
  });

  it("can't take another camera", async () => {
    const { credential } = await pair("browser-a:1");
    await startTake();
    await query(`delete from app_public.projects where id = $1`, [projectId]);

    const res = await call("POST", "/capture/device/claim", {
      credential,
      json: { deviceKey: "browser-a:2", label: "Back camera" },
    });
    expect(res.status).toBe(404);
  });
});

describe("bad input", () => {
  it("refuses times far from now instead of failing", async () => {
    const { credential } = await pair();
    const takeId = await startTake();
    const register = (startedAt: number) =>
      call("POST", "/capture/tracks", {
        credential,
        json: {
          id: randomUUID(),
          takeId,
          mimeType: "video/webm",
          startedAt,
          clockOffsetMs: 0,
        },
      });
    expect((await register(1e20)).status).toBe(400);
    expect((await register(0)).status).toBe(400);
  });

  it("caps an absurd length, and refuses an end far from now", async () => {
    const { trackId, credential } = await setUpTrack();
    const end = (json: object) =>
      call("POST", `/capture/tracks/${trackId}/end`, { credential, json });
    expect(
      (
        await end({
          pieceCount: 0,
          reason: "stopped",
          endedAt: 1e20,
          durationMs: 5,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await end({
          pieceCount: 0,
          reason: "stopped",
          endedAt: Date.now(),
          durationMs: 1e30,
        })
      ).status,
    ).toBe(200);
  });

  it("refuses pieces for a recording that was closed", async () => {
    const { trackId, credential } = await setUpTrack();
    await query(
      `update app_private.capture_track_uploads set pieces_deleted_at = now()
        where track_id = $1`,
      [trackId],
    );
    expect(
      (await putPiece(trackId, credential, 0, Buffer.from("a"))).status,
    ).toBe(409);
  });

  it("doesn't read a piece from someone without a secret", async () => {
    const { trackId } = await setUpTrack();
    const res = await call("PUT", `/capture/tracks/${trackId}/pieces/0`, {
      body: Buffer.alloc(1024),
      headers: { "x-capture-sha256": sha256(Buffer.alloc(1024)) },
    });
    expect(res.status).toBe(401);
  });
});

describe("heartbeat", () => {
  it("records progress and tells the device when the take stopped", async () => {
    const { trackId, credential, takeId } = await setUpTrack();
    const beat = () =>
      call("POST", `/capture/tracks/${trackId}/heartbeat`, {
        credential,
        json: { piecesRecorded: 4, bytesRecorded: 8_000_000 },
      }).then((r) => r.json());

    expect(await beat()).toEqual({ takeStopped: false, sourceEnabled: true });
    const progress = await track(trackId);
    expect(progress.pieces_recorded).toBe(4);
    expect(Number(progress.bytes_recorded)).toBe(8_000_000);

    // Ends at its stop time without anyone pressing Stop
    await query(
      `update app_public.capture_takes
          set started_at = now() - interval '2 minutes',
              stops_at = now() - interval '1 second'
        where id = $1`,
      [takeId],
    );
    expect((await beat()).takeStopped).toBe(true);
  });

  it("notes when the page said it was closing, until it's heard from again", async () => {
    const { trackId, credential } = await setUpTrack();
    await call("POST", `/capture/tracks/${trackId}/closing`, { credential });
    expect((await track(trackId)).closing_at).not.toBeNull();
    await call("POST", `/capture/tracks/${trackId}/heartbeat`, {
      credential,
      json: { piecesRecorded: 0, bytesRecorded: 0 },
    });
    expect((await track(trackId)).closing_at).toBeNull();
  });
});

describe("audio", () => {
  const audio = {
    groupId: randomUUID(),
    channels: [17, 18],
    label: "Main",
    sampleRate: 48000,
  };

  const pairAs = async (kind: string) => {
    const res = await call("POST", "/capture/pair", {
      json: {
        code: await makeCode(),
        deviceKey: `device-${kind}`,
        label: "XR18",
        kind,
      },
    });
    if (res.status !== 200) return { status: res.status, credential: "" };
    const body = await res.json();
    return { status: 200, credential: `${body.sourceId}:${body.secret}` };
  };

  const register = async (credential: string, extra: object) => {
    const id = randomUUID();
    const res = await call("POST", "/capture/tracks", {
      credential,
      json: {
        id,
        takeId: await startTake(),
        mimeType: "audio/flac",
        startedAt: Date.now(),
        clockOffsetMs: 0,
        ...extra,
      },
    });
    return { id, status: res.status };
  };

  it("keeps which channels a track is, and where audio was lost", async () => {
    const { credential } = await pairAs("audio");
    const { id, status } = await register(credential, { audio });
    expect(status).toBe(200);
    expect(await track(id)).toMatchObject({
      group_id: audio.groupId,
      channels: [17, 18],
      label: "Main",
      sample_rate: 48000,
    });

    await putPiece(id, credential, 0, Buffer.from("flac"));
    const end = (extra: object) =>
      call("POST", `/capture/tracks/${id}/end`, {
        credential,
        json: {
          pieceCount: 1,
          reason: "stopped",
          durationMs: 1000,
          endedAt: Date.now(),
          ...extra,
        },
      });
    expect((await end({})).status).toBe(400);
    const dropouts = [{ atFrame: 480, frames: 960, cause: "device" }];
    expect((await end({ audio: { frameCount: 48000, dropouts } })).status).toBe(
      200,
    );
    expect(await track(id)).toMatchObject({ frame_count: "48000", dropouts });
  });

  it("refuses tracks that don't fit what the device is", async () => {
    const { credential } = await pairAs("audio");
    expect((await register(credential, {})).status).toBe(400);
    for (const wrong of [
      { channels: [] },
      { channels: [0] },
      { channels: [1, 2, 3] },
      { groupId: "x" },
      { sampleRate: 0 },
    ]) {
      const sent = { audio: { ...audio, ...wrong } };
      expect((await register(credential, sent)).status).toBe(400);
    }
    const camera = await pair();
    expect((await register(camera.credential, { audio })).status).toBe(400);
    expect((await pairAs("other")).status).toBe(400);
  });
});
