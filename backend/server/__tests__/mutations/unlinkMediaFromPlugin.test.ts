import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "vitest";

import {
  asRoot,
  createUserAndLogIn,
  deleteTestUsers,
  poolFromUrl,
  runGraphQLQuery,
  setup,
  teardown,
} from "../helpers";

/** Only someone who can open the project can remove its file links */

const ORG_SLUG = "testunlinkmedia";
const PLUGIN_ID = "c1000000-0000-4000-8000-000000000001";
const MUTATION = `mutation($input: UnlinkMediaFromPluginInput!) {
  unlinkMediaFromPlugin(input: $input) { success }
}`;

let projectId: string;
let mediaId: string;
let orgId: string;

const pool = () => poolFromUrl(process.env.TEST_DATABASE_URL!);

beforeAll(setup);
afterAll(teardown);

beforeEach(async () => {
  await deleteTestUsers();
  ({
    rows: [{ id: orgId }],
  } = await pool().query(
    `insert into app_public.organizations (slug, name) values ($1, 'Unlink') returning id`,
    [ORG_SLUG],
  ));
  ({
    rows: [{ id: projectId }],
  } = await pool().query(
    `insert into app_public.projects (organization_id, slug, name)
     values ($1, 'sunday', 'Sunday') returning id`,
    [orgId],
  ));
  ({
    rows: [{ id: mediaId }],
  } = await pool().query(
    `insert into app_public.medias (id, media_name, file_offset, organization_id, is_complete)
     values (gen_random_uuid(), 'x.png', 0, $1, true) returning id`,
    [orgId],
  ));
  await pool().query(
    `insert into app_public.project_medias (project_id, media_id, plugin_id)
     values ($1, $2, $3)`,
    [projectId, mediaId, PLUGIN_ID],
  );
});

afterEach(async () => {
  await pool().query(`delete from app_public.organizations where slug = $1`, [
    ORG_SLUG,
  ]);
  await deleteTestUsers();
});

const unlinkAs = async (sessionId: string) => {
  let links: number | undefined;
  await runGraphQLQuery(
    MUTATION,
    { input: { pluginId: PLUGIN_ID, projectId } },
    { user: { session_id: sessionId } },
    async (json, { pgClient }) => {
      expect(json.errors).toBeFalsy();
      links = await asRoot(pgClient, async (client) => {
        const { rows } = await client.query(
          `select 1 from app_public.project_medias where plugin_id = $1`,
          [PLUGIN_ID],
        );
        return rows.length;
      });
    },
  );
  return links;
};

test("a member removes the links", async () => {
  const { user, session } = await createUserAndLogIn();
  await pool().query(
    `insert into app_public.organization_memberships (organization_id, user_id)
     values ($1, $2)`,
    [orgId, user.id],
  );
  expect(await unlinkAs(session.uuid)).toBe(0);
});

test("someone outside the organization removes nothing", async () => {
  const { session } = await createUserAndLogIn();
  expect(await unlinkAs(session.uuid)).toBe(1);
});
