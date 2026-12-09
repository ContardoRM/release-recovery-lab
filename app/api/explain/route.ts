import { DEFAULT_LIMITS, explainIncident, Limiter, MAX_BODY_BYTES, ResponseCache } from "../../../src/explain";
import { generateWithBedrock } from "../../lib/bedrock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Module-level state lives per server instance. See the Limiter docs.
const limiter = new Limiter(DEFAULT_LIMITS, () => Date.now());
const cache = new ResponseCache(24 * 3_600_000, 200, () => Date.now());

export async function POST(req: Request): Promise<Response> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return Response.json({ error: "body_too_large" }, { status: 413 });

  const clientId = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0]?.trim() || "unknown";
  const outcome = await explainIncident(await req.text(), {
    generate: generateWithBedrock,
    enabled: process.env.EXPLAIN_ENABLED === "true",
    limiter,
    cache,
    clientId,
    // Content-free usage line for logs. Never log prompts, facts or model text.
    onEvent: (e) => console.log(JSON.stringify({ evt: "explain", ...e })),
  });
  return Response.json(outcome.body, { status: outcome.status, headers: { "Cache-Control": "no-store" } });
}
