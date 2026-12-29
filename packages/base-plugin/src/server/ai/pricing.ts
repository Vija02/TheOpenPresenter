import type { ChatMessage, ChatTool, ChatUsage } from "./types";

type Price = {
  input: number;
  output: number;
  long?: { above: number; input: number; output: number };
};

/** USD per million tokens, at standard list prices. */
const PRICES: Record<string, Price> = {
  // https://platform.claude.com/docs/en/about-claude/pricing
  "claude-fable-5-2": { input: 8, output: 40 },
  "claude-fable-5-1": { input: 10, output: 50 },
  "claude-fable-5": { input: 10, output: 50 },
  "claude-opus-5-6": { input: 4, output: 20 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-opus-4-7": { input: 5, output: 25 },
  "claude-opus-4-6": { input: 5, output: 25 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-sonnet-4-6": { input: 3, output: 15 },
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    long: { above: 100_000, input: 0.5, output: 2.5 },
  },
  "claude-haiku-4-5": { input: 1, output: 5 },

  // https://developers.openai.com/api/docs/pricing
  "gpt-6.3-astra": {
    input: 8,
    output: 40,
    long: { above: 272_000, input: 16, output: 60 },
  },
  "gpt-6.2-astra": {
    input: 8,
    output: 40,
    long: { above: 272_000, input: 16, output: 60 },
  },
  "gpt-6-astra": {
    input: 10,
    output: 50,
    long: { above: 272_000, input: 20, output: 75 },
  },
  "gpt-6.2-sol": {
    input: 2,
    output: 10,
    long: { above: 272_000, input: 4, output: 15 },
  },
  "gpt-6.1-sol": {
    input: 2,
    output: 10,
    long: { above: 272_000, input: 4, output: 15 },
  },
  "gpt-6-sol": {
    input: 2,
    output: 10,
    long: { above: 272_000, input: 4, output: 15 },
  },
  "gpt-6.1-terra": {
    input: 1,
    output: 5,
    long: { above: 272_000, input: 2, output: 7.5 },
  },
  "gpt-6-luna": {
    input: 0.1,
    output: 0.5,
    long: { above: 272_000, input: 0.2, output: 0.75 },
  },
  "gpt-5.6-sol": {
    input: 5,
    output: 30,
    long: { above: 272_000, input: 10, output: 45 },
  },
  "gpt-5.6-terra": {
    input: 2,
    output: 12,
    long: { above: 272_000, input: 4, output: 18 },
  },
  "gpt-5.6-luna": {
    input: 0.2,
    output: 1.2,
    long: { above: 272_000, input: 0.4, output: 1.8 },
  },
  "gpt-5.5": {
    input: 5,
    output: 30,
    long: { above: 272_000, input: 10, output: 45 },
  },
  "gpt-5.5-pro": {
    input: 30,
    output: 180,
    long: { above: 272_000, input: 60, output: 270 },
  },
  "gpt-5.4": {
    input: 2.5,
    output: 15,
    long: { above: 272_000, input: 5, output: 22.5 },
  },
  "gpt-5.4-pro": {
    input: 30,
    output: 180,
    long: { above: 272_000, input: 60, output: 270 },
  },
  "gpt-5.4-mini": { input: 0.75, output: 4.5 },
  "gpt-5.4-nano": { input: 0.2, output: 1.25 },
  "gpt-5.3-codex": { input: 1.75, output: 14 },
  "gpt-5.2": { input: 1.75, output: 14 },
  "gpt-5.2-pro": { input: 21, output: 168 },
  "gpt-5.1": { input: 1.25, output: 10 },
  "gpt-4.1": { input: 2, output: 8 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-4o": { input: 2.5, output: 10 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
};

const UNKNOWN_MODEL_PRICE: Price = { input: 10, output: 50 };

// The dearest kind, kept for an hour
const CACHE_WRITE_MULTIPLIER = 2;

const BYTES_PER_TOKEN = 3;
const TOKENS_PER_IMAGE = 5_000;

const priceOf = (model: string): Price | undefined => {
  const id = model
    .replace(/^.*\//, "")
    .replace(/[:@].*$/, "")
    .replace(/-(\d{8}|\d{4}-\d{2}-\d{2})$/, "");
  return PRICES[id] ?? PRICES[id.replace(/\./g, "-")];
};

export const costOf = (model: string, usage: ChatUsage): number => {
  const known = priceOf(model);
  if (!known && usage.costUsd != null) return usage.costUsd;

  const price = known ?? UNKNOWN_MODEL_PRICE;
  const cacheWrites = usage.cacheWriteTokens ?? 0;
  const inputSize =
    usage.promptTokens + cacheWrites + (usage.cachedPromptTokens ?? 0);
  const rate = price.long && inputSize > price.long.above ? price.long : price;

  const input = usage.promptTokens + cacheWrites * CACHE_WRITE_MULTIPLIER;
  return (
    (input * rate.input + usage.completionTokens * rate.output) / 1_000_000
  );
};

/** For a call that ended before the provider said what it used. */
export const estimateUsage = (
  messages: ChatMessage[],
  tools: ChatTool[] | undefined,
  output: string,
): ChatUsage => {
  let images = 0;
  const prompt = JSON.stringify({ messages, tools }, (key, value) => {
    if (key !== "image_url") return value;
    images += 1;
    return undefined;
  });
  const promptTokens =
    Math.ceil(Buffer.byteLength(prompt) / BYTES_PER_TOKEN) +
    images * TOKENS_PER_IMAGE;
  const completionTokens = Math.ceil(
    Buffer.byteLength(output) / BYTES_PER_TOKEN,
  );
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
};
