import { describe, expect, it } from "vitest";
import { lineModels, MODEL_LINES, modelLineOf } from "./model-lines.js";
import { LLMGW } from "./testing/llmgw-models.js";

describe("modelLineOf", () => {
  it("reads the line and version from each family's IDs", () => {
    expect(modelLineOf("claude-fable-5-2")).toEqual({ line: "claude-fable", version: [5, 2] });
    expect(modelLineOf("claude-opus-5")).toEqual({ line: "claude-opus", version: [5] });
    expect(modelLineOf("gpt-6.3-astra")).toEqual({ line: "gpt-astra", version: [6, 3] });
    expect(modelLineOf("gpt-6-luna")).toEqual({ line: "gpt-luna", version: [6] });
    expect(modelLineOf("gemini-4-carbon")).toEqual({ line: "gemini-carbon", version: [4] });
    expect(modelLineOf("gemini-3.5-flash-lite")).toEqual({
      line: "gemini-flash-lite",
      version: [3, 5],
    });
    expect(modelLineOf("deepseek-v4-pro")).toEqual({ line: "deepseek-pro", version: [4] });
    expect(modelLineOf("deepseek-flash")).toEqual({ line: "deepseek-flash", version: [] });
  });

  it("leaves out dated snapshots, variants and other models", () => {
    for (const id of [
      "claude-haiku-4-5-20251001",
      "claude-opus-4-20250514",
      "claude-opus-6-preview",
      "gpt-6.4-astra-mini",
      "gpt-6.3",
      "gemini-3.1-pro-preview",
      "gemini-3-flash-preview",
      "deepseek-chat",
      "qwen3:30b",
      "anthropic/claude-opus-5-5",
    ]) {
      expect(modelLineOf(id), id).toBeNull();
    }
  });

  it("knows every line it can return", () => {
    for (const id of LLMGW) {
      const parsed = modelLineOf(id);
      if (parsed) expect(MODEL_LINES[parsed.line], id).toBeDefined();
    }
  });
});

describe("lineModels", () => {
  it("lists a line's models newest first", () => {
    expect(lineModels("claude-fable", LLMGW)).toEqual([
      "claude-fable-5-2",
      "claude-fable-5-1",
      "claude-fable-5",
    ]);
    expect(lineModels("claude-opus", LLMGW)).toEqual([
      "claude-opus-5-5",
      "claude-opus-5",
      "claude-opus-4-8",
      "claude-opus-4-7",
      "claude-opus-4-6",
      "claude-opus-4-5",
    ]);
    expect(lineModels("gpt-astra", LLMGW)).toEqual([
      "gpt-6.3-astra",
      "gpt-6.2-astra",
      "gpt-6-astra",
    ]);
    expect(lineModels("gpt-luna", LLMGW)).toEqual(["gpt-6-luna", "gpt-5.6-luna"]);
    // Flash Lite is its own line, never taken for Flash.
    expect(lineModels("gemini-flash", LLMGW)).toEqual(["gemini-3.8-flash", "gemini-3.6-flash"]);
    expect(lineModels("deepseek-pro", LLMGW)).toEqual(["deepseek-v4-pro"]);
  });

  it("puts a new version first the day llmgw lists it", () => {
    const later = [...LLMGW, "claude-fable-5-10", "gpt-7-astra", "deepseek-v5-flash"];
    expect(lineModels("claude-fable", later)[0]).toBe("claude-fable-5-10");
    expect(lineModels("gpt-astra", later)[0]).toBe("gpt-7-astra");
    // A versioned Flash comes before the unversioned one.
    expect(lineModels("deepseek-flash", later)).toEqual(["deepseek-v5-flash", "deepseek-flash"]);
  });

  it("returns nothing for a line llmgw doesn't list", () => {
    expect(lineModels("claude-fable", ["claude-opus-5-5"])).toEqual([]);
  });
});
