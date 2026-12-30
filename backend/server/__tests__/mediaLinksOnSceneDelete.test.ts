import { media } from "@repo/backend-shared";
import { uuidFromMediaId, uuidFromPluginIdOrUUID } from "@repo/lib";
import express from "express";
import { Pool } from "pg";
import { typeidUnboxed } from "typeid-js";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import * as Y from "yjs";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import { withPgClientFromPool } from "../src/utils/withPgClientFromPool";

/**
 * Deleting a scene keeps a file another scene still shows, even when that
 * scene was never linked to it
 */

const ORG_SLUG = "testmedialinksscenedelete";

let pool: Pool;
let app: express.Express;
let projectId: string;
let mediaUUID: string;
let mediaName: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  app = express();
  app.set("rootPgPool", pool);
  app.set(
    "mediaHandler",
    new media[process.env.STORAGE_TYPE as "file" | "s3"].mediaHandler(
      withPgClientFromPool(pool),
    ),
  );
});

beforeEach(async () => {
  const [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name) values ($1, 'Scenes') returning id`,
    [ORG_SLUG],
  );
  [{ id: projectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'sunday', 'Sunday') returning id`,
    [orgId],
  );
  const mediaId = typeidUnboxed("media");
  mediaUUID = uuidFromMediaId(mediaId);
  mediaName = `${mediaId}.png`;
  await query(
    `insert into app_public.medias (id, media_name, file_offset, organization_id, is_complete)
     values ($1, $2, 0, $3, true)`,
    [mediaUUID, mediaName, orgId],
  );
});

afterEach(async () => {
  await query(
    `delete from graphile_worker._private_jobs j
      using graphile_worker._private_tasks t
      where t.id = j.task_id and t.identifier = 'medias__delete'
        and j.payload->>'id' = $1`,
    [mediaUUID],
  );
  await query(`delete from app_public.organizations where slug = $1`, [
    ORG_SLUG,
  ]);
});

/** What's left once scene A is deleted: scene B, showing the file */
const docWithSceneB = (pluginB: string) => {
  const doc = new Y.Doc();
  const data = new Y.Map();
  doc.getMap().set("data", data);
  const scene = new Y.Map();
  const children = new Y.Map();
  const plugin = new Y.Map();
  data.set(typeidUnboxed("scene"), scene);
  scene.set("type", "scene");
  scene.set("children", children);
  children.set(pluginB, plugin);
  plugin.set("plugin", "slides");
  plugin.set("pluginData", { src: mediaName });
  return doc;
};

it("links the other scene before unlinking the deleted one", async () => {
  const pluginA = typeidUnboxed("plugin");
  const pluginB = typeidUnboxed("plugin");
  await query(
    `insert into app_public.project_medias (project_id, media_id, plugin_id)
     values ($1, $2, $3)`,
    [projectId, mediaUUID, uuidFromPluginIdOrUUID(pluginA)],
  );

  const { unlinkDeletedPlugin } = await import(
    "../src/middleware/installHocuspocus"
  );
  await unlinkDeletedPlugin(app, projectId, docWithSceneB(pluginB), pluginA);

  expect(
    await query(
      `select plugin_id from app_public.project_medias where media_id = $1`,
      [mediaUUID],
    ),
  ).toEqual([{ plugin_id: uuidFromPluginIdOrUUID(pluginB) }]);
  expect(
    await query(
      `select 1 from graphile_worker._private_jobs j
         join graphile_worker._private_tasks t on t.id = j.task_id
        where t.identifier = 'medias__delete' and j.payload->>'id' = $1`,
      [mediaUUID],
    ),
  ).toEqual([]);
});
