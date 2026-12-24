import { createHash, randomUUID } from "crypto";
import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../../../__tests__/helpers";

/** Cameras, as members see and change them */

const ORG_PREFIX = "testcameras";

let pool: Pool;
let orgId: string;
let projectId: string;
let memberSession: string;
let otherSession: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

/** Runs as the session's user, in its own transaction so `now()` moves on */
const as = async (session: string, text: string, params: unknown[] = []) => {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `select set_config('role', $1, true),
              set_config('jwt.claims.session_id', $2, true)`,
      [process.env.DATABASE_VISITOR, session],
    );
    const { rows } = await client.query(text, params);
    await client.query("commit");
    return rows;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
};

const member = (text: string, params: unknown[] = []) =>
  as(memberSession, text, params);

const userWithSession = async (letter: string) => {
  const [user] = await query(
    `select * from app_private.really_create_user(
       username := $1, email := $2, email_is_verified := true,
       name := $3, avatar_url := null, password := 'aaaaaaaaaaaa')`,
    [`testuser_cameras${letter}`, `cameras${letter}@b.c`, `User ${letter}`],
  );
  const [session] = await query(
    `insert into app_private.sessions (user_id) values ($1) returning uuid`,
    [user.id],
  );
  return { userId: user.id as string, sessionId: session.uuid as string };
};

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name, experimental_features_enabled)
     values ($1, 'Capture', true) returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'p', 'P') returning id`,
    [orgId],
  );
  const a = await userWithSession("a");
  await query(
    `insert into app_public.organization_memberships (organization_id, user_id)
     values ($1, $2)`,
    [orgId, a.userId],
  );
  memberSession = a.sessionId;
  otherSession = (await userWithSession("b")).sessionId;
});

afterEach(async () => {
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
  await query(
    `delete from app_public.users where username like 'testuser_cameras%'`,
  );
});

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

const addCamera = async (label = "Balcony") => {
  const [source] = await query(
    `insert into app_public.capture_sources (organization_id, project_id, device_key, label)
     values ($1, $2, $3, $4) returning id`,
    [orgId, projectId, `key-${randomUUID()}`, label],
  );
  return source.id as string;
};

describe("create_capture_invite", () => {
  it("makes a code that works for a day, stored hashed", async () => {
    const [{ code }] = await member(
      `select app_public.create_capture_invite($1) as code`,
      [projectId],
    );
    expect(code).toMatch(/^[0-9a-f]{48}$/);
    const [invite] = await query(
      `select project_id, organization_id,
              expires_at between now() + interval '23 hours'
                             and now() + interval '25 hours' as about_a_day
         from app_private.capture_invites where token_hash = $1`,
      [sha256(code)],
    );
    expect(invite).toEqual({
      project_id: projectId,
      organization_id: orgId,
      about_a_day: true,
    });
  });

  it("clears out expired codes", async () => {
    await query(
      `insert into app_private.capture_invites
         (token_hash, organization_id, project_id, expires_at)
       values ('old', $1, $2, now() - interval '1 minute')`,
      [orgId, projectId],
    );
    await member(`select app_public.create_capture_invite($1)`, [projectId]);
    expect(
      await query(
        `select 1 from app_private.capture_invites where token_hash = 'old'`,
      ),
    ).toHaveLength(0);
  });

  it("is only for members, with experiments on", async () => {
    await expect(
      as(otherSession, `select app_public.create_capture_invite($1)`, [
        projectId,
      ]),
    ).rejects.toThrow(/Project not found/);
    await query(
      `update app_public.organizations set experimental_features_enabled = false
        where id = $1`,
      [orgId],
    );
    await expect(
      member(`select app_public.create_capture_invite($1)`, [projectId]),
    ).rejects.toThrow(/Project not found/);
    await expect(
      member(
        `select app_public.register_capture_source($1, 'device-key-1', 'Mixer', 'audio')`,
        [projectId],
      ),
    ).rejects.toThrow(/Project not found/);
  });
});

describe("register_capture_camera", () => {
  const register = (
    session: string,
    deviceKey = "device-key-1",
    label = "Studio",
  ) =>
    as(
      session,
      `select app_public.register_capture_camera($1, $2, $3) as credential`,
      [projectId, deviceKey, label],
    ).then((rows) => rows[0].credential as string);

  it("makes the device a camera, on, for a member", async () => {
    const credential = await register(memberSession);
    const [id, secret] = credential.split(":");
    const [source] = await query(
      `select s.label, s.is_enabled, x.secret_hash
         from app_public.capture_sources s
         join app_private.capture_source_secrets x on x.source_id = s.id
        where s.id = $1`,
      [id],
    );
    expect(source).toEqual({
      label: "Studio",
      is_enabled: true,
      secret_hash: sha256(secret!),
    });
    // The same device again: the same camera, with a new secret
    expect((await register(memberSession)).split(":")[0]).toBe(id);
  });

  it("is only for members, with experiments on", async () => {
    await expect(register(otherSession)).rejects.toThrow(/Project not found/);
    await expect(register(memberSession, "short")).rejects.toThrow(/device/);
  });
});

describe("register_capture_source", () => {
  const register = (
    session: string,
    kind: string,
    deviceKey = "device-key-1",
  ) =>
    as(
      session,
      `select app_public.register_capture_source($1, $2, 'Mixer', $3) as credential`,
      [projectId, deviceKey, kind],
    ).then((rows) => rows[0].credential as string);

  it("adds an audio interface for a member", async () => {
    const [id] = (await register(memberSession, "audio")).split(":");
    expect(
      await query(`select kind from app_public.capture_sources where id = $1`, [
        id,
      ]),
    ).toEqual([{ kind: "audio" }]);
  });

  it("lists audio devices apart from cameras", async () => {
    const [audio] = (await register(memberSession, "audio")).split(":");
    const [camera] = (
      await register(memberSession, "camera", "device-key-2")
    ).split(":");
    const list = (fn: string) =>
      query(
        `select s.id from app_public.projects p, app_public.${fn}(p) s
          where p.id = $1`,
        [projectId],
      ).then((rows) => rows.map((r) => r.id));
    expect(await list("projects_audio_sources")).toEqual([audio]);
    expect(await list("projects_cameras")).toEqual([camera]);
  });

  it("is only for members, and only for known kinds", async () => {
    await expect(register(otherSession, "audio")).rejects.toThrow(
      /Project not found/,
    );
    await expect(register(memberSession, "printer")).rejects.toThrow(
      /Unknown kind/,
    );
  });
});

describe("current_capture_takes", () => {
  const take = (fields: string, values: string) =>
    query(
      `insert into app_public.capture_takes (organization_id, project_id, ${fields})
       values ($1, $2, ${values}) returning id`,
      [orgId, projectId],
    ).then((rows) => rows[0].id as string);
  const current = (session: string) =>
    as(session, `select id from app_public.current_capture_takes()`).then(
      (rows) => rows.map((r) => r.id),
    );

  it("lists what's recording now in the member's organizations", async () => {
    const running = await take("started_at", "now() - interval '1 minute'");
    await take("started_at", "now() + interval '1 hour'");
    await take(
      "started_at, stopped_at",
      "now() - interval '1 hour', now() - interval '1 minute'",
    );
    await take(
      "started_at, stops_at",
      "now() - interval '1 hour', now() - interval '1 minute'",
    );
    expect(await current(memberSession)).toEqual([running]);
    expect(await current(otherSession)).toEqual([]);
  });

  it("leaves out organizations without experiments", async () => {
    await take("started_at", "now() - interval '1 minute'");
    await query(
      `update app_public.organizations set experimental_features_enabled = false where id = $1`,
      [orgId],
    );
    expect(await current(memberSession)).toEqual([]);
  });
});

describe("set_capture_source_enabled, rename_capture_source and remove_capture_source", () => {
  it("turns off and on again, still listed while off", async () => {
    const sourceId = await addCamera();
    const set = (isEnabled: boolean) =>
      member(
        `select is_enabled from app_public.set_capture_source_enabled($1, $2)`,
        [sourceId, isEnabled],
      );
    expect(await set(false)).toEqual([{ is_enabled: false }]);
    const listed = await member(
      `select c.id, c.is_enabled from app_public.projects p,
              app_public.projects_cameras(p) c where p.id = $1`,
      [projectId],
    );
    expect(listed).toEqual([{ id: sourceId, is_enabled: false }]);
    expect(await set(true)).toEqual([{ is_enabled: true }]);
  });

  it("doesn't list audio interfaces as cameras", async () => {
    const sourceId = await addCamera();
    await query(
      `update app_public.capture_sources set kind = 'audio' where id = $1`,
      [sourceId],
    );
    expect(
      await member(
        `select c.id from app_public.projects p,
                app_public.projects_cameras(p) c where p.id = $1`,
        [projectId],
      ),
    ).toEqual([]);
  });

  it("renames, and removes while keeping its videos", async () => {
    const sourceId = await addCamera();
    await query(
      `insert into app_private.capture_source_secrets (source_id, secret_hash)
       values ($1, 'hash')`,
      [sourceId],
    );
    const [renamed] = await member(
      `select label from app_public.rename_capture_source($1, '  Front  ')`,
      [sourceId],
    );
    expect(renamed.label).toBe("Front");
    await expect(
      member(`select app_public.rename_capture_source($1, '   ')`, [sourceId]),
    ).rejects.toThrow(/name/);

    await member(`select app_public.remove_capture_source($1)`, [sourceId]);
    const [source] = await query(
      `select is_enabled, removed_at is not null as removed
         from app_public.capture_sources where id = $1`,
      [sourceId],
    );
    expect(source).toEqual({ is_enabled: false, removed: true });
    // Its device is signed out
    expect(
      await query(
        `select 1 from app_private.capture_source_secrets where source_id = $1`,
        [sourceId],
      ),
    ).toHaveLength(0);
    // Gone from the project's list, and can't be turned on
    const cameras = await member(
      `select c.id from app_public.projects p, app_public.projects_cameras(p) c
        where p.id = $1`,
      [projectId],
    );
    expect(cameras).toEqual([]);
    await expect(
      member(`select app_public.set_capture_source_enabled($1, true)`, [
        sourceId,
      ]),
    ).rejects.toThrow(/not found/);
  });

  it("is only for members", async () => {
    const sourceId = await addCamera();
    for (const sql of [
      `select app_public.remove_capture_source($1)`,
      `select app_public.set_capture_source_enabled($1, false)`,
    ]) {
      await expect(as(otherSession, sql, [sourceId])).rejects.toThrow(
        /not found/,
      );
    }
  });
});

describe("camera status", () => {
  it("shows where its latest video is up to", async () => {
    const sourceId = await addCamera();
    const [take] = await query(
      `insert into app_public.capture_takes (organization_id, project_id)
       values ($1, $2) returning id`,
      [orgId, projectId],
    );
    const trackId = randomUUID();
    await query(
      `insert into app_public.capture_tracks
         (id, organization_id, project_id, take_id, source_id, mime_type, started_at)
       values ($1, $2, $3, $4, $5, 'video/webm', now())`,
      [trackId, orgId, projectId, take.id, sourceId],
    );
    const status = async () =>
      (
        await member(
          `select t.id, app_public.capture_tracks_upload_status(t) as status,
                  app_public.capture_tracks_bytes_to_upload(t) as left
             from app_public.capture_sources s,
                  app_public.capture_sources_latest_track(s) t
            where s.id = $1`,
          [sourceId],
        )
      )[0];

    // Synced from another server: nothing to say here
    expect(await status()).toEqual({ id: trackId, status: null, left: null });

    await query(
      `insert into app_private.capture_track_uploads
         (track_id, bytes_recorded, bytes_received) values ($1, 5000, 2000)`,
      [trackId],
    );
    expect(await status()).toMatchObject({ status: "recording", left: "3000" });

    await query(
      `update app_public.capture_tracks set piece_count = 2 where id = $1`,
      [trackId],
    );
    expect((await status()).status).toBe("uploading");

    await query(
      `update app_private.capture_track_uploads set contiguous_pieces = 2
        where track_id = $1`,
      [trackId],
    );
    expect((await status()).status).toBe("processing");

    const [media] = await query(
      `insert into app_public.medias (id, media_name, file_offset, organization_id, is_complete)
       values (gen_random_uuid(), 'x.webm', 0, $1, true) returning id`,
      [orgId],
    );
    await query(
      `insert into app_public.capture_track_versions
         (organization_id, project_id, track_id, media_id, pieces_included, is_complete)
       values ($1, $2, $3, $4, 2, true)`,
      [orgId, projectId, trackId, media.id],
    );
    await query(
      `update app_private.capture_track_uploads set join_status = 'done'
        where track_id = $1`,
      [trackId],
    );
    expect((await status()).status).toBe("done");

    // Someone deleted the video from the library: still done, not saving
    await query(`delete from app_public.medias where id = $1`, [media.id]);
    expect((await status()).status).toBe("done");

    // Closed after going quiet partway: done with what it has
    await query(
      `update app_public.capture_tracks set piece_count = null where id = $1`,
      [trackId],
    );
    expect((await status()).status).toBe("recording");
    await query(
      `update app_private.capture_track_uploads set pieces_deleted_at = now()
        where track_id = $1`,
      [trackId],
    );
    expect((await status()).status).toBe("done");
  });

  it("is hidden from other organizations", async () => {
    await addCamera();
    const rows = await as(
      otherSession,
      `select id from app_public.capture_sources where project_id = $1`,
      [projectId],
    );
    expect(rows).toEqual([]);
  });
});
