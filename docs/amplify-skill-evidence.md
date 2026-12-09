# aws-amplify v3 skill: installation and use (sanitized)

This is a public, edited summary. Account identifiers, profile names, local paths and raw command output are omitted on purpose.

## Installation

Installed from the AWS Agent Toolkit, following the AWS docs page "Deploy with AI coding agents":

```bash
aws agent-toolkit add-skill --skill-name aws-amplify
```

The installer reported `aws-amplify (v3)` installed for each supported agent, including Kiro. The skill directory contains `SKILL.md`, a `references/` folder of about 100 guides, and a metadata file with `{"version": "v3"}`. The `aws amplifygen3` commands require AWS CLI 2.43.0 or newer, so an older CLI must be updated first.

## Decisions the skill guided

| Skill guidance | Applied as |
|---|---|
| Bedrock examples use AI SDK major 7 with `@ai-sdk/amazon-bedrock` | `ai@7.x` and `@ai-sdk/amazon-bedrock@5.x` in `package.json` |
| The provider needs the integration region and a Node credential provider chain | `app/lib/bedrock.ts` uses `BEDROCK_REGION` and `fromNodeProviderChain()` |
| AI SDK 7 option names | `maxOutputTokens` and `instructions` |
| Model id comes from `BEDROCK_MODEL_ID` when the integration pins one, otherwise a variable | `BEDROCK_MODEL_ID`, falling back to `AI_MODEL_ID` |
| Use an inference profile id for profile-only models | Runbook note, not hard-coded |
| Every deployment URL, preview included, is public and billable | Explain endpoint gated by `EXPLAIN_ENABLED`, request size limit, rate limiter, response cache, fixed fallback |
| The Next.js adapter needs `next` 15.5.15+ or 16.2+ | `next@16.x` |
| Integration variables are server-side only | No `NEXT_PUBLIC_*` variables. The route uses the `nodejs` runtime |
| Ask before production, IAM or billable changes | Public demo stays on `preview` with `EXPLAIN_ENABLED=false` |
| Environments declared in `amplify.jsonc` | `production` and `preview`, deploy output in `.amplify` |

## Verification

Environment variable names and the `EXPLAIN_ENABLED=false` setting on `preview` were checked with read-only `aws amplifygen3` commands. Values were masked and not stored.
