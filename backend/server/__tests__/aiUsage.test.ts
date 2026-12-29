import { ServerPluginApi } from "@repo/base-plugin/server";
import express from "express";
import { Pool } from "pg";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";

let pool: Pool;
let organizationId: string;
let userId: string;
let sessionId: string;

const query = async (text: string, params: unknown[] = []) =>
  (await pool.query(text, params)).rows;

beforeEach(async () => {
  pool = poolFromUrl(TEST_DATABASE_URL);
  const suffix = Date.now();
  [{ id: organizationId }] = await query(
    `insert into app_public.organizations (slug, name)
     values ($1, 'AI usage') returning id`,
    [`testaiusage-${suffix}`],
  );
  [{ id: userId }] = await query(
    `insert into app_public.users (username) values ($1) returning id`,
    [`testuser${suffix % 1e9}`],
  );
  await query(
    `insert into app_public.organization_memberships (organization_id, user_id)
     values ($1, $2)`,
    [organizationId, userId],
  );
  [{ uuid: sessionId }] = await query(
    `insert into app_private.sessions (user_id) values ($1) returning uuid`,
    [userId],
  );
  vi.stubEnv("AI_API_KEY", "test-key");
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          `data: ${JSON.stringify({
            id: "gen-1",
            model: "claude-opus-5-5",
            choices: [{ delta: { content: "Hi" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 10, completion_tokens: 5 },
          })}\n\n`,
        ),
    ),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await query(`delete from app_private.ai_usage where feature = 'test.usage'`);
  await query(`delete from app_public.organizations where id = $1`, [
    organizationId,
  ]);
  await query(`delete from app_public.users where id = $1`, [userId]);
});

it("saves the call, and keeps it when the organization is deleted", async () => {
  const app = express();
  app.set("rootPgPool", pool);
  const api = new ServerPluginApi(app);

  const events = api.ai.run(
    { user: { session_id: sessionId }, headers: {} },
    {
      organizationId,
      feature: "test.usage",
      signal: new AbortController().signal,
      cloudPath: "/ai/test",
      body: {},
      local: () =>
        api.ai.chatCompletionEvents([{ role: "user", content: "hi" }]),
    },
  );
  for await (const _ of events);

  const rows = () =>
    query(`select * from app_private.ai_usage where feature = 'test.usage'`);
  await vi.waitFor(async () => expect(await rows()).toHaveLength(1));
  expect((await rows())[0]).toMatchObject({
    organization_id: organizationId,
    user_id: userId,
    model: "claude-opus-5-5",
    status: "completed",
    prompt_tokens: 10,
    completion_tokens: 5,
    total_tokens: 15,
    tokens_estimated: false,
    cost_usd: "0.00014",
    provider_response_id: "gen-1",
  });

  await query(`delete from app_public.organizations where id = $1`, [
    organizationId,
  ]);
  expect(await rows()).toMatchObject([{ organization_id: null }]);
});
