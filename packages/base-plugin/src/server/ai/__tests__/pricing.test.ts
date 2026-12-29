import { describe, expect, it } from "vitest";

import { costOf, estimateUsage } from "../pricing";

const usage = { promptTokens: 44, completionTokens: 5, totalTokens: 49 };

describe("costOf", () => {
  it("matches what OmniRoute charged for the same call", () => {
    expect(costOf("claude-opus-5-5", usage)).toBeCloseTo(0.000276, 10);
  });

  it.each([
    "anthropic/claude-opus-5.5",
    "cc/claude-opus-5-5",
    "claude-opus-5-5-20260901",
    "claude-opus-5-5:nitro",
  ])("knows %s", (model) => {
    expect(costOf(model, usage)).toBeCloseTo(0.000276, 10);
  });

  it.each(["gpt-5.4", "openai/gpt-5.4", "gpt-5.4-2026-03-05"])(
    "knows %s",
    (model) => {
      expect(costOf(model, usage)).toBeCloseTo(0.000185, 10);
    },
  );

  it("does not mistake a smaller model for its larger sibling", () => {
    expect(costOf("gpt-5.4-mini", usage)).toBeCloseTo(0.0000555, 10);
  });

  it.each([
    ["gpt-5.4", 272_000, 0.68, 1.36],
    ["claude-haiku-5-5", 100_000, 0.01, 0.05],
  ])("charges %s more past %d tokens", (model, limit, at, past) => {
    const prompt = (promptTokens: number) =>
      costOf(model, {
        promptTokens,
        completionTokens: 0,
        totalTokens: promptTokens,
      });
    expect(prompt(limit)).toBeCloseTo(at, 4);
    expect(prompt(limit + 1)).toBeCloseTo(past, 4);
  });

  it("adds cache writes on top", () => {
    expect(
      costOf("claude-opus-5-5", { ...usage, cacheWriteTokens: 1_000_000 }),
    ).toBeCloseTo(8.000276, 6);
  });

  it("trusts the provider for a model it has no price for", () => {
    expect(costOf("deepseek/v4", { ...usage, costUsd: 0.01 })).toBe(0.01);
  });

  it("assumes an unknown model is expensive", () => {
    expect(costOf("mystery", usage)).toBeGreaterThan(
      costOf("claude-opus-5-5", usage),
    );
  });
});

describe("estimateUsage", () => {
  it("counts an image as an image, not as its base64", () => {
    const { promptTokens } = estimateUsage(
      [
        {
          role: "user",
          content: [
            { type: "text", text: "hi" },
            { type: "image_url", image_url: { url: "x".repeat(3_000_000) } },
          ],
        },
      ],
      undefined,
      "",
    );
    expect(promptTokens).toBeGreaterThan(5_000);
    expect(promptTokens).toBeLessThan(6_000);
  });
});
