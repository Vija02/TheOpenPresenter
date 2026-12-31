import { uuidFromMediaId } from "@repo/lib";
import { Pool } from "pg";
import { typeidUnboxed } from "typeid-js";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import { getFileIdsToDeleteFromID } from "../../backend-shared/src/media/dependencyRemove";
import { WithPgClient } from "../../backend-shared/src/types";

/**
 * A file a recording shows is claimed as the recording is written. Deleting
 * it hides it instead, and it goes once nothing claims it.
 */

const ORG_SLUG = "testrecmediaclaims";
const OTHER_ORG_SLUG = "testrecmediaclaims-other";
const USERNAME = "testuser_recmediaclaims";

let pool: Pool;
let orgId: string;
let otherOrgId: string;
let projectId: string;

const withPgClient: WithPgClient = async (callback) => {
  const client = await pool.connect();
  try {
    return await callback(client);
  } finally {
    client.release();
  }
};

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const addMedia = async (
  organizationId: string,
  { userUploaded = false } = {},
) => {
  const mediaId = typeidUnboxed("media");
  const uuid = uuidFromMediaId(mediaId);
  const name = `${mediaId}.png`;
  await query(
    `insert into app_public.medias
       (id, media_name, file_offset, organization_id, is_complete, is_user_uploaded)
     values ($1, $2, 0, $3, true, $4)`,
    [uuid, name, organizationId, userUploaded],
  );
  return { mediaId, uuid, name };
};

const dependsOn = (child: string, parent: string) =>
  query(
    `insert into app_public.media_dependencies (parent_media_id, child_media_id)
     values ($1, $2)`,
    [parent, child],
  );

/** A Yjs update that puts these names in a plugin's data */
const updateShowing = (...names: string[]) => {
  const doc = new Y.Doc();
  const pluginData = new Y.Map();
  doc.getMap().set("data", pluginData);
  names.forEach((name, i) => pluginData.set(`slide${i}`, { src: name }));
  return Buffer.from(Y.encodeStateAsUpdate(doc));
};

// Through a CTE, the way the recorder writes them
const recordUpdate = (update: Buffer) =>
  query(
    `with inserted as (
       insert into app_private.project_document_updates
         (project_id, created_at, source, update)
       values ($1, now(), 'connection', $2)
       returning id
     )
     select max(id) from inserted`,
    [projectId, update],
  );

const recordCheckpoint = (state: Buffer) =>
  query(
    `insert into app_private.project_document_checkpoints
       (project_id, created_at, reason, state, state_hash)
     values ($1, now(), 'load', $2, md5($2::bytea))`,
    [projectId, state],
  );

/** Really deletes, past the trigger that only hides projects */
const purgeProjects = async (where: string, params: unknown[]) => {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.purge_projects', 'on', true)");
    await client.query(
      `delete from app_public.projects where ${where}`,
      params,
    );
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
};

const claims = async () =>
  (
    await query(
      `select media_id from app_private.recording_medias where project_id = $1`,
      [projectId],
    )
  ).map((r) => r.media_id as string);

const deletedAt = async (uuid: string) =>
  (
    await query(`select deleted_at from app_public.medias where id = $1`, [
      uuid,
    ])
  )
    .map((r) => r.deleted_at)
    .at(0);

const deleteJobsFor = (uuid: string) =>
  query(
    `select j.payload from graphile_worker._private_jobs j
       join graphile_worker._private_tasks t on t.id = j.task_id
      where t.identifier = 'medias__delete' and j.payload->>'id' = $1`,
    [uuid],
  );

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name) values ($1, 'Claims') returning id`,
    [ORG_SLUG],
  );
  [{ id: otherOrgId }] = await query(
    `insert into app_public.organizations (slug, name) values ($1, 'Other') returning id`,
    [OTHER_ORG_SLUG],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'sunday', 'Sunday') returning id`,
    [orgId],
  );
});

afterEach(async () => {
  // Projects first, so the jobs their release queues are still findable
  await purgeProjects(
    `organization_id in (
       select id from app_public.organizations where slug = any($1))`,
    [[ORG_SLUG, OTHER_ORG_SLUG]],
  );
  await query(
    `delete from graphile_worker._private_jobs j
      using graphile_worker._private_tasks t
      where t.id = j.task_id and t.identifier = 'medias__delete'
        and j.payload->>'id' in (
          select id::text from app_public.medias where organization_id in (
            select id from app_public.organizations where slug = any($1)))`,
    [[ORG_SLUG, OTHER_ORG_SLUG]],
  );
  await query(`delete from app_public.organizations where slug = any($1)`, [
    [ORG_SLUG, OTHER_ORG_SLUG],
  ]);
  await query(`delete from app_public.users where username = $1`, [USERNAME]);
});

describe("claiming", () => {
  it("claims files a recorded change shows, from its organization only", async () => {
    const own = await addMedia(orgId);
    const foreign = await addMedia(otherOrgId);
    await recordUpdate(
      updateShowing(own.name, foreign.name, `${typeidUnboxed("media")}.png`),
    );
    expect(await claims()).toEqual([own.uuid]);
  });

  it("claims files a checkpoint shows", async () => {
    const own = await addMedia(orgId);
    await recordCheckpoint(updateShowing(own.name));
    expect(await claims()).toEqual([own.uuid]);
  });

  it("claims nothing from a change without files", async () => {
    await recordUpdate(updateShowing());
    expect(await claims()).toEqual([]);
  });
});

describe("deleting a claimed file", () => {
  const toDelete = (name: string) =>
    getFileIdsToDeleteFromID(withPgClient, name);

  it("hides it and what was made from it", async () => {
    const video = await addMedia(orgId);
    const stream = await addMedia(orgId);
    await dependsOn(stream.uuid, video.uuid);
    await recordUpdate(updateShowing(video.name));

    expect(await toDelete(video.name)).toEqual([]);
    expect(await deletedAt(video.uuid)).toBeInstanceOf(Date);
    expect(await deletedAt(stream.uuid)).toBeInstanceOf(Date);
  });

  it("deletes the rest of the tree", async () => {
    const parent = await addMedia(orgId);
    const shown = await addMedia(orgId);
    const other = await addMedia(orgId);
    await dependsOn(shown.uuid, parent.uuid);
    await dependsOn(other.uuid, parent.uuid);
    await recordUpdate(updateShowing(shown.name));

    expect((await toDelete(parent.name)).sort()).toEqual(
      [parent.name, other.name].sort(),
    );
    expect(await deletedAt(shown.uuid)).toBeInstanceOf(Date);
  });

  it("deletes an unclaimed file as before", async () => {
    const file = await addMedia(orgId);
    expect(await toDelete(file.name)).toEqual([file.name]);
    expect(await deletedAt(file.uuid)).toBeNull();
  });

  it("hides it from members", async () => {
    const file = await addMedia(orgId, { userUploaded: true });
    await recordUpdate(updateShowing(file.name));
    await toDelete(file.name);

    const [user] = await query(
      `select * from app_private.really_create_user(
         username := $1, email := 'recmediaclaims@b.c', email_is_verified := true,
         name := 'Member', avatar_url := null, password := 'aaaaaaaaaaaa')`,
      [USERNAME],
    );
    await query(
      `insert into app_public.organization_memberships (organization_id, user_id)
       values ($1, $2)`,
      [orgId, user.id],
    );
    const [session] = await query(
      `insert into app_private.sessions (user_id) values ($1) returning uuid`,
      [user.id],
    );

    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(
        `select set_config('role', $1, true),
                set_config('jwt.claims.session_id', $2, true)`,
        [process.env.DATABASE_VISITOR, session.uuid],
      );
      const { rows } = await client.query(
        `select id from app_public.medias where organization_id = $1`,
        [orgId],
      );
      expect(rows).toEqual([]);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});

describe("releasing", () => {
  it("deletes a hidden file once its project is gone", async () => {
    const libraryFile = await addMedia(orgId, { userUploaded: true });
    const systemFile = await addMedia(orgId);
    await recordUpdate(updateShowing(libraryFile.name, systemFile.name));
    await getFileIdsToDeleteFromID(withPgClient, libraryFile.name);
    await getFileIdsToDeleteFromID(withPgClient, systemFile.name);

    await purgeProjects("id = $1", [projectId]);

    expect(await deleteJobsFor(libraryFile.uuid)).toEqual([
      { payload: { id: libraryFile.uuid, onlyIfUnlinked: false } },
    ]);
    expect(await deleteJobsFor(systemFile.uuid)).toEqual([
      { payload: { id: systemFile.uuid, onlyIfUnlinked: true } },
    ]);
  });

  it("keeps claims while the project is only deleted", async () => {
    const file = await addMedia(orgId);
    await recordUpdate(updateShowing(file.name));

    await query(`delete from app_public.projects where id = $1`, [projectId]);
    expect(await claims()).toEqual([file.uuid]);
  });

  it("leaves a file nobody deleted", async () => {
    const file = await addMedia(orgId, { userUploaded: true });
    await recordUpdate(updateShowing(file.name));

    await purgeProjects("id = $1", [projectId]);
    expect(await deleteJobsFor(file.uuid)).toEqual([]);
  });
});

describe("recordings__claim_media", () => {
  it("claims files from recordings made before claims", async () => {
    const inUpdate = await addMedia(orgId);
    const inCheckpoint = await addMedia(orgId);
    await recordUpdate(updateShowing(inUpdate.name));
    await recordCheckpoint(updateShowing(inCheckpoint.name));
    await query(
      `delete from app_private.recording_medias where project_id = $1`,
      [projectId],
    );

    const task = (await import("../src/tasks/recordings__claim_media")).default;
    await task({}, { withPgClient } as any);
    expect((await claims()).sort()).toEqual(
      [inUpdate.uuid, inCheckpoint.uuid].sort(),
    );
  });
});
