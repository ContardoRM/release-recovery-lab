// Server-side only. Uses the Amplify Gen 3 Bedrock integration variables.
// BEDROCK_REGION is always set by the integration. BEDROCK_MODEL_ID is set only when the integration
// was created with --arn. Otherwise AI_MODEL_ID (set with `aws amplifygen3 var set`) names the model.
import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { generateText } from "ai";
import type { ModelCall, ModelResult } from "../../src/explain";

export function modelId(): string | undefined {
  return process.env.BEDROCK_MODEL_ID ?? process.env.AI_MODEL_ID;
}

export async function generateWithBedrock(call: ModelCall): Promise<ModelResult> {
  const id = modelId();
  if (!id) throw new Error("No model configured: set BEDROCK_MODEL_ID or AI_MODEL_ID");
  const bedrock = createAmazonBedrock({
    region: process.env.BEDROCK_REGION,
    credentialProvider: fromNodeProviderChain(),
  });
  const { text, usage } = await generateText({
    model: bedrock(id),
    instructions: call.instructions,
    prompt: call.prompt,
    maxOutputTokens: call.maxOutputTokens,
    temperature: 0,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(call.timeoutMs),
  });
  return { text, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens };
}
