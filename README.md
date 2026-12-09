# Release Recovery Lab

A browser simulator where on-call engineers and release leads practice the hardest call in a bad rollout: **pause, roll back, or fix forward**. The incident is fictional and fully simulated, and the run ends with a debrief of the checks you should do before declaring "recovered".

Built for the AWS Amplify Your Ideas competition (category: workplace efficiency).

- **Live app:** https://preview-mqnp--release-recovery-lab.amplify.app
- **Demo video:** https://youtu.be/ymQMxkHfbZM

## The scenario

Harborline, a grocery delivery company, is rolling out `slot-api` v2.41.0 in stages (25%, 50%, 100%) together with database migration `0147`. After the first stage, checkout errors climb. No single action recovers the system. You read signals (metrics, deployment timeline, migration notes), choose actions, and verify the result. Several paths work, each with different costs. See [requirements](.kiro/specs/release-recovery-lab/requirements.md) and [design](.kiro/specs/release-recovery-lab/design.md).

## Run it locally

Requirements: Node.js 20+ and npm.

```bash
npm ci
npm run dev          # Next.js dev server on http://localhost:3000 (play at /play)
```

Production build served locally:

```bash
npm run build
npm start
```

The simulator is deterministic and needs no AWS credentials. The optional "explain" endpoint (`/api/explain`, Amazon Bedrock) is **disabled by default** (`EXPLAIN_ENABLED` is not `true`) and falls back to fixed text.

## Checks and tests

```bash
npm run typecheck    # tsc for the Vite and Next configs
npm run lint         # eslint
npm test             # vitest unit tests (simulation engine, view models, explain guardrails)
npm run build        # next build
```

End-to-end tests (Playwright with Google Chrome installed) run against a production build, so build first:

```bash
npm run build
npm run e2e
# or against a deployed URL:
E2E_BASE_URL=https://preview-mqnp--release-recovery-lab.amplify.app npm run e2e
```

## Configuration

No secrets belong in this repository. Server-side variables are set in the hosting environment only:

| Variable | Purpose |
|---|---|
| `EXPLAIN_ENABLED` | `true` enables the Bedrock explanation endpoint. Off by default. |
| `BEDROCK_REGION`, `BEDROCK_MODEL_ID` | Set by the Amplify Bedrock integration when used. |
| `AI_MODEL_ID` | Model id fallback when the integration does not pin one. |

## Deployed with AWS Amplify (Gen 3)

The app is a Next.js 16 app deployed with the `aws-amplify` v3 agent skill and the `aws amplifygen3` CLI. `amplify.jsonc` defines two environments, `production` and `preview`, and the deploy commands (`npm ci`, then the Amplify Next.js adapter, output in `.amplify`). The public demo runs on the `preview` environment with `EXPLAIN_ENABLED=false`. Details of what the skill guided: [docs/amplify-skill-evidence.md](docs/amplify-skill-evidence.md).

## Project layout

- `src/sim`: pure simulation engine, scenario and debrief logic
- `src/view`: view models for the UI
- `src/explain`: bounded, validated explanation layer with deterministic fallback
- `app`: Next.js routes and components
- `e2e`: Playwright tests
- `exploration`: early UI route experiments, kept for reference
