import {
  YjsState,
  getProvider,
  isAIConfigured,
  toProfiles,
} from "@repo/base-plugin/server";
import { OrganizationType } from "@repo/graphql";
import { uuidFromMediaId } from "@repo/lib";
import { json, urlencoded } from "body-parser";
import { Express, Request, RequestHandler, Response } from "express";
import { Readable } from "node:stream";
import { Pool, PoolClient } from "pg";
import { typeidUnboxed } from "typeid-js";
import { proxy } from "valtio";
import { bind } from "valtio-yjs";
import * as Y from "yjs";

import { hocuspocus } from "../hocuspocusInstance";
import { serverPluginApi } from "../pluginManager";
import {
  DEFAULT_MOCK_HOST_CONFIG,
  clearAllActiveDevices,
  getMockHostDeviceStatus,
  startMockHostDevice,
  stopMockHostDevice,
  syncMockHostDevice,
} from "../utils/mockHostDevice";
import { createSessionCookie } from "../utils/sessionCookie";
import { getRootPgPool } from "./installDatabasePools";
import { getMediaHandler } from "./installFileUpload";

type LoginScene = {
  pluginName: string;
  pluginData: Record<string, any>;
  rendererPluginData?: Record<string, any>;
  activate?: boolean;
  name?: string;
};

type LoginProject = {
  name: string;
  slug: string;
  scenes?: LoginScene[];
  isPublic?: boolean;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Build a Yjs document update populated with the given scenes.
 */
const buildProjectDocument = async (scenes: LoginScene[]): Promise<Buffer> => {
  const yDoc = YjsState.createEmptyState();
  const state = yDoc.getMap();

  const mainState = proxy({} as any);
  const unbind = bind(mainState, state as any);

  let order = 0;
  let activeSceneId: string | null = null;
  const renderChildren: Record<string, Record<string, any>> = {};

  for (const scene of scenes) {
    const sceneId = typeidUnboxed("scene");
    const pluginId = typeidUnboxed("plugin");
    order += 1;
    mainState.data[sceneId] = {
      name: scene.name ?? "",
      order,
      type: "scene",
      children: {
        [pluginId]: {
          plugin: scene.pluginName,
          order: 1,
          pluginData: scene.pluginData,
        },
      },
    };
    if (scene.rendererPluginData) {
      renderChildren[sceneId] = { [pluginId]: scene.rendererPluginData };
    }
    if (scene.activate && !activeSceneId) {
      activeSceneId = sceneId;
    }
  }

  for (const [sceneId, sceneChildren] of Object.entries(renderChildren)) {
    mainState.renderer["1"].children[sceneId] = sceneChildren;
  }
  if (activeSceneId) {
    mainState.renderer["1"].currentScene = activeSceneId;
  }

  await wait(0);
  unbind();
  return Buffer.from(Y.encodeStateAsUpdate(yDoc));
};

export default (app: Express) => {
  // Only enable this in test/development mode
  if (!["test", "development"].includes(process.env.NODE_ENV || "")) {
    throw new Error("This code must not run in production");
  }

  /*
   * Furthermore we require the `ENABLE_E2E_COMMANDS` environmental variable
   * to be set; this gives us extra protection against accidental XSS/CSRF
   * attacks.
   */
  const safeToRun = process.env.ENABLE_E2E_COMMANDS === "1";

  const rootPgPool = getRootPgPool(app);

  /*
   * This function is invoked for the /E2EServerCommand route and is
   * responsible for parsing the request and handing it off to the relevant
   * function.
   */
  const handleE2EServerCommand: RequestHandler = async (req, res, next) => {
    /*
     * If we didn't set ENABLE_E2E_COMMANDS, output a warning to the server
     * log, and then pretend the /E2EServerCommand route doesn't exist.
     */
    if (!safeToRun) {
      console.error(
        "/E2EServerCommand denied because ENABLE_E2E_COMMANDS is not set.",
      );
      // Pretend like nothing happened
      next();
      return;
    }

    try {
      // Try to read and parse the commands from the request.
      const { query } = req;
      if (!query) {
        throw new Error("Query not specified");
      }

      const { command: rawCommand, payload: rawPayload } = query;
      if (!rawCommand) {
        throw new Error("Command not specified");
      }

      const command = String(rawCommand);
      // Handle body for big payload
      const payload =
        req.body && Object.keys(req.body).length > 0
          ? req.body
          : rawPayload
            ? JSON.parse(String(rawPayload))
            : {};

      // Now run the actual command:
      const result = await runCommand(req, res, rootPgPool, command, payload);

      if (result === null) {
        /*
         * When a command returns null, we assume they've handled sending the
         * response. This allows commands to do things like redirect to new
         * pages when they're done.
         */
      } else {
        /*
         * The command returned a result, send it back to the test suite.
         */
        res.json(result);
      }
    } catch (e: any) {
      /*
       * If anything goes wrong, let the test runner know so that it can fail
       * the test.
       */
      console.error("E2EServerCommand failed!");
      console.error(e);
      res.status(500).json({
        error: {
          message: e.message,
          stack: e.stack,
        },
      });
    }
  };
  app.get(
    "/E2EServerCommand",
    urlencoded({ extended: false }),
    handleE2EServerCommand,
  );
  app.post(
    "/E2EServerCommand",
    json({ limit: "50mb" }),
    handleE2EServerCommand,
  );
};

async function runCommand(
  req: Request,
  res: Response,
  rootPgPool: Pool,
  command: string,
  payload: { [key: string]: any },
): Promise<object | null> {
  if (command === "clearTestUsers") {
    await deleteTestRows(
      rootPgPool,
      "delete from app_public.users where username like 'testuser%'",
    );
    return { success: true };
  } else if (command === "clearTestOrganizations") {
    await deleteTestRows(
      rootPgPool,
      "delete from app_public.organizations where slug like 'test%'",
    );
    return { success: true };
  } else if (command === "clearWorkerTestData") {
    // Everything one Playwright worker created: orgs named `test…-<tag>` and
    // users named `testuser…_<tag>`. Lets workers clean up without sweeping
    // each other's data.
    const { tag } = payload || {};
    if (!/^w\d+$/.test(String(tag))) {
      throw new Error("clearWorkerTestData requires a tag like 'w0'");
    }
    // Usage outlives its organization, so it has to go first
    await rootPgPool.query(
      `delete from app_private.ai_usage where organization_id in
         (select id from app_public.organizations
           where slug like 'test%' and slug like $1)`,
      [`%-${tag}`],
    );
    await deleteTestRows(
      rootPgPool,
      "delete from app_public.users where username like 'testuser%' and username like $1",
      [`%\\_${tag}`],
    );
    await deleteTestRows(
      rootPgPool,
      "delete from app_public.organizations where slug like 'test%' and slug like $1",
      [`%-${tag}`],
    );
    return { success: true };
  } else if (command === "clearBibleData") {
    await rootPgPool.query("delete from plugin_bible.translation_chapter");
    await rootPgPool.query("delete from plugin_bible.translation");
    await rootPgPool.query("delete from plugin_bible.bible_preference");
    return { success: true };
  } else if (command === "aiUsage") {
    const { rows } = await rootPgPool.query(
      `select a.feature, a.status, a.total_tokens as "totalTokens",
              a.cost_usd::float as "costUsd", u.username
         from app_private.ai_usage a
         join app_public.organizations o on o.id = a.organization_id
         left join app_public.users u on u.id = a.user_id
        where o.slug = $1
        order by a.created_at`,
      [payload?.slug],
    );
    return { success: true, rows };
  } else if (command === "aiWiring") {
    const resolve = (profile?: string) => {
      try {
        const provider = getProvider(...toProfiles(profile));
        return { baseURL: provider.baseURL, model: provider.model };
      } catch {
        // Unconfigured, which `configured: false` already conveys.
        return { baseURL: null, model: null };
      }
    };

    const capabilities = Object.fromEntries(
      [...serverPluginApi.getRegisteredAiCapabilities().keys()].map((id) => [
        id,
        resolve(id),
      ]),
    );

    // AI used outside the capability registry, by its profile name
    const profiles = Object.fromEntries(
      ["lyrics.format"].map((profile) => [profile, resolve(profile)]),
    );

    return {
      success: true,
      configured: isAIConfigured(),
      default: resolve(),
      capabilities,
      profiles,
    };
  } else if (command === "pcoWiring") {
    return {
      success: true,
      configured: !!(
        process.env.PLUGIN_LYRICS_PCO_CLIENT_ID &&
        process.env.PLUGIN_LYRICS_PCO_CLIENT_SECRET
      ),
      apiUrl: process.env.PLUGIN_LYRICS_PCO_API_URL ?? null,
      oauthUrl: process.env.PLUGIN_LYRICS_PCO_OAUTH_URL ?? null,
    };
  } else if (command === "googleSlidesWiring") {
    return {
      success: true,
      configured: !!(
        process.env.PLUGIN_GOOGLE_SLIDES_CLIENT_ID &&
        process.env.PLUGIN_GOOGLE_SLIDES_CLIENT_SECRET
      ),
      apiUrl: process.env.PLUGIN_GOOGLE_SLIDES_API_URL ?? null,
    };
  } else if (command === "canvaWiring") {
    return {
      success: true,
      configured: !!(
        process.env.PLUGIN_SLIDES_CANVA_CLIENT_ID &&
        process.env.PLUGIN_SLIDES_CANVA_CLIENT_SECRET
      ),
      apiUrl: process.env.PLUGIN_SLIDES_CANVA_API_URL ?? null,
    };
  } else if (command === "clearOrganizationBySlug") {
    const { slug } = payload || {};
    if (!slug || !String(slug).startsWith("test")) {
      throw new Error(
        "clearOrganizationBySlug requires a slug starting with 'test'",
      );
    }
    await deleteTestRows(
      rootPgPool,
      "delete from app_public.organizations where slug = $1",
      [slug],
    );
    return { success: true };
  } else if (command === "organizationOutputId") {
    const { orgSlug, name } = payload || {};
    const {
      rows: [row],
    } = await rootPgPool.query(
      `select oo.key from app_public.organization_outputs oo
         join app_public.organizations o on o.id = oo.organization_id
        where o.slug = $1 and oo.output->>'name' = $2 and oo.deleted_at is null
        order by oo.created_at limit 1`,
      [orgSlug, name],
    );
    return { success: true, id: row?.key ?? null };
  } else if (command === "seedProjectScenes") {
    // Replaces an existing project's Y.Doc with the given scenes.
    //
    // `login` can also seed scenes, but it CREATES the organization, so it
    // cannot be called twice for the same slug. Tests that need media in the
    // scene have a chicken-and-egg problem: media hangs off an org that must
    // already exist, while the scene must reference the resulting media name.
    // This command closes that loop without deleting and recreating the org,
    // which would cascade the freshly seeded media away with it.
    const { orgSlug, projectSlug, scenes } = payload || {};

    if (!orgSlug || !String(orgSlug).startsWith("test")) {
      throw new Error("seedProjectScenes orgSlug must start with 'test'");
    }
    if (!projectSlug) {
      throw new Error("seedProjectScenes requires a projectSlug");
    }

    const {
      rows: [project],
    } = await rootPgPool.query(
      `select p.id from app_public.projects p
         join app_public.organizations o on o.id = p.organization_id
        where o.slug = $1 and p.slug = $2`,
      [orgSlug, projectSlug],
    );
    if (!project) {
      throw new Error(`Project not found: ${orgSlug}/${projectSlug}`);
    }

    const update = await buildProjectDocument(scenes ?? []);
    await rootPgPool.query(
      "update app_public.projects set document = $1 where id = $2",
      [update, project.id],
    );

    return { success: true };
  } else if (command === "projectDocumentState") {
    // Whether the project's Y.Doc is loaded on this server, and how many
    // connections (clients and server-side holds) keep it there
    const { orgSlug, projectSlug } = payload || {};

    const {
      rows: [project],
    } = await rootPgPool.query(
      `select p.id from app_public.projects p
         join app_public.organizations o on o.id = p.organization_id
        where o.slug = $1 and p.slug = $2`,
      [orgSlug, projectSlug],
    );
    if (!project) {
      throw new Error(`Project not found: ${orgSlug}/${projectSlug}`);
    }

    const document = hocuspocus.documents.get(project.id);
    return {
      success: true,
      loaded: !!document,
      connections: document?.getConnectionsCount() ?? 0,
    };
  } else if (command === "clearUserByUsername") {
    const { username } = payload || {};
    if (!username || !String(username).startsWith("testuser")) {
      throw new Error(
        "clearUserByUsername requires a username starting with 'testuser'",
      );
    }
    await deleteTestRows(
      rootPgPool,
      "delete from app_public.users where username = $1",
      [username],
    );
    return { success: true };
  } else if (command === "clearOrganizationsBySlugPrefix") {
    const { prefix } = payload || {};
    if (!prefix || !String(prefix).startsWith("test")) {
      throw new Error(
        "clearOrganizationsBySlugPrefix requires a prefix starting with 'test'",
      );
    }
    await deleteTestRows(
      rootPgPool,
      "delete from app_public.organizations where slug like $1",
      [`${prefix}%`],
    );
    return { success: true };
  } else if (command === "createUser") {
    if (!payload) {
      throw new Error("Payload required");
    }
    const {
      username = "testuser",
      email = `${username}@example.com`,
      verified = false,
      name = username,
      avatarUrl = null,
      password = "TestUserPassword",
    } = payload;
    if (!username.startsWith("testuser")) {
      throw new Error("Test user usernames may only start with 'testuser'");
    }
    const user = await getOrCreateUser(rootPgPool, {
      username,
      email,
      verified,
      name,
      avatarUrl,
      password,
    });

    let verificationToken: string | null = null;
    const userEmailSecrets = await getUserEmailSecrets(rootPgPool, email);
    const userEmailId: string = userEmailSecrets.user_email_id;
    if (!verified) {
      verificationToken = userEmailSecrets.verification_token;
    }

    return { user, userEmailId, verificationToken };
  } else if (command === "login") {
    const {
      username = "testuser",
      email = `${username}@example.com`,
      verified = false,
      name = username,
      avatarUrl = null,
      password = "TestUserPassword",
      next = "/",
      orgs = [],
    } = payload;
    const user = await getOrCreateUser(rootPgPool, {
      username,
      email,
      verified,
      name,
      avatarUrl,
      password,
    });
    const otherUser = await getOrCreateUser(rootPgPool, {
      username: "testuser_other",
      email: "testuser_other@example.com",
      name: "testuser_other",
      verified: true,
      password: "DOESNT MATTER",
    });
    const session = await createSession(rootPgPool, user.id);
    const otherSession = await createSession(rootPgPool, otherUser.id);

    const projectsToPopulate: { id: string; scenes: LoginScene[] }[] = [];
    const publicProjectIds: string[] = [];
    const experimentalOrgIds: string[] = [];
    // Another worker's cleanup cascades through the same membership rows, so
    // this can lose a deadlock too; a retry starts the transaction afresh.
    await retryOnDeadlock(async () => {
      projectsToPopulate.length = 0;
      publicProjectIds.length = 0;
      experimentalOrgIds.length = 0;
      const client = await rootPgPool.connect();
      try {
        await client.query("begin");
        async function setSession(sess: any) {
          await client.query(
            "select set_config('jwt.claims.session_id', $1, true)",
            [sess.uuid],
          );
        }
        try {
          await setSession(session);
          await Promise.all(
            orgs.map(
              async ({
                name,
                slug,
                projects = [],
                owner = true,
                organizationType,
                isPublic,
                experimentalFeatures,
              }: {
                name: string;
                slug: string;
                projects?: LoginProject[];
                owner?: boolean;
                organizationType?: OrganizationType;
                isPublic?: boolean;
                experimentalFeatures?: boolean;
              }) => {
                if (!owner) {
                  await setSession(otherSession);
                }
                const organization = await createTestOrganization(
                  client,
                  slug,
                  name,
                  organizationType,
                  isPublic,
                );
                if (experimentalFeatures) {
                  experimentalOrgIds.push(organization.id);
                }
                if (!owner) {
                  await client.query(
                    "select app_public.invite_to_organization($1::uuid, $2::citext, null::citext)",
                    [organization.id, user.username],
                  );
                  await setSession(session);
                  await client.query(
                    `select app_public.accept_invitation_to_organization(organization_invitations.id)
                     from app_public.organization_invitations
                     where user_id = $1`,
                    [user.id],
                  );
                }

                for (const project of projects) {
                  const {
                    rows: [created],
                  } = await client.query(
                    `select * from app_public.create_full_project($1, $2, $3, $4) as p`,
                    [organization.id, project.name, project.slug, []],
                  );
                  if (project.scenes && project.scenes.length > 0) {
                    projectsToPopulate.push({
                      id: created.id,
                      scenes: project.scenes,
                    });
                  }
                  if (project.isPublic) {
                    publicProjectIds.push(created.id);
                  }
                }
              },
            ),
          );
        } finally {
          await client.query("commit");
        }
      } finally {
        await client.release();
      }
    });

    // Pre-populate project Y.Docs outside the user-session transaction so the
    // `document` bytea bypasses the visitor column grants.
    for (const { id, scenes } of projectsToPopulate) {
      const update = await buildProjectDocument(scenes);
      await rootPgPool.query(
        "update app_public.projects set document = $1 where id = $2",
        [update, id],
      );
    }

    if (experimentalOrgIds.length > 0) {
      await rootPgPool.query(
        "update app_public.organizations set experimental_features_enabled = true where id = any($1::uuid[])",
        [experimentalOrgIds],
      );
    }

    if (publicProjectIds.length > 0) {
      await rootPgPool.query(
        "update app_public.projects set is_public = true where id = any($1::uuid[])",
        [publicProjectIds],
      );
    }

    req.login({ session_id: session.uuid }, () => {
      setTimeout(() => {
        // This 500ms delay is required to keep GitHub actions happy. 200ms wasn't enough.
        res.redirect(next || "/");
      }, 500);
    });
    return null;
  } else if (command === "getEmailSecrets") {
    const { email = "testuser@example.com" } = payload;
    const userEmailSecrets = await getUserEmailSecrets(rootPgPool, email);
    return userEmailSecrets;
  } else if (command === "verifyUser") {
    const { username = "testuser" } = payload;
    await rootPgPool.query(
      "update app_public.users SET is_verified = TRUE where username = $1",
      [username],
    );
    return { success: true };
  } else if (command === "startMockHostDevice") {
    const { serverHost, serverPort } = payload || {};
    const config = {
      serverHost: serverHost ?? DEFAULT_MOCK_HOST_CONFIG.serverHost,
      serverPort: serverPort ?? DEFAULT_MOCK_HOST_CONFIG.serverPort,
    };
    const { irohEndpointId, irohTicket } = await startMockHostDevice(config);
    return { success: true, irohEndpointId, irohTicket };
  } else if (command === "stopMockHostDevice") {
    const { serverHost, serverPort } = payload || {};
    const config = {
      serverHost: serverHost ?? DEFAULT_MOCK_HOST_CONFIG.serverHost,
      serverPort: serverPort ?? DEFAULT_MOCK_HOST_CONFIG.serverPort,
    };
    await stopMockHostDevice(config);
    return { success: true };
  } else if (command === "syncMockHostDevice") {
    const { serverHost, serverPort } = payload || {};
    const config = {
      serverHost: serverHost ?? DEFAULT_MOCK_HOST_CONFIG.serverHost,
      serverPort: serverPort ?? DEFAULT_MOCK_HOST_CONFIG.serverPort,
    };
    await syncMockHostDevice(config);
    return { success: true };
  } else if (command === "getMockHostDeviceStatus") {
    return getMockHostDeviceStatus();
  } else if (command === "createCloudConnection") {
    // Create a cloud connection for E2E testing (localhost only)
    const { organizationSlug, targetOrganizationSlug } = payload;

    if (!organizationSlug || !targetOrganizationSlug) {
      throw new Error(
        "organizationSlug and targetOrganizationSlug are required",
      );
    }

    // Get organization ID, original org's owner, and target org's owner user ID
    const {
      rows: [result],
    } = await rootPgPool.query(
      `SELECT 
         o.id AS org_id,
         org_om.user_id AS org_owner_user_id,
         target_om.user_id AS target_owner_user_id
       FROM app_public.organizations o
       JOIN app_public.organization_memberships org_om ON org_om.organization_id = o.id AND org_om.is_owner = true
       CROSS JOIN app_public.organizations target_o
       JOIN app_public.organization_memberships target_om ON target_om.organization_id = target_o.id AND target_om.is_owner = true
       WHERE o.slug = $1 AND target_o.slug = $2
       LIMIT 1`,
      [organizationSlug, targetOrganizationSlug],
    );

    if (!result?.org_id) {
      throw new Error(`Organization not found: ${organizationSlug}`);
    }

    if (!result?.org_owner_user_id) {
      throw new Error(
        `Could not find owner for organization: ${organizationSlug}`,
      );
    }

    if (!result?.target_owner_user_id) {
      throw new Error(
        `Could not find owner for target organization: ${targetOrganizationSlug}`,
      );
    }

    // Create a session cookie for the target org's owner
    const sessionCookie = await createSessionCookie(
      req.app as Express,
      rootPgPool,
      {
        userId: result.target_owner_user_id,
      },
    );

    if (!sessionCookie) {
      throw new Error("Failed to create session cookie");
    }

    // Insert cloud connection (localhost only for E2E testing)
    const {
      rows: [connection],
    } = await rootPgPool.query(
      `INSERT INTO app_public.cloud_connections 
       (organization_id, host, session_cookie, session_cookie_expiry, target_organization_slug, creator_user_id)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5)
       RETURNING id`,
      [
        result.org_id,
        "http://localhost:5678",
        sessionCookie,
        targetOrganizationSlug,
        result.org_owner_user_id,
      ],
    );

    return { success: true, connectionId: connection.id };
  } else if (command === "deleteCloudConnections") {
    // Delete cloud connections for an organization
    const { organizationSlug } = payload;

    if (!organizationSlug) {
      throw new Error("organizationSlug is required");
    }

    await rootPgPool.query(
      `DELETE FROM app_public.cloud_connections
       WHERE organization_id = (SELECT id FROM app_public.organizations WHERE slug = $1)`,
      [organizationSlug],
    );

    return { success: true };
  } else if (command === "clearAllActiveDevices") {
    await clearAllActiveDevices(req.app);
    return { success: true };
  } else if (command === "setupScreen") {
    const {
      orgSlug = "testorg",
      orgName = "TestOrg",
      slug: screenSlug = "testscreen",
      name = "Test Screen",
      anonEnabled = false,
      anonOnEmpty = "request",
      anonOnTakeover = "request",
      registeredEnabled = false,
      registeredOnEmpty = "request",
      registeredOnTakeover = "request",
    } = payload || {};
    if (!String(orgSlug).startsWith("test")) {
      throw new Error("setupScreen orgSlug must start with 'test'");
    }
    if (!String(screenSlug).startsWith("test")) {
      throw new Error("setupScreen slug must start with 'test'");
    }

    // Find or create the org. If missing, we spin up a dedicated test owner
    // (cleaned up by clearTestUsers) so the org has a member and can satisfy
    // RLS for the create_organization call.
    let { rows: orgRows } = await rootPgPool.query(
      `select id from app_public.organizations where slug = $1`,
      [orgSlug],
    );
    if (orgRows.length === 0) {
      const owner = await getOrCreateUser(rootPgPool, {
        username: "testuser_setup",
        email: "testuser_setup@example.com",
        verified: true,
        name: "Test Setup Owner",
        password: "TestUserPassword",
      });
      const ownerSession = await createSession(rootPgPool, owner.id);
      const client = await rootPgPool.connect();
      try {
        await client.query("begin");
        await client.query(
          "select set_config('jwt.claims.session_id', $1, true)",
          [ownerSession.uuid],
        );
        const organization = await createTestOrganization(
          client,
          orgSlug,
          orgName,
        );
        await client.query("commit");
        orgRows = [organization];
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }
    const orgId = orgRows[0].id;

    const {
      rows: [screen],
    } = await rootPgPool.query(
      `
        insert into app_public.screens
          (organization_id, name, slug,
           anon_guest_enabled, anon_guest_on_empty_policy, anon_guest_on_takeover_policy,
           registered_guest_enabled, registered_guest_on_empty_policy, registered_guest_on_takeover_policy)
        values ($1, $2, $3,
                $4, $5::app_public.screen_on_empty_policy, $6::app_public.screen_on_takeover_policy,
                $7, $8::app_public.screen_on_empty_policy, $9::app_public.screen_on_takeover_policy)
        on conflict (organization_id, slug) do update set
          name = excluded.name,
          anon_guest_enabled = excluded.anon_guest_enabled,
          anon_guest_on_empty_policy = excluded.anon_guest_on_empty_policy,
          anon_guest_on_takeover_policy = excluded.anon_guest_on_takeover_policy,
          registered_guest_enabled = excluded.registered_guest_enabled,
          registered_guest_on_empty_policy = excluded.registered_guest_on_empty_policy,
          registered_guest_on_takeover_policy = excluded.registered_guest_on_takeover_policy
        returning id, slug, code
      `,
      [
        orgId,
        name,
        screenSlug,
        anonEnabled,
        anonOnEmpty,
        anonOnTakeover,
        registeredEnabled,
        registeredOnEmpty,
        registeredOnTakeover,
      ],
    );
    return {
      success: true,
      screenId: screen.id,
      screenSlug: screen.slug,
      screenCode: screen.code,
      organizationId: orgId,
    };
  } else if (command === "setupScreenGuest") {
    const { orgSlug, displayName, passcode, email = null } = payload || {};
    if (!orgSlug || !displayName || !passcode) {
      throw new Error(
        "setupScreenGuest requires { orgSlug, displayName, passcode }",
      );
    }
    if (String(passcode).length < 4) {
      throw new Error("passcode must be at least 4 characters");
    }
    const {
      rows: [org],
    } = await rootPgPool.query(
      `select id from app_public.organizations where slug = $1`,
      [orgSlug],
    );
    if (!org) {
      throw new Error(`Organization not found: ${orgSlug}`);
    }
    const {
      rows: [guest],
    } = await rootPgPool.query(
      `
        insert into app_public.screen_guests
          (organization_id, display_name, email, passcode_hash)
        values ($1, $2, nullif($3, ''), crypt($4, gen_salt('bf')))
        returning id
      `,
      [org.id, displayName, email, passcode],
    );
    return { success: true, screenGuestId: guest.id };
  } else if (command === "seedVideoMedia") {
    const {
      orgSlug,
      video,
      poster,
      originalName = "seededVideo.mp4",
      videoExtension = "mp4",
      posterExtension = "jpg",
      duration = null,
    } = payload || {};

    if (!orgSlug || !String(orgSlug).startsWith("test")) {
      throw new Error("seedVideoMedia orgSlug must start with 'test'");
    }
    if (!video) {
      throw new Error("seedVideoMedia requires base64 `video` bytes");
    }

    const {
      rows: [org],
    } = await rootPgPool.query(
      `select id from app_public.organizations where slug = $1`,
      [orgSlug],
    );
    if (!org) {
      throw new Error(`Organization not found: ${orgSlug}`);
    }

    // Uploads are attributed to a member so the row looks like any other
    // upload. Owner first, since that is who a test logs in as.
    const {
      rows: [membership],
    } = await rootPgPool.query(
      `select user_id from app_public.organization_memberships
        where organization_id = $1
        order by is_owner desc, created_at asc
        limit 1`,
      [org.id],
    );
    const userId: string | null = membership?.user_id ?? null;

    // `req.app` is the same instance installFileUpload set the handler on.
    const mediaHandler = getMediaHandler(req.app as Express);

    const videoBuffer = Buffer.from(String(video), "base64");
    const { mediaId: videoMediaId, fileName: videoMediaName } =
      await mediaHandler.uploadMedia({
        file: Readable.from(videoBuffer),
        fileSize: videoBuffer.byteLength,
        fileExtension: String(videoExtension),
        originalFileName: String(originalName),
        userId,
        organizationId: org.id,
        isUserUploaded: true,
        // The point of the whole command: no transcode job gets queued.
        skipProcessing: true,
      });

    let thumbnailMediaId: string | null = null;
    let thumbnailMediaName: string | null = null;
    if (poster) {
      const posterBuffer = Buffer.from(String(poster), "base64");
      const uploaded = await mediaHandler.uploadMedia({
        file: Readable.from(posterBuffer),
        fileSize: posterBuffer.byteLength,
        fileExtension: String(posterExtension),
        originalFileName: `${originalName}.poster.${posterExtension}`,
        userId,
        organizationId: org.id,
        // Derived, so it stays out of the picker's own listing.
        isUserUploaded: false,
        skipProcessing: true,
      });
      thumbnailMediaId = uploaded.mediaId;
      thumbnailMediaName = uploaded.fileName;

      // What the transcode worker does with its generated thumbnail, and what
      // the picker reads for a video's child thumbnail.
      await mediaHandler.createDependency(
        uuidFromMediaId(videoMediaId),
        uuidFromMediaId(thumbnailMediaId),
      );
    }

    await rootPgPool.query(
      `insert into app_public.media_video_metadata
        (video_media_id, thumbnail_media_id, duration,
         transcode_status, transcode_progress, transcode_stage, transcode_stage_progress)
       values ($1, $2, $3, 'completed', 100, 'completed', 100)
       on conflict (video_media_id) do update set
         thumbnail_media_id = excluded.thumbnail_media_id,
         duration = excluded.duration,
         transcode_status = excluded.transcode_status,
         transcode_progress = excluded.transcode_progress,
         transcode_stage = excluded.transcode_stage,
         transcode_stage_progress = excluded.transcode_stage_progress`,
      [
        uuidFromMediaId(videoMediaId),
        thumbnailMediaId ? uuidFromMediaId(thumbnailMediaId) : null,
        duration,
      ],
    );

    return {
      success: true,
      mediaId: videoMediaId,
      mediaName: videoMediaName,
      thumbnailMediaId,
      thumbnailMediaName,
    };
  } else if (command === "seedRecordingAudio") {
    // Audio on the project's latest recording, as Studio would upload it
    const {
      orgSlug,
      projectSlug,
      deviceLabel = "Desk",
      tracks = [],
      sampleRate,
      durationMs,
      earlierMs = 0,
    } = payload || {};
    if (!orgSlug || !String(orgSlug).startsWith("test")) {
      throw new Error("seedRecordingAudio orgSlug must start with 'test'");
    }
    const {
      rows: [take],
    } = await rootPgPool.query(
      `select t.id, t.organization_id, t.project_id
         from app_public.capture_takes t
         join app_public.projects p on p.id = t.project_id
         join app_public.organizations o on o.id = t.organization_id
        where o.slug = $1 and p.slug = $2
        order by t.started_at desc
        limit 1`,
      [orgSlug, projectSlug],
    );
    if (!take) throw new Error(`No recording of ${orgSlug}/${projectSlug}`);
    // Room to play before the recording's changes
    await rootPgPool.query(
      `update app_public.capture_takes
          set started_at = started_at - make_interval(secs => $2::float8 / 1000)
        where id = $1`,
      [take.id, earlierMs],
    );
    const {
      rows: [source],
    } = await rootPgPool.query(
      `insert into app_public.capture_sources
         (organization_id, project_id, device_key, label, kind)
       values ($1, $2, $3, $4, 'audio') returning id`,
      [
        take.organization_id,
        take.project_id,
        `e2e-${crypto.randomUUID()}`,
        deviceLabel,
      ],
    );
    const mediaHandler = getMediaHandler(req.app as Express);
    const upload = async (base64: string, extension: string) => {
      const buffer = Buffer.from(base64, "base64");
      const { mediaId, fileName } = await mediaHandler.uploadMedia({
        file: Readable.from(buffer),
        fileSize: buffer.byteLength,
        fileExtension: extension,
        originalFileName: `seededAudio.${extension}`,
        userId: null,
        organizationId: take.organization_id,
        isUserUploaded: false,
        skipProcessing: true,
      });
      return { id: uuidFromMediaId(mediaId), name: fileName };
    };
    const mediaNames: Record<string, string> = {};
    for (const track of tracks as {
      channels: number[];
      label: string;
      flac: string;
      opus?: string;
    }[]) {
      const flac = await upload(track.flac, "flac");
      const opus = track.opus ? await upload(track.opus, "webm") : null;
      const {
        rows: [row],
      } = await rootPgPool.query(
        `insert into app_public.capture_tracks
           (id, organization_id, project_id, take_id, source_id, mime_type,
            started_at, ended_at, ended_reason, piece_count, duration_ms,
            channels, label, sample_rate, frame_count)
         select gen_random_uuid(), t.organization_id, t.project_id, t.id, $2,
                'audio/flac', t.started_at,
                t.started_at + make_interval(secs => $3::float8 / 1000),
                'stopped', 1, $3::bigint, $4::int[], $5, $6::int,
                round($3::float8 / 1000 * $6::int)
           from app_public.capture_takes t where t.id = $1
         returning id`,
        [
          take.id,
          source.id,
          durationMs,
          track.channels,
          track.label,
          sampleRate,
        ],
      );
      await rootPgPool.query(
        `insert into app_public.capture_track_versions
           (organization_id, project_id, track_id, media_id, opus_media_id,
            pieces_included, is_complete)
         values ($1, $2, $3, $4, $5, 1, true)`,
        [take.organization_id, take.project_id, row.id, flac.id, opus?.id],
      );
      mediaNames[track.label] = (opus ?? flac).name;
    }
    return { success: true, takeId: take.id, mediaNames };
  } else {
    throw new Error(`Command '${command}' not understood.`);
  }
}

/**
 * Runs `fn` again when Postgres cancels it to break a deadlock. Deleting users
 * and deleting organizations cascade into the same membership rows, so
 * cleanup and setup from parallel workers (or a spec clearing both in a
 * Promise.all) can deadlock. Not a shared lock: one slow statement must not
 * hold up every other worker.
 */
async function retryOnDeadlock<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e: any) {
      if (e?.code !== "40P01" || attempt >= 5) throw e;
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 200));
    }
  }
}

async function deleteTestRows(
  rootPgPool: Pool,
  sql: string,
  params: unknown[] = [],
) {
  await retryOnDeadlock(() => rootPgPool.query(sql, params));
}

async function getOrCreateUser(
  rootPgPool: Pool,
  {
    username,
    email,
    verified,
    name,
    avatarUrl,
    password,
  }: {
    username?: string;
    email?: string;
    verified?: boolean;
    name?: string;
    avatarUrl?: string;
    password?: string;
  },
) {
  // First try to find existing user
  const { rows: existingUsers } = await rootPgPool.query(
    `SELECT * FROM app_public.users WHERE username = $1`,
    [username],
  );

  if (existingUsers.length > 0) {
    return existingUsers[0];
  }

  // Create new user if not found
  try {
    const {
      rows: [user],
    } = await rootPgPool.query(
      `SELECT * FROM app_private.really_create_user(
          username := $1,
          email := $2,
          email_is_verified := $3,
          name := $4,
          avatar_url := $5,
          password := $6
        )`,
      [username, email, verified, name, avatarUrl, password],
    );
    return user;
  } catch (e: any) {
    // Shared helper users (testuser_other) can be created by two workers at
    // once; whoever loses the race uses the winner's row.
    if (e?.code !== "23505") throw e;
    const { rows } = await rootPgPool.query(
      `SELECT * FROM app_public.users WHERE username = $1`,
      [username],
    );
    if (rows.length === 0) throw e;
    return rows[0];
  }
}

async function createSession(rootPgPool: Pool, userId: string) {
  const {
    rows: [session],
  } = await rootPgPool.query(
    `
      insert into app_private.sessions (user_id)
      values ($1)
      returning *
    `,
    [userId],
  );
  return session;
}

async function createTestOrganization(
  client: PoolClient,
  slug: string,
  name: string,
  // Default to church
  organizationType: OrganizationType = OrganizationType.Church,
  isPublic: boolean = false,
) {
  const {
    rows: [organization],
  } = await client.query(
    "select * from app_public.create_organization($1, $2, $3::app_public.organization_type, $4)",
    [slug, name, organizationType.toLowerCase(), isPublic],
  );
  return organization;
}

async function getUserEmailSecrets(rootPgPool: Pool, email: string) {
  const {
    rows: [userEmailSecrets],
  } = await rootPgPool.query(
    `
      select *
      from app_private.user_email_secrets
      where user_email_id = (
        select id
        from app_public.user_emails
        where email = $1
        order by id desc
        limit 1
      )
    `,
    [email],
  );
  return userEmailSecrets;
}
