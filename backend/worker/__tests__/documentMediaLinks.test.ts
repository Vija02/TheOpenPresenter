import { uuidFromMediaId, uuidFromPluginIdOrUUID } from "@repo/lib";
import { Pool } from "pg";
import { typeidUnboxed } from "typeid-js";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as Y from "yjs";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import {
  findPluginMedia,
  linkDocumentMedia,
} from "../../backend-shared/src/media/documentMedia";
import { WithPgClient } from "../../backend-shared/src/types";

/**
 * Projects link the files their documents use, per plugin, and a file only
 * goes once nothing links it, an hour later.
 */

const ORG_SLUG = "testdocmedialinks";
const OTHER_ORG_SLUG = "testdocmedialinks-other";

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
  await query(
    `insert into app_public.medias
       (id, media_name, file_offset, organization_id, is_complete, is_user_uploaded)
     values ($1, $2, 0, $3, true, $4)`,
    [uuidFromMediaId(mediaId), `${mediaId}.png`, organizationId, userUploaded],
  );
  return { mediaId, uuid: uuidFromMediaId(mediaId) };
};

/** A document with one scene per entry, each holding one plugin */
const makeDoc = (
  scenes: { pluginId: string; pluginData: unknown; rendererData?: unknown }[],
) => {
  const doc = new Y.Doc();
  const state = doc.getMap();
  const data = new Y.Map();
  const renderer = new Y.Map();
  const renderData = new Y.Map();
  const rendererScenes = new Y.Map();
  state.set("data", data);
  state.set("renderer", renderer);
  renderer.set("1", renderData);
  renderData.set("children", rendererScenes);

  scenes.forEach(({ pluginId, pluginData, rendererData }, i) => {
    const sceneId = typeidUnboxed("scene");
    const scene = new Y.Map();
    const children = new Y.Map();
    const plugin = new Y.Map();
    data.set(sceneId, scene);
    scene.set("type", "scene");
    scene.set("order", i);
    scene.set("children", children);
    children.set(pluginId, plugin);
    plugin.set("plugin", "slides");
    plugin.set("pluginData", pluginData);
    if (rendererData !== undefined) {
      const plugins = new Y.Map();
      rendererScenes.set(sceneId, plugins);
      plugins.set(pluginId, rendererData);
    }
  });
  return doc;
};

const linksOf = (mediaUUID: string) =>
  query(
    `select project_id, plugin_id from app_public.project_medias
      where media_id = $1 order by plugin_id`,
    [mediaUUID],
  );

const deleteJobsFor = (mediaUUID: string) =>
  query(
    `select j.run_at, j.key, j.payload from graphile_worker._private_jobs j
       join graphile_worker._private_tasks t on t.id = j.task_id
      where t.identifier = 'medias__delete' and j.payload->>'id' = $1`,
    [mediaUUID],
  );

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name) values ($1, 'Media') returning id`,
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
  await query(
    `delete from graphile_worker._private_jobs j
      using graphile_worker._private_tasks t
      where t.id = j.task_id
        and t.identifier = 'medias__delete'
        and j.payload->>'id' in (
          select id::text from app_public.medias
          where organization_id in (
            select id from app_public.organizations where slug = any($1)
          )
        )`,
    [[ORG_SLUG, OTHER_ORG_SLUG]],
  );
  await query(`delete from app_public.organizations where slug = any($1)`, [
    [ORG_SLUG, OTHER_ORG_SLUG],
  ]);
});

describe("findPluginMedia", () => {
  it("finds files in scene and renderer data, per plugin", () => {
    const a = typeidUnboxed("plugin");
    const b = typeidUnboxed("plugin");
    const image = typeidUnboxed("media");
    const video = typeidUnboxed("media");
    const doc = makeDoc([
      {
        pluginId: a,
        pluginData: { slides: [{ src: `${image}.png` }] },
        rendererData: { playing: { mediaId: video, extension: "mp4" } },
      },
      { pluginId: b, pluginData: { url: `/media/data/${image}.png` } },
    ]);

    const found = findPluginMedia(doc).map(
      (x) => `${x.pluginId}:${x.mediaUUID}`,
    );
    expect(found.sort()).toEqual(
      [
        `${uuidFromPluginIdOrUUID(a)}:${uuidFromMediaId(image)}`,
        `${uuidFromPluginIdOrUUID(a)}:${uuidFromMediaId(video)}`,
        `${uuidFromPluginIdOrUUID(b)}:${uuidFromMediaId(image)}`,
      ].sort(),
    );
  });

  it("ignores ids that are part of a longer word", () => {
    const image = typeidUnboxed("media");
    const doc = makeDoc([
      {
        pluginId: typeidUnboxed("plugin"),
        pluginData: { a: `x${image}`, b: `${image}0`, c: `old_${image}` },
      },
    ]);
    expect(findPluginMedia(doc)).toEqual([]);
  });

  it("finds nothing in an empty document", () => {
    expect(findPluginMedia(new Y.Doc())).toEqual([]);
  });
});

describe("linkDocumentMedia", () => {
  it("links each plugin to its organization's files only", async () => {
    const a = typeidUnboxed("plugin");
    const b = typeidUnboxed("plugin");
    const shared = await addMedia(orgId);
    const foreign = await addMedia(otherOrgId);
    const missing = typeidUnboxed("media");
    const doc = makeDoc([
      { pluginId: a, pluginData: { src: `${shared.mediaId}.png` } },
      {
        pluginId: b,
        pluginData: {
          src: `${shared.mediaId}.png`,
          other: `${foreign.mediaId}.png`,
          gone: `${missing}.png`,
        },
      },
    ]);

    expect(await linkDocumentMedia(withPgClient, projectId, doc)).toBe(2);
    expect(await linksOf(shared.uuid)).toEqual(
      [uuidFromPluginIdOrUUID(a), uuidFromPluginIdOrUUID(b)]
        .sort()
        .map((plugin_id) => ({ project_id: projectId, plugin_id })),
    );
    expect(await linksOf(foreign.uuid)).toEqual([]);

    // Saving again adds nothing
    expect(await linkDocumentMedia(withPgClient, projectId, doc)).toBe(0);
  });

  it("links deleted projects too", async () => {
    const pluginId = typeidUnboxed("plugin");
    const file = await addMedia(orgId);
    await query(
      `update app_public.projects set deleted_at = now() where id = $1`,
      [projectId],
    );

    await linkDocumentMedia(
      withPgClient,
      projectId,
      makeDoc([{ pluginId, pluginData: { src: `${file.mediaId}.png` } }]),
    );
    expect(await linksOf(file.uuid)).toHaveLength(1);
  });
});

describe("unused file cleanup", () => {
  const link = (mediaUUID: string, pluginId: string) =>
    query(
      `insert into app_public.project_medias (project_id, media_id, plugin_id)
       values ($1, $2, $3)`,
      [projectId, mediaUUID, pluginId],
    );
  const unlink = (pluginId: string) =>
    query(`delete from app_public.project_medias where plugin_id = $1`, [
      pluginId,
    ]);
  const a = "a1000000-0000-4000-8000-000000000001";
  const b = "a1000000-0000-4000-8000-000000000002";

  it("keeps a file another scene still links", async () => {
    const file = await addMedia(orgId);
    await link(file.uuid, a);
    await link(file.uuid, b);

    await unlink(a);
    expect(await deleteJobsFor(file.uuid)).toEqual([]);
  });

  it("deletes a file an hour after its last link, if still unlinked", async () => {
    const file = await addMedia(orgId);
    await link(file.uuid, a);

    await unlink(a);
    const [job] = await deleteJobsFor(file.uuid);
    expect(job.payload).toEqual({ id: file.uuid, onlyIfUnlinked: true });
    expect(job.key).toBe(`medias__delete_unlinked:${file.uuid}`);
    const minutes = (new Date(job.run_at).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(55);
  });

  it("never deletes a library upload", async () => {
    const file = await addMedia(orgId, { userUploaded: true });
    await link(file.uuid, a);

    await unlink(a);
    expect(await deleteJobsFor(file.uuid)).toEqual([]);
  });

  describe("the delete job", () => {
    const runDelete = async (payload: object) => {
      const { media } = await import("@repo/backend-shared");
      const Handler =
        media[process.env.STORAGE_TYPE as "file" | "s3"].mediaHandler;
      const deleteMedia = vi
        .spyOn(Handler.prototype, "deleteMedia")
        .mockResolvedValue();
      const task = (await import("../src/tasks/medias__delete")).default;
      await task(payload, { withPgClient } as any);
      const calls = deleteMedia.mock.calls.map(([name]) => name);
      deleteMedia.mockRestore();
      return calls;
    };

    it("skips a file linked again since", async () => {
      const file = await addMedia(orgId);
      await link(file.uuid, b);
      expect(await runDelete({ id: file.uuid, onlyIfUnlinked: true })).toEqual(
        [],
      );
    });

    it("deletes a file still unlinked", async () => {
      const file = await addMedia(orgId);
      expect(await runDelete({ id: file.uuid, onlyIfUnlinked: true })).toEqual([
        `${file.mediaId}.png`,
      ]);
    });
  });
});

describe("projects__link_document_media", () => {
  it("links every saved project's files, deleted ones included", async () => {
    const pluginId = typeidUnboxed("plugin");
    const file = await addMedia(orgId);
    const doc = makeDoc([
      { pluginId, pluginData: { src: `${file.mediaId}.png` } },
    ]);
    await query(
      `update app_public.projects set document = $1, deleted_at = now() where id = $2`,
      [Buffer.from(Y.encodeStateAsUpdate(doc)), projectId],
    );

    const task = (await import("../src/tasks/projects__link_document_media"))
      .default;
    await task({}, { withPgClient } as any);
    expect(await linksOf(file.uuid)).toEqual([
      { project_id: projectId, plugin_id: uuidFromPluginIdOrUUID(pluginId) },
    ]);
  });
});
