import { logger } from "@repo/observability";
import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";

import { IntegrationsApi, REMOTE_ORGANIZATION_HEADER } from "../integrations";
import type { ChatUsage } from "./types";

type RequestWithSession = Parameters<IntegrationsApi["getRequestUserId"]>[0];

export type AiCallStatus = "completed" | "cancelled" | "failed";

export type AiCall = {
  profile: string | null;
  model: string;
  status: AiCallStatus;
  usage: ChatUsage | null;
  tokensEstimated: boolean;
  costUsd: number | null;
  providerResponseId: string | null;
  durationMs: number;
};

export type AiUsageOwner = {
  organizationId: string | null;
  userId: string | null;
};

export type AiUsageRow = AiCall &
  AiUsageOwner & { runId: string; feature: string };

export type SaveAiUsage = (row: AiUsageRow) => Promise<void>;

type AiRun = {
  runId: string;
  feature: string;
  owner: Promise<AiUsageOwner>;
  save: SaveAiUsage;
  saving: Promise<void>[];
};

export type AiRunOptions = {
  feature: string;
  getOwner: () => Promise<AiUsageOwner>;
  save: SaveAiUsage;
};

type Database = {
  query: (text: string, values: unknown[]) => Promise<unknown>;
};

const currentRun = new AsyncLocalStorage<AiRun>();

export const saveAiUsage =
  (getDatabase: () => Database): SaveAiUsage =>
  async (row) => {
    await getDatabase().query(
      `insert into app_private.ai_usage
          (run_id, organization_id, user_id, feature, profile, model, status,
           prompt_tokens, completion_tokens, total_tokens, reasoning_tokens,
           cached_prompt_tokens, cache_write_tokens, tokens_estimated, cost_usd,
           provider_response_id, duration_ms)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        row.runId,
        row.organizationId,
        row.userId,
        row.feature,
        row.profile,
        row.model,
        row.status,
        row.usage?.promptTokens ?? null,
        row.usage?.completionTokens ?? null,
        row.usage?.totalTokens ?? null,
        row.usage?.reasoningTokens ?? null,
        row.usage?.cachedPromptTokens ?? null,
        row.usage?.cacheWriteTokens ?? null,
        row.tokensEstimated,
        row.costUsd,
        row.providerResponseId,
        row.durationMs,
      ],
    );
  };

export const resolveAiUsageOwner = async (
  integrations: IntegrationsApi,
  req: RequestWithSession,
  organizationId: string | undefined,
): Promise<AiUsageOwner> => {
  const userId = await integrations.getRequestUserId(req);
  if (!userId) return { organizationId: null, userId: null };

  if (organizationId) {
    const isMember = await integrations.isOrganizationMember(
      organizationId,
      userId,
    );
    return { organizationId: isMember ? organizationId : null, userId };
  }
  // Forwarded from a local install
  if (req.headers[REMOTE_ORGANIZATION_HEADER]) {
    const remote = await integrations.authenticateRemoteRequest(req);
    return { organizationId: remote.ok ? remote.organizationId : null, userId };
  }
  return { organizationId: null, userId };
};

const startRun = ({ feature, getOwner, save }: AiRunOptions): AiRun => ({
  runId: crypto.randomUUID(),
  feature,
  owner: getOwner().catch((err) => {
    logger.error({ err, feature }, "Could not tell who an AI request is for");
    return { organizationId: null, userId: null };
  }),
  save,
  saving: [],
});

/** For background jobs. Ends once the usage is saved. */
export const trackAiJob = async <T>(
  options: AiRunOptions,
  job: () => Promise<T>,
): Promise<T> => {
  const run = startRun(options);
  try {
    return await currentRun.run(run, job);
  } finally {
    await Promise.all(run.saving);
  }
};

export async function* trackAiUsage<T>(
  options: AiRunOptions,
  events: () => AsyncGenerator<T, void, unknown>,
): AsyncGenerator<T, void, unknown> {
  const run = startRun(options);

  // A generator runs in the context of whoever calls next(), so enter each step
  const generator = currentRun.run(run, events);
  try {
    while (true) {
      const step = await currentRun.run(run, () => generator.next());
      if (step.done) return;
      yield step.value;
    }
  } finally {
    await currentRun.run(run, () => generator.return());
  }
}

/** Never throws or delays the reply. */
export const recordAiCall = (call: AiCall): void => {
  const run = currentRun.getStore();
  logger.debug(
    { ...call, feature: run?.feature, runId: run?.runId },
    "AI request finished",
  );
  if (!run) return;

  const saving = run.owner
    .then((owner) =>
      run.save({ ...call, ...owner, runId: run.runId, feature: run.feature }),
    )
    .catch((err) =>
      logger.error({ err, feature: run.feature }, "Could not save AI usage"),
    );
  run.saving.push(saving);
};
