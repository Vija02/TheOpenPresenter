import {
  ServerPluginApi,
  createPluginDb,
  runPluginMigrations,
} from "@repo/base-plugin/server";
import path from "path";
import { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { claimUploadSlot } from "../../../plugins/slides/src/uploadLink/claimUploadSlot";
import {
  findLinkByToken,
  isUploadLinkStillUsable,
} from "../../../plugins/slides/src/uploadLink/db";
import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";

/** A slide upload link stops working while its project is deleted */

const ORG_SLUG = "testuploadlinkdeleted";
const TOKEN = "testuploadlinkdeleted-token";

let pool: Pool;
let api: ServerPluginApi;
let projectId: string;
let linkId: string;

beforeAll(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  await runPluginMigrations(pool, [
    {
      pluginName: "slides",
      migrationsPath: path.join(
        __dirname,
        "../../../plugins/slides/migrations",
      ),
    },
  ]);
  api = {
    getDangerousRootPluginDb: (name: string) => createPluginDb(pool, name),
  } as unknown as ServerPluginApi;
});

beforeEach(async () => {
  const {
    rows: [org],
  } = await pool.query(
    `insert into app_public.organizations (slug, name) values ($1, 'Upload') returning id`,
    [ORG_SLUG],
  );
  ({
    rows: [{ id: projectId }],
  } = await pool.query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'sunday', 'Sunday') returning id`,
    [org.id],
  ));
  ({
    rows: [{ id: linkId }],
  } = await pool.query(
    `insert into plugin_slides.upload_link
       (organization_id, project_id, scene_id, plugin_id, token)
     values ($1, $2, 'scene', 'plugin', $3) returning id`,
    [org.id, projectId, TOKEN],
  ));
});

afterEach(async () => {
  await pool.query(`delete from app_public.organizations where slug = $1`, [
    ORG_SLUG,
  ]);
});

const setDeleted = (deleted: boolean) =>
  pool.query(
    `update app_public.projects set deleted_at = ${deleted ? "now()" : "null"} where id = $1`,
    [projectId],
  );

const claim = () =>
  claimUploadSlot(api, {
    token: TOKEN,
    mediaId: null,
    originalName: "slides.pdf",
    uploaderName: null,
  });

describe("an upload link", () => {
  it("works while its project is there", async () => {
    expect(await findLinkByToken(api, TOKEN)).toMatchObject({ id: linkId });
    expect(await isUploadLinkStillUsable(api, linkId)).toBe(true);
    expect(await claim()).toMatchObject({ ok: true });
  });

  it("stops working once its project is deleted", async () => {
    await setDeleted(true);
    expect(await findLinkByToken(api, TOKEN)).toBeNull();
    expect(await isUploadLinkStillUsable(api, linkId)).toBe(false);
    expect(await claim()).toMatchObject({ ok: false });
  });

  it("works again if the project comes back", async () => {
    await setDeleted(true);
    await setDeleted(false);
    expect(await findLinkByToken(api, TOKEN)).toMatchObject({ id: linkId });
  });
});
