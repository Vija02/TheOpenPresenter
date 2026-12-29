// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { IntegrationsApi } from "../../integrations";
import {
  chatCompletionEvents,
  chatCompletionMessage,
  transcribeAudio,
} from "../client";
import {
  AiUsageRow,
  resolveAiUsageOwner,
  trackAiJob,
  trackAiUsage,
} from "../usage";

const MESSAGES = [{ role: "user" as const, content: "hi" }];
const OWNER = { organizationId: "org", userId: "user" };

const fetchMock = vi.fn();
let saved: AiUsageRow[];

beforeEach(() => {
  saved = [];
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("AI_API_KEY", "test-key");
  vi.stubEnv("AI_MODEL", "alias");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const reply = (...chunks: unknown[]) =>
  new Response(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join(""), {
    status: 200,
  });

const text = {
  id: "gen-1",
  model: "real",
  choices: [{ delta: { content: "a" } }],
};
const usage = {
  id: "gen-1",
  model: "real",
  choices: [],
  usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.0012 },
};

const track = (
  events: () => AsyncGenerator<unknown, void, unknown>,
  overrides: Partial<Parameters<typeof trackAiUsage>[0]> = {},
) =>
  trackAiUsage(
    {
      feature: "layout",
      getOwner: async () => OWNER,
      save: async (row) => void saved.push(row),
      ...overrides,
    },
    events,
  );

const drain = async (events: AsyncGenerator<unknown>) => {
  for await (const _ of events);
};

describe("trackAiUsage", () => {
  it("saves every call of a run against its owner", async () => {
    fetchMock.mockImplementation(async () => reply(text, usage));
    await drain(
      track(async function* () {
        yield "before";
        yield* chatCompletionEvents(MESSAGES, { provider: "layout.vision" });
        yield await chatCompletionMessage(MESSAGES);
      }),
    );

    await vi.waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[0]).toMatchObject({
      ...OWNER,
      feature: "layout",
      profile: "layout.vision",
      model: "real",
      status: "completed",
      providerResponseId: "gen-1",
      usage: { promptTokens: 10, completionTokens: 5, costUsd: 0.0012 },
    });
    expect(saved[1]!.runId).toBe(saved[0]!.runId);
  });

  it("reads usage the way OmniRoute reports it", async () => {
    fetchMock.mockResolvedValue(
      reply(text, {
        ...usage,
        usage: {
          prompt_tokens: 44,
          completion_tokens: 5,
          total_tokens: 49,
          reasoning_tokens: 3,
          prompt_tokens_details: {
            cache_creation_in_prompt: false,
            cached_tokens: 7,
            cache_creation_tokens: 11,
          },
          cache_read_input_tokens: 7,
          cache_creation_input_tokens: 11,
        },
      }),
    );
    await drain(track(() => chatCompletionEvents(MESSAGES)));

    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.usage).toEqual({
      promptTokens: 44,
      completionTokens: 5,
      totalTokens: 49,
      reasoningTokens: 3,
      cachedPromptTokens: 7,
      cacheWriteTokens: 11,
    });
  });

  it("keeps runs happening at once apart", async () => {
    fetchMock.mockImplementation(async () => reply(text, usage));
    const run = (userId: string) =>
      drain(
        track(() => chatCompletionEvents(MESSAGES), {
          getOwner: async () => ({ organizationId: null, userId }),
        }),
      );
    await Promise.all([run("a"), run("b")]);

    await vi.waitFor(() => expect(saved).toHaveLength(2));
    expect(saved.map((row) => row.userId).sort()).toEqual(["a", "b"]);
    expect(saved[0]!.runId).not.toBe(saved[1]!.runId);
  });

  it("saves a call the reader walked away from", async () => {
    fetchMock.mockResolvedValue(reply(text, text, usage));
    for await (const _ of track(() => chatCompletionEvents(MESSAGES))) break;

    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({
      ...OWNER,
      status: "cancelled",
      providerResponseId: "gen-1",
      tokensEstimated: true,
    });
    expect(saved[0]!.usage!.promptTokens).toBeGreaterThan(0);
    expect(saved[0]!.usage!.completionTokens).toBeGreaterThan(0);
    expect(saved[0]!.costUsd).toBeGreaterThan(0);
  });

  it("saves an aborted call as cancelled", async () => {
    const controller = new AbortController();
    fetchMock.mockResolvedValue(
      new Response(new ReadableStream({ start() {} }), { status: 200 }),
    );
    setTimeout(() => controller.abort(), 10);
    await expect(
      drain(
        track(() =>
          chatCompletionEvents(MESSAGES, { signal: controller.signal }),
        ),
      ),
    ).rejects.toThrow();

    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.status).toBe("cancelled");
  });

  it("saves a timeout as failed even if the user then cancels", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener("abort", () => {
            controller.abort();
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        }),
    );
    await expect(
      drain(
        track(() =>
          chatCompletionEvents(MESSAGES, {
            signal: controller.signal,
            timeoutMs: 20,
            maxRetries: 0,
          }),
        ),
      ),
    ).rejects.toThrow(/timed out/);

    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ status: "failed", tokensEstimated: true });
  });

  it("saves nothing for a call that was never sent", async () => {
    const save = vi.fn();
    await expect(
      drain(
        track(
          () => chatCompletionEvents(MESSAGES, { signal: AbortSignal.abort() }),
          { save },
        ),
      ),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(save).not.toHaveBeenCalled();
  });

  it("saves a refused call once, as failed", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response("busy", { status: 429, headers: { "retry-after": "0" } }),
    );
    await expect(
      drain(track(() => chatCompletionEvents(MESSAGES, { maxRetries: 1 }))),
    ).rejects.toThrow(/429/);

    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({
      status: "failed",
      model: "alias",
      usage: null,
      costUsd: null,
    });
  });

  it("still answers when usage cannot be saved", async () => {
    fetchMock.mockResolvedValue(reply(text, usage));
    const save = vi.fn().mockRejectedValue(new Error("database down"));
    await drain(
      track(() => chatCompletionEvents(MESSAGES), {
        save,
        getOwner: () => Promise.reject(new Error("database down")),
      }),
    );
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0]).toMatchObject({
      organizationId: null,
      userId: null,
    });
  });
});

describe("trackAiJob", () => {
  const job = (save = async (row: AiUsageRow) => void saved.push(row)) =>
    trackAiJob({ feature: "job", getOwner: async () => OWNER, save }, () =>
      transcribeAudio(new Uint8Array([1])),
    );

  it("has saved what a transcription cost once it's done", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ text: "", segments: [], usage: { cost: 0.01 } }),
    );
    await job();
    expect(saved).toMatchObject([
      { ...OWNER, feature: "job", status: "completed", costUsd: 0.01 },
    ]);
  });

  it("saves a failed transcription too", async () => {
    fetchMock.mockResolvedValue(new Response("no", { status: 400 }));
    await expect(job()).rejects.toThrow("400");
    expect(saved).toMatchObject([{ status: "failed", costUsd: null }]);
  });

  it("still finishes when usage cannot be saved", async () => {
    fetchMock.mockResolvedValue(Response.json({ text: "", segments: [] }));
    expect(await job(() => Promise.reject(new Error("database down")))).toEqual(
      [],
    );
  });
});

describe("resolveAiUsageOwner", () => {
  const integrations = (member: boolean) =>
    ({
      getRequestUserId: async () => "user",
      isOrganizationMember: async () => member,
      authenticateRemoteRequest: async () =>
        member
          ? { ok: true, userId: "user", organizationId: "cloud-org" }
          : { ok: false, status: 403, error: "" },
    }) as unknown as IntegrationsApi;
  const req = { user: { session_id: "s" }, headers: {} };
  const remote = { ...req, headers: { "x-top-organization-slug": "grace" } };

  it("uses the organization in the request", async () => {
    expect(await resolveAiUsageOwner(integrations(true), req, "org")).toEqual(
      OWNER,
    );
  });

  it("uses the organization a local install names", async () => {
    expect(
      await resolveAiUsageOwner(integrations(true), remote, undefined),
    ).toEqual({ organizationId: "cloud-org", userId: "user" });
  });

  it("never counts against an organization the user is not in", async () => {
    const nobody = { organizationId: null, userId: "user" };
    expect(await resolveAiUsageOwner(integrations(false), req, "org")).toEqual(
      nobody,
    );
    expect(
      await resolveAiUsageOwner(integrations(false), remote, undefined),
    ).toEqual(nobody);
  });
});
