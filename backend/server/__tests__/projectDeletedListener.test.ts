import { PROJECT_DELETED_MESSAGE } from "@repo/lib";
import express from "express";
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
import { hocuspocus } from "../src/hocuspocusInstance";

/** A deleted project's open editors are told, then disconnected */

const ORG_PREFIX = "testprojdeletedlistener";

let pool: Pool;
let shutdownActions: (() => unknown)[];
let projectId: string;
let otherProjectId: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

const openDocument = (id: string) => {
  const document = { broadcastStateless: vi.fn() };
  hocuspocus.documents.set(id, document as any);
  return document;
};

beforeAll(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  shutdownActions = [];
  const app = express();
  app.set("rootPgPool", pool);
  app.set("shutdownActions", shutdownActions);
  const { listenForDeletedProjects } = await import(
    "../src/middleware/installHocuspocus"
  );
  await listenForDeletedProjects(app);
});

afterAll(async () => {
  for (const action of shutdownActions) await action();
});

beforeEach(async () => {
  const [{ id: orgId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'Listener') returning id`,
    [`${ORG_PREFIX}-${Date.now()}`],
  );
  [{ id: projectId }, { id: otherProjectId }] = await query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'a', 'A'), ($1, 'b', 'B') returning id`,
    [orgId],
  );
});

afterEach(async () => {
  hocuspocus.documents.clear();
  vi.restoreAllMocks();
  await query(`delete from app_public.organizations where slug like $1`, [
    `${ORG_PREFIX}-%`,
  ]);
});

describe("deleting a project someone has open", () => {
  it("tells them, then disconnects them", async () => {
    const close = vi.spyOn(hocuspocus, "closeConnections");
    const deleted = openDocument(projectId);
    const other = openDocument(otherProjectId);

    await query(`delete from app_public.projects where id = $1`, [projectId]);

    await vi.waitFor(() => expect(close).toHaveBeenCalledWith(projectId));
    expect(deleted.broadcastStateless).toHaveBeenCalledWith(
      JSON.stringify({ type: PROJECT_DELETED_MESSAGE }),
    );
    expect(other.broadcastStateless).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("does nothing when it isn't open", async () => {
    const close = vi.spyOn(hocuspocus, "closeConnections");
    await query(`delete from app_public.projects where id = $1`, [projectId]);
    // A delete of something open, after, shows the first was handled by now
    openDocument(otherProjectId);
    await query(`delete from app_public.projects where id = $1`, [
      otherProjectId,
    ]);
    await vi.waitFor(() => expect(close).toHaveBeenCalledWith(otherProjectId));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
