import { Pool } from "pg";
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
import task from "../src/tasks/upgrade__v1_3_slides_html_media";

const stored = vi.hoisted(() => ({
  files: new Map<string, string>(),
  attached: [] as [string, string, string][],
  dependencies: [] as [string, string][],
}));

vi.mock("@repo/backend-shared", async (importOriginal) => {
  const actual = await importOriginal<any>();
  let counter = 0;
  class FakeMediaHandler {
    async uploadMedia({ file, fileExtension }: any) {
      const chunks: Buffer[] = [];
      for await (const chunk of file()) chunks.push(Buffer.from(chunk));
      const mediaId = `media-${++counter}`;
      const fileName = `${mediaId}.${fileExtension}`;
      stored.files.set(fileName, Buffer.concat(chunks).toString("utf8"));
      return { mediaId, fileExtension, fileName };
    }
    async attachToProject(
      mediaId: string,
      projectId: string,
      pluginId: string,
    ) {
      stored.attached.push([mediaId, projectId, pluginId]);
    }
    async createDependency(parent: string, child: string) {
      stored.dependencies.push([parent, child]);
    }
  }
  const fake = { mediaHandler: FakeMediaHandler };
  return { ...actual, media: { ...actual.media, file: fake, s3: fake } };
});

const ORG_PREFIX = "testslideshtmlmedia";

let pool: Pool;
let orgId: string;

const addJob = vi.fn();

const run = (payload: Record<string, unknown> = {}) =>
  task(payload, {
    withPgClient: async (callback: any) => {
      const client = await pool.connect();
      try {
        return await callback(client);
      } finally {
        client.release();
      }
    },
    addJob,
    logger: { info: () => {}, error: () => {} },
  } as any);

/** A project with one slides scene holding the given imports */
const documentWith = (imports: Record<string, Record<string, unknown>>) => {
  const doc = new Y.Doc();
  const data = new Y.Map();
  doc.getMap().set("data", data);
  const scene = new Y.Map();
  data.set("scene-1", scene);
  scene.set("type", "scene");
  const children = new Y.Map();
  scene.set("children", children);
  const plugin = new Y.Map();
  children.set("plugin-1", plugin);
  plugin.set("plugin", "slides");
  const pluginData = new Y.Map();
  plugin.set("pluginData", pluginData);
  const importsMap = new Y.Map();
  pluginData.set("imports", importsMap);
  for (const [id, fields] of Object.entries(imports)) {
    const entry = new Y.Map();
    importsMap.set(id, entry);
    for (const [k, v] of Object.entries(fields)) entry.set(k, v);
  }
  return Buffer.from(Y.encodeStateAsUpdate(doc));
};

const importsOf = async (projectId: string) => {
  const {
    rows: [row],
  } = await pool.query(
    `select document from app_public.projects where id = $1`,
    [projectId],
  );
  const doc = new Y.Doc();
  Y.applyUpdate(doc, row.document);
  const data = doc.getMap().get("data") as Y.Map<any>;
  return data
    .get("scene-1")
    .get("children")
    .get("plugin-1")
    .get("pluginData")
    .get("imports")
    .toJSON() as Record<string, Record<string, unknown>>;
};

const addProject = async (
  slug: string,
  document: Buffer,
  cloudConnectionId: string | null = null,
) =>
  (
    await pool.query(
      `insert into app_public.projects
         (organization_id, slug, name, document, cloud_connection_id,
          cloud_project_id)
       values ($1, $2, $3, $4, $5::uuid,
               case when $5::uuid is not null then gen_random_uuid() end)
       returning id`,
      [orgId, slug, slug, document, cloudConnectionId],
    )
  ).rows[0].id as string;

beforeAll(() => {
  pool = poolFromUrl(TEST_DATABASE_URL);
});

beforeEach(async () => {
  addJob.mockClear();
  stored.files.clear();
  stored.attached.length = 0;
  stored.dependencies.length = 0;
  [{ id: orgId }] = (
    await pool.query(
      `insert into app_public.organizations (slug, name)
       values ($1, 'Slides HTML') returning id`,
      [`${ORG_PREFIX}-${Date.now()}`],
    )
  ).rows;
});

afterEach(async () => {
  await pool.query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
});

describe("upgrade__v1_3_slides_html_media", () => {
  it("moves the HTML into a media file under the import's PDF", async () => {
    const projectId = await addProject(
      "deck",
      documentWith({
        a: {
          type: "googleslides",
          html: "<p>a</p>",
          pdfMediaName: "pdf-a.pdf",
        },
        done: { type: "googleslides", htmlMediaName: "x.txt" },
        p: { type: "pdf", pdfMediaName: "pdf-p.pdf" },
      }),
    );

    const updatedAt = () =>
      pool
        .query(`select updated_at from app_public.projects where id = $1`, [
          projectId,
        ])
        .then(({ rows }) => (rows[0].updated_at as Date).toISOString());
    const before = await updatedAt();

    await run();

    const imports = await importsOf(projectId);
    expect(imports.a!.html).toBeUndefined();
    const mediaName = imports.a!.htmlMediaName as string;
    expect(stored.files.get(mediaName)).toBe("<p>a</p>");
    expect(mediaName.endsWith(".txt")).toBe(true);
    expect(stored.attached).toEqual([["media-1", projectId, "plugin-1"]]);
    expect(stored.dependencies).toEqual([["pdf-a.pdf", "media-1"]]);
    expect(imports.done).toEqual({
      type: "googleslides",
      htmlMediaName: "x.txt",
    });

    // Not an edit: last edited stays
    expect(await updatedAt()).toBe(before);

    // Checks again later, for projects an open server saved back over
    expect(addJob).toHaveBeenCalledWith(
      "upgrade__v1_3_slides_html_media",
      { run: 2 },
      expect.objectContaining({ jobKey: "upgrade__v1_3_slides_html_media" }),
    );

    // Running again finds nothing left to move, and stops checking
    addJob.mockClear();
    await run({ run: 2 });
    expect(stored.files.size).toBe(1);
    expect(addJob).not.toHaveBeenCalled();
  });

  it("leaves projects linked to the cloud to the cloud", async () => {
    const {
      rows: [{ id: connectionId }],
    } = await pool.query(
      `insert into app_public.cloud_connections
         (organization_id, host, session_cookie, session_cookie_expiry,
          target_organization_slug)
       values ($1, 'http://cloud.test', 'session=test',
               now() + interval '1 day', 'cloudorg')
       returning id`,
      [orgId],
    );
    const projectId = await addProject(
      "linked",
      documentWith({ a: { type: "googleslides", html: "<p>a</p>" } }),
      connectionId,
    );

    await run();

    expect((await importsOf(projectId)).a!.html).toBe("<p>a</p>");
    expect(stored.files.size).toBe(0);
  });
});
