import Anthropic from "@anthropic-ai/sdk";
import type {
  LLMProvider,
  ProviderResult,
  ScoringInput,
  OutreachInput,
} from "./provider";
import {
  ScoringResultSchema,
  ParsedJDSchema,
  OutreachResultSchema,
  type ScoringResult,
  type ParsedJD,
  type OutreachResult,
} from "./schemas";
import {
  SCORING_SYSTEM_PROMPT,
  SCORING_PROMPT_VERSION,
  buildScoringUserPrompt,
} from "./prompts/scoring";
import {
  JD_EXTRACT_SYSTEM_PROMPT,
  JD_EXTRACT_PROMPT_VERSION,
  buildJdExtractUserPrompt,
} from "./prompts/jd-extract";
import {
  OUTREACH_SYSTEM_PROMPT,
  OUTREACH_PROMPT_VERSION,
  buildOutreachUserPrompt,
} from "./prompts/outreach";

const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-6";

function makeClient() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  return new Anthropic({ apiKey });
}

const SCORING_TOOL = {
  name: "return_assessment",
  description: "Return the candidate assessment as structured JSON.",
  input_schema: {
    type: "object" as const,
    required: [
      "factorScores",
      "recommendation",
      "confidence",
      "gateStatus",
      "strengths",
      "gaps",
      "redFlags",
      "missingInfo",
      "reasoningSummary",
      "clientSubmitText",
      "clientRejectText",
    ],
    properties: {
      factorScores: {
        type: "object",
        additionalProperties: {
          type: "object",
          required: ["score", "evidence", "gaps", "applicable"],
          properties: {
            score: { type: "number", minimum: 0, maximum: 100 },
            evidence: { type: "array", items: { type: "string" } },
            gaps: { type: "array", items: { type: "string" } },
            applicable: { type: "boolean" },
          },
        },
      },
      recommendation: {
        type: "string",
        enum: ["advance", "review_manually", "hold", "reject"],
      },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      gateStatus: { type: "string", enum: ["meets", "borderline", "misses"] },
      strengths: { type: "array", items: { type: "string" }, maxItems: 10 },
      gaps: { type: "array", items: { type: "string" }, maxItems: 10 },
      redFlags: { type: "array", items: { type: "string" }, maxItems: 10 },
      missingInfo: { type: "array", items: { type: "string" }, maxItems: 10 },
      reasoningSummary: { type: "string", maxLength: 2000 },
      clientSubmitText: { type: "string", maxLength: 3000 },
      clientRejectText: { type: "string", maxLength: 3000 },
    },
  },
};

const JD_EXTRACT_TOOL = {
  name: "return_parsed_jd",
  description: "Return the parsed job description fields.",
  input_schema: {
    type: "object" as const,
    required: [
      "requiredSkills",
      "niceToHave",
      "minYears",
      "seniority",
      "location",
      "remotePolicy",
      "workingHours",
      "locationIsHardConstraint",
      "qualifications",
      "domains",
    ],
    properties: {
      requiredSkills: { type: "array", items: { type: "string" } },
      niceToHave: { type: "array", items: { type: "string" } },
      minYears: { type: ["number", "null"] },
      seniority: { type: ["string", "null"] },
      location: { type: ["string", "null"] },
      remotePolicy: {
        type: "string",
        enum: ["onsite", "hybrid", "remote", "unspecified"],
      },
      workingHours: { type: ["string", "null"] },
      locationIsHardConstraint: { type: "boolean" },
      qualifications: { type: "array", items: { type: "string" } },
      domains: { type: "array", items: { type: "string" } },
    },
  },
};

const OUTREACH_TOOL = {
  name: "return_outreach",
  description: "Return the outreach drafts.",
  input_schema: {
    type: "object" as const,
    required: [
      "subjectOptions",
      "primaryEmail",
      "followupEmail",
      "personalizationBullets",
    ],
    properties: {
      subjectOptions: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 5 },
      primaryEmail: { type: "string" },
      followupEmail: { type: "string" },
      personalizationBullets: {
        type: "array",
        items: { type: "string" },
        minItems: 1,
        maxItems: 8,
      },
    },
  },
};

async function callTool<T>(args: {
  system: string;
  user: string;
  tool: { name: string; input_schema: unknown; description: string };
  parse: (raw: unknown) => T;
  promptVersion: string;
  temperature: number;
  cacheSystem?: boolean;
}): Promise<ProviderResult<T>> {
  const client = makeClient();
  const started = Date.now();

  const systemBlocks = args.cacheSystem
    ? [
        {
          type: "text" as const,
          text: args.system,
          cache_control: { type: "ephemeral" as const },
        },
      ]
    : args.system;

  const response = await client.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: 2048,
    temperature: args.temperature,
    system: systemBlocks as never,
    tools: [args.tool as never],
    tool_choice: { type: "tool", name: args.tool.name } as never,
    messages: [{ role: "user", content: args.user }],
  });

  const block = response.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") {
    throw new Error("Provider did not return a tool_use block");
  }

  const value = args.parse(block.input);
  const latencyMs = Date.now() - started;

  return {
    value,
    meta: {
      provider: "anthropic",
      model: response.model,
      promptVersion: args.promptVersion,
      tokensIn: response.usage.input_tokens,
      tokensOut: response.usage.output_tokens,
      latencyMs,
      costUsd: null,
      rawResponse: response,
    },
  };
}

export class AnthropicProvider implements LLMProvider {
  name = "anthropic";

  async scoreCandidate(
    input: ScoringInput,
  ): Promise<ProviderResult<ScoringResult>> {
    return callTool({
      system: SCORING_SYSTEM_PROMPT,
      user: buildScoringUserPrompt({
        jdTitle: input.jd.title,
        jdRawText: input.jd.rawText,
        parsed: input.jd.parsed,
        candidate: {
          fullName: input.candidate.fullName,
          currentTitle: input.candidate.currentTitle,
          yearsExperience: input.candidate.yearsExperience,
          location: input.candidate.location,
          resumeText: input.candidate.resumeText,
          experienceItems: input.candidate.experienceItems,
          headline: input.candidate.headline,
          resumeSourceKind: input.candidate.resumeSourceKind,
        },
        derived: input.derived,
        rules: input.rules,
      }),
      tool: SCORING_TOOL,
      parse: (raw) => ScoringResultSchema.parse(raw),
      promptVersion: SCORING_PROMPT_VERSION,
      temperature: 0.2,
      cacheSystem: true,
    });
  }

  async extractJobDescription(
    rawText: string,
  ): Promise<ProviderResult<ParsedJD>> {
    return callTool({
      system: JD_EXTRACT_SYSTEM_PROMPT,
      user: buildJdExtractUserPrompt(rawText),
      tool: JD_EXTRACT_TOOL,
      parse: (raw) => ParsedJDSchema.parse(raw),
      promptVersion: JD_EXTRACT_PROMPT_VERSION,
      temperature: 0.1,
    });
  }

  async draftOutreach(
    input: OutreachInput,
  ): Promise<ProviderResult<OutreachResult>> {
    return callTool({
      system: OUTREACH_SYSTEM_PROMPT,
      user: buildOutreachUserPrompt(input),
      tool: OUTREACH_TOOL,
      parse: (raw) => OutreachResultSchema.parse(raw),
      promptVersion: OUTREACH_PROMPT_VERSION,
      temperature: 0.7,
    });
  }
}
