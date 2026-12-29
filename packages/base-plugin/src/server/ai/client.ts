import { readSseEvents } from "@repo/lib";
import { logger } from "@repo/observability";

import { getProvider, toProfiles } from "./config";
import { costOf, estimateUsage } from "./pricing";
import {
  AIRequestError,
  ChatCompletionOptions,
  ChatFinishReason,
  ChatMessage,
  ChatResponseMessage,
  ChatStreamEvent,
  ChatToolCall,
  ChatUsage,
  TranscribeOptions,
  TranscriptSegment,
} from "./types";
import { AiCallStatus, recordAiCall } from "./usage";

const DEFAULT_TIMEOUT_MS = 120_000;
// Reasoning might take awhile
const DEFAULT_IDLE_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_RETRIES = 3;
const MAX_RETRY_DELAY_MS = 8_000;

/* -------------------------------------------------------------------------- */
/* Errors and cancellation                                                    */
/* -------------------------------------------------------------------------- */

const isAbortError = (err: unknown): boolean => {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current; depth++) {
    const name = (current as { name?: unknown }).name;
    if (name === "AbortError" || name === "TimeoutError") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
};

const isNetworkError = (err: unknown): boolean =>
  err instanceof TypeError ||
  (err instanceof Error && err.name === "FetchError");

const isRetryableStatus = (status: number): boolean =>
  status === 408 ||
  status === 409 ||
  status === 425 ||
  status === 429 ||
  status >= 500;

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

const retryDelayMs = (attempt: number, retryAfter: string | null): number => {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
    }
    const date = Date.parse(retryAfter);
    if (!Number.isNaN(date)) {
      return Math.min(Math.max(0, date - Date.now()), MAX_RETRY_DELAY_MS);
    }
  }
  const ceiling = Math.min(500 * 2 ** attempt, MAX_RETRY_DELAY_MS);
  return Math.round(ceiling * (0.5 + Math.random() * 0.5));
};

/* -------------------------------------------------------------------------- */
/* Request construction                                                       */
/* -------------------------------------------------------------------------- */

const buildBody = (
  messages: ChatMessage[],
  options: ChatCompletionOptions,
  model: string,
  stream: boolean,
): string =>
  JSON.stringify({
    model: options.model ?? model,
    messages,
    temperature: options.temperature ?? 0,
    stream,
    ...(options.maxTokens !== undefined
      ? { max_tokens: options.maxTokens }
      : {}),
    // `enabled` alone is not enough for every provider
    ...(options.reasoningEnabled !== undefined ||
    options.reasoningEffort !== undefined ||
    options.reasoningMaxTokens !== undefined
      ? {
          reasoning: {
            ...(options.reasoningEnabled !== undefined
              ? { enabled: options.reasoningEnabled }
              : {}),
            ...(options.reasoningEffort !== undefined
              ? { effort: options.reasoningEffort }
              : {}),
            ...(options.reasoningMaxTokens !== undefined
              ? { max_tokens: options.reasoningMaxTokens }
              : {}),
          },
        }
      : {}),
    // Omitted entirely when empty rather than sent as []
    ...(options.tools?.length
      ? { tools: options.tools, tool_choice: options.toolChoice ?? "auto" }
      : {}),
    ...(stream && options.includeUsage !== false
      ? { stream_options: { include_usage: true } }
      : {}),
    ...options.extraBody,
  });

type Attempt = {
  res: Response;
  controller: AbortController;
  keepAlive: () => void;
  release: () => void;
  readonly timedOut: boolean;
};

const failedResponse = (res: Response, body: string) => {
  const retryAfter = res.headers.get("retry-after");
  // With a time to retry, it's only too much at once
  const isOutOfCredit = res.status === 402 && !retryAfter;
  if (isOutOfCredit) logger.error("AI credit has run out");
  return new AIRequestError(
    `AI request failed (${res.status} ${res.statusText}): ${body.slice(0, 500)}`,
    {
      status: res.status,
      retryable:
        isRetryableStatus(res.status) || (res.status === 402 && !isOutOfCredit),
      requestId: res.headers.get("x-request-id") ?? undefined,
      retryAfter,
    },
  );
};

const openRequest = async (
  messages: ChatMessage[],
  options: ChatCompletionOptions,
  stream: boolean,
): Promise<Attempt> => {
  const { apiKey, baseURL, model } = getProvider(
    ...toProfiles(options.provider),
  );

  const controller = new AbortController();
  const total = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const idle = stream
    ? (options.idleTimeoutMs ?? Math.min(DEFAULT_IDLE_TIMEOUT_MS, total))
    : null;

  let timedOut = false;
  const abortAsTimeout = () => {
    timedOut = true;
    controller.abort();
  };

  const totalTimer = setTimeout(abortAsTimeout, total);
  let idleTimer: ReturnType<typeof setTimeout> | null =
    idle === null ? null : setTimeout(abortAsTimeout, idle);

  const onCallerAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onCallerAbort, { once: true });

  const release = () => {
    clearTimeout(totalTimer);
    if (idleTimer) clearTimeout(idleTimer);
    options.signal?.removeEventListener("abort", onCallerAbort);
  };

  const keepAlive = () => {
    if (idle === null) return;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(abortAsTimeout, idle);
  };

  try {
    if (options.signal?.aborted) throw options.signal.reason;

    const res = await fetch(`${baseURL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: stream ? "text/event-stream" : "application/json",
      },
      body: buildBody(messages, options, model, stream),
      signal: controller.signal,
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      release();
      throw failedResponse(res, body);
    }

    // A streaming request that came back without a body has nothing to read and
    // will not produce one; treat it as the transport failure it is.
    if (stream && !res.body) {
      release();
      throw new AIRequestError("AI response had no body", { retryable: true });
    }

    return {
      res,
      controller,
      keepAlive,
      release,
      get timedOut() {
        return timedOut;
      },
    };
  } catch (err) {
    release();
    throw normalizeError(err, timedOut, options.signal);
  }
};

/**
 * Maps a thrown value onto our error type, keeping cancellation distinguishable
 * from failure
 */
const normalizeError = (
  err: unknown,
  timedOut: boolean,
  signal: AbortSignal | undefined,
): unknown => {
  if (err instanceof AIRequestError) return err;

  if (isAbortError(err) || signal?.aborted) {
    // The caller's own cancellation propagates unchanged, so `signal.reason`
    // survives and downstream `aborted` checks behave as expected.
    if (signal?.aborted && !timedOut) return signal.reason ?? err;
    return new AIRequestError("AI request timed out", { cause: err });
  }

  if (isNetworkError(err)) {
    return new AIRequestError(
      `AI request could not reach the provider: ${(err as Error).message}`,
      { retryable: true, cause: err },
    );
  }

  return err;
};

/**
 * Runs `attempt` until it succeeds, fails unretryably, or runs out of attempts.
 */
const withRetries = async <T>(
  options: Pick<ChatCompletionOptions, "maxRetries" | "signal">,
  attempt: () => Promise<T>,
): Promise<T> => {
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;

  for (let n = 0; ; n++) {
    try {
      return await attempt();
    } catch (err) {
      const retryable = err instanceof AIRequestError && err.retryable;
      if (!retryable || n >= maxRetries || options.signal?.aborted) throw err;

      const delay = retryDelayMs(n, err.retryAfter ?? null);
      logger.warn(
        {
          status: err.status,
          requestId: err.requestId,
          attempt: n + 1,
          delay,
        },
        "AI request failed, retrying",
      );
      await sleep(delay, options.signal);
    }
  }
};

/* -------------------------------------------------------------------------- */
/* Response parsing                                                           */
/* -------------------------------------------------------------------------- */

type WireUsage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cost?: number;
  completion_tokens_details?: { reasoning_tokens?: number };
  prompt_tokens_details?: {
    cached_tokens?: number;
    cache_creation_tokens?: number;
  };
  reasoning_tokens?: number;
  cache_creation_input_tokens?: number;
};

const parseUsage = (usage: WireUsage | null | undefined): ChatUsage | null => {
  if (!usage) return null;
  const reasoningTokens =
    usage.completion_tokens_details?.reasoning_tokens ?? usage.reasoning_tokens;
  const cachedPromptTokens = usage.prompt_tokens_details?.cached_tokens;
  const cacheWriteTokens =
    usage.prompt_tokens_details?.cache_creation_tokens ??
    usage.cache_creation_input_tokens;
  return {
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    totalTokens:
      usage.total_tokens ??
      (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0),
    ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
    ...(cachedPromptTokens !== undefined ? { cachedPromptTokens } : {}),
    ...(cacheWriteTokens !== undefined ? { cacheWriteTokens } : {}),
    ...(usage.cost !== undefined ? { costUsd: usage.cost } : {}),
  };
};

const pickReasoning = (source: {
  reasoning?: string | null;
  reasoning_content?: string | null;
}): string | undefined =>
  source.reasoning ?? source.reasoning_content ?? undefined;

type WireMessage = {
  content?: string | null;
  tool_calls?: ChatToolCall[];
  reasoning?: string | null;
  reasoning_content?: string | null;
};

/** Guarantees `arguments` is a JSON object literal. */
const normalizeToolCalls = (
  calls: ChatToolCall[] | undefined,
): ChatToolCall[] =>
  (calls ?? []).map((call) => {
    const args = call.function?.arguments?.trim();
    return args
      ? call
      : { ...call, function: { ...call.function, arguments: "{}" } };
  });

type WireMeta = {
  id?: string;
  model?: string;
  usage?: WireUsage | null;
};

type WireResponse = WireMeta & {
  choices?: Array<{ message?: WireMessage; finish_reason?: string | null }>;
  error?: { message?: string; code?: string | number };
};

const trackCall = (messages: ChatMessage[], options: ChatCompletionOptions) => {
  // Nothing was sent, so there is nothing to record
  if (options.signal?.aborted) throw options.signal.reason;

  const startedAt = Date.now();
  let model =
    options.model ?? getProvider(...toProfiles(options.provider)).model;
  let providerResponseId: string | null = null;
  let output = "";
  let recorded = false;

  return {
    usage: null as ChatUsage | null,
    read(data: WireMeta) {
      // A router or alias answers with the model it actually picked
      if (data.model) model = data.model;
      if (data.id) providerResponseId = data.id;
      if (data.usage) this.usage = parseUsage(data.usage);
    },
    wrote(text: string) {
      output += text;
    },
    finish(status: AiCallStatus, charged = true) {
      if (recorded) return;
      recorded = true;
      const usage =
        this.usage ??
        (charged ? estimateUsage(messages, options.tools, output) : null);
      recordAiCall({
        profile: options.provider ?? null,
        model,
        status,
        usage,
        tokensEstimated: !this.usage && charged,
        costUsd: usage && costOf(model, usage),
        providerResponseId,
        durationMs: Date.now() - startedAt,
      });
    },
    /** Takes the normalized error, where a timeout wins over a cancellation. */
    fail(err: unknown, charged = true) {
      const cancelled =
        options.signal?.aborted && !(err instanceof AIRequestError);
      this.finish(cancelled ? "cancelled" : "failed", charged);
    },
    /** Failed before a reply began. Only a refusal or no connection is free. */
    failToOpen(err: unknown) {
      const free =
        err instanceof AIRequestError &&
        (err.status !== undefined || err.retryable);
      this.fail(err, !free);
    },
  };
};

const toResponseMessage = (
  message: WireMessage | undefined,
  finishReason: ChatFinishReason | null,
  usage: ChatUsage | null,
): ChatResponseMessage => ({
  content: message?.content?.trim() ?? "",
  toolCalls: normalizeToolCalls(message?.tool_calls),
  reasoning: pickReasoning(message ?? {})?.trim() || null,
  finishReason,
  usage,
  truncated: finishReason === "length",
});

/* -------------------------------------------------------------------------- */
/* Non-streaming                                                              */
/* -------------------------------------------------------------------------- */

const postChat = async (
  messages: ChatMessage[],
  options: ChatCompletionOptions,
): Promise<ChatResponseMessage> => {
  const call = trackCall(messages, options);
  const attempt = await withRetries(options, () =>
    openRequest(messages, options, false),
  ).catch((err) => {
    call.failToOpen(err);
    throw err;
  });

  try {
    const data = (await attempt.res.json()) as WireResponse;
    call.read(data);

    // A 200 carrying an error object. OpenRouter does this when an upstream
    // model fails after the response has already been committed.
    if (data.error) {
      throw new AIRequestError(
        `AI provider returned an error: ${data.error.message ?? "unknown"}`,
        { retryable: true },
      );
    }

    const choice = data.choices?.[0];
    const finishReason = choice?.finish_reason ?? null;
    call.finish("completed");
    return toResponseMessage(choice?.message, finishReason, call.usage);
  } catch (err) {
    // The timer can fire while the body is still being read, so this covers a
    // response that starts arriving and then stalls.
    const error = normalizeError(err, attempt.timedOut, options.signal);
    call.fail(error);
    throw error;
  } finally {
    attempt.release();
  }
};

/* -------------------------------------------------------------------------- */
/* Streaming                                                                  */
/* -------------------------------------------------------------------------- */

type WireDelta = {
  content?: string | null;
  reasoning?: string | null;
  reasoning_content?: string | null;
  tool_calls?: Array<{
    index?: number;
    id?: string;
    type?: "function";
    function?: { name?: string; arguments?: string };
  }>;
};

type WireChunk = WireMeta & {
  choices?: Array<{ delta?: WireDelta; finish_reason?: string | null }>;
  error?: { message?: string; code?: string | number };
};

type PartialToolCall = { id: string; name: string; args: string };

/** Accumulates streamed tool call fragments into whole calls. */
class ToolCallAccumulator {
  private calls: PartialToolCall[] = [];
  private lastIndex = -1;

  /**
   * Applies one delta and reports what changed.
   */
  push(delta: NonNullable<WireDelta["tool_calls"]>[number]): {
    index: number;
    started: boolean;
  } {
    const index =
      delta.index ??
      (delta.function?.name || this.lastIndex < 0
        ? this.calls.length
        : this.lastIndex);
    this.lastIndex = index;

    const existing = this.calls[index];
    const call: PartialToolCall = existing ?? { id: "", name: "", args: "" };
    if (delta.id) call.id = delta.id;
    if (delta.function?.name) call.name = delta.function.name;
    if (delta.function?.arguments) call.args += delta.function.arguments;
    this.calls[index] = call;

    return { index, started: !existing };
  }

  at(index: number): PartialToolCall {
    return this.calls[index] ?? { id: "", name: "", args: "" };
  }

  /**
   * The finished calls.
   */
  toToolCalls(): ChatToolCall[] {
    return this.calls
      .filter((call) => call && call.name)
      .map((call, i) => ({
        id: call.id || `call_${i}`,
        type: "function" as const,
        function: { name: call.name, arguments: call.args.trim() || "{}" },
      }));
  }
}

/**
 * The full streamed response, as events.
 */
export async function* chatCompletionEvents(
  messages: ChatMessage[],
  options: ChatCompletionOptions = {},
): AsyncGenerator<ChatStreamEvent, void, unknown> {
  const call = trackCall(messages, options);
  const attempt = await withRetries(options, () =>
    openRequest(messages, options, true),
  ).catch((err) => {
    call.failToOpen(err);
    throw err;
  });

  let content = "";
  let reasoning = "";
  let finishReason: ChatFinishReason | null = null;
  const toolCalls = new ToolCallAccumulator();
  let sawDone = false;

  try {
    for await (const event of readSseEvents(attempt.res.body!, {
      onActivity: attempt.keepAlive,
      // The same controller the timeouts and the caller's signal both fire, so
      // a stalled body cannot outlive them.
      signal: attempt.controller.signal,
    })) {
      if (event.data === "[DONE]") break;

      let chunk: WireChunk;
      try {
        chunk = JSON.parse(event.data);
      } catch {
        continue;
      }

      call.read(chunk);

      if (chunk.error) {
        throw new AIRequestError(
          `AI provider returned an error mid-stream: ${chunk.error.message ?? "unknown"}`,
          // Mid-stream, so anything already yielded has been seen by the
          // consumer. Retrying here would duplicate it.
          { retryable: false },
        );
      }

      const choice = chunk.choices?.[0];
      if (!choice) continue;
      if (choice.finish_reason) finishReason = choice.finish_reason;

      const delta = choice.delta;
      if (!delta) continue;

      const reasoningDelta = pickReasoning(delta);
      if (reasoningDelta) {
        reasoning += reasoningDelta;
        call.wrote(reasoningDelta);
        yield { type: "reasoning", delta: reasoningDelta };
      }

      if (delta.content) {
        content += delta.content;
        call.wrote(delta.content);
        yield { type: "content", delta: delta.content };
      }

      for (const toolCall of delta.tool_calls ?? []) {
        const { index, started } = toolCalls.push(toolCall);
        call.wrote(toolCall.function?.arguments ?? "");
        const current = toolCalls.at(index);
        yield {
          type: "toolCall",
          index,
          id: current.id,
          name: current.name,
          argumentsSoFar: current.args,
          started,
        };
      }
    }

    sawDone = true;
    const message: ChatResponseMessage = {
      content: content.trim(),
      toolCalls: toolCalls.toToolCalls(),
      reasoning: reasoning.trim() || null,
      finishReason,
      usage: call.usage,
      truncated: finishReason === "length",
    };
    call.finish("completed");
    yield { type: "done", message };
  } catch (err) {
    const error = normalizeError(err, attempt.timedOut, options.signal);
    call.fail(error);
    throw error;
  } finally {
    // Only still open if the consumer stopped reading
    call.finish("cancelled");
    if (!sawDone) attempt.controller.abort();
    attempt.release();
  }
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Drives a stream to completion and returns the assembled message.
 *
 * Preferred over the non-streaming request for anything slow: an idle timeout on
 * a live stream is a far better failure mode than a wall clock on a silent
 * connection, and intermediaries are much less likely to cut it off.
 */
export const collectChatStream = async (
  events: AsyncGenerator<ChatStreamEvent, void, unknown>,
): Promise<ChatResponseMessage> => {
  for await (const event of events) {
    if (event.type === "done") return event.message;
  }
  throw new AIRequestError("AI stream ended without a complete message", {
    retryable: true,
  });
};

/**
 * Sends a chat completion request to the configured provider using the
 * OpenAI-compatible `/chat/completions` endpoint
 */
export const chatCompletion = async (
  messages: ChatMessage[],
  options: ChatCompletionOptions = {},
): Promise<string> => (await chatCompletionMessage(messages, options)).content;

/**
 * As `chatCompletion`, but returns the whole assistant message so a caller can
 * act on tool calls, truncation and usage rather than only prose.
 */
export const chatCompletionMessage = (
  messages: ChatMessage[],
  options: ChatCompletionOptions & { stream?: boolean } = {},
): Promise<ChatResponseMessage> =>
  options.stream === false
    ? postChat(messages, options)
    : collectChatStream(chatCompletionEvents(messages, options));

/**
 * Just the visible text, as it arrives.
 */
export async function* chatCompletionStream(
  messages: ChatMessage[],
  options: ChatCompletionOptions = {},
): AsyncGenerator<string, void, unknown> {
  for await (const event of chatCompletionEvents(messages, options)) {
    if (event.type === "content") yield event.delta;
  }
}

/* -------------------------------------------------------------------------- */
/* Speech to text                                                             */
/* -------------------------------------------------------------------------- */

type WireTranscript = {
  segments?: Array<{
    start?: number;
    end?: number;
    text?: string;
    avg_logprob?: number;
    no_speech_prob?: number;
    compression_ratio?: number;
  }>;
  text?: string;
  usage?: { cost?: number };
  error?: { message?: string };
};

/** Needs a model that returns segments, such as Whisper */
export const transcribeAudio = async (
  wav: Uint8Array<ArrayBuffer>,
  options: TranscribeOptions = {},
): Promise<TranscriptSegment[]> => {
  const { apiKey, baseURL, model } = getProvider(
    ...toProfiles(options.provider),
  );
  if (options.signal?.aborted) throw options.signal.reason;

  const startedAt = Date.now();
  // Charged by length, so there are no tokens to count
  const record = (status: AiCallStatus, costUsd: number | null) =>
    recordAiCall({
      profile: options.provider ?? null,
      model: options.model ?? model,
      status,
      usage: null,
      tokensEstimated: false,
      costUsd,
      providerResponseId: null,
      durationMs: Date.now() - startedAt,
    });

  const data = await withRetries(options, async () => {
    const timeout = AbortSignal.timeout(
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    // Built each time: a sent form can't be sent again
    const form = new FormData();
    form.append("file", new Blob([wav], { type: "audio/wav" }), "audio.wav");
    form.append("model", options.model ?? model);
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "segment");
    try {
      const res = await fetch(`${baseURL}/audio/transcriptions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: options.signal
          ? AbortSignal.any([options.signal, timeout])
          : timeout,
      });
      if (!res.ok) {
        throw failedResponse(res, await res.text().catch(() => ""));
      }
      const body = (await res.json()) as WireTranscript;
      if (body.error) {
        throw new AIRequestError(
          `AI provider returned an error: ${body.error.message ?? "unknown"}`,
          { retryable: true },
        );
      }
      return body;
    } catch (err) {
      throw normalizeError(err, timeout.aborted, options.signal);
    }
  }).catch((err) => {
    const cancelled =
      options.signal?.aborted && !(err instanceof AIRequestError);
    record(cancelled ? "cancelled" : "failed", null);
    throw err;
  });
  record("completed", data.usage?.cost ?? null);

  if (!data.segments?.length) {
    if (!data.text?.trim()) return [];
    throw new AIRequestError("The transcription model doesn't return times");
  }
  return data.segments.map((segment) => ({
    start: Number(segment.start) || 0,
    end: Number(segment.end) || 0,
    text: segment.text?.trim() ?? "",
    avgLogprob: segment.avg_logprob,
    noSpeechProb: segment.no_speech_prob,
    compressionRatio: segment.compression_ratio,
  }));
};
