import type { LLMProvider } from "./provider";
import { MockProvider } from "./mock";

let cached: LLMProvider | null = null;

export async function getProvider(): Promise<LLMProvider> {
  if (cached) return cached;
  const kind = (process.env.AI_PROVIDER ?? "").toLowerCase();
  const hasAnthropicKey = !!process.env.ANTHROPIC_API_KEY;

  if (kind === "anthropic" || (!kind && hasAnthropicKey)) {
    const { AnthropicProvider } = await import("./anthropic");
    cached = new AnthropicProvider();
    return cached;
  }

  cached = new MockProvider();
  return cached;
}
