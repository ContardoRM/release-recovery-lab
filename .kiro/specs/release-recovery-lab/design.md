# Release Recovery Lab: Implementation Plan and Design

## 1. Stack decision

| Option | Fit |
|---|---|
| Vite + React + TypeScript, static SPA | Chosen. No backend is needed because all behavior is simulated. Small bundle, fast tests, deploys as static files. |
| Next.js with SSR | Not needed. Adds an adapter and server runtime with no benefit here. |
| Amplify Gen 3 backend (managed Postgres, auth) | Not needed for one offline incident. Can be added later for saved results (see section 7). |

Amplify guidance used (AWS Amplify skill, retrieved through the AWS MCP `retrieve_skill` tool, since it is not installed locally):
- Gen 3 is the default for a new project with no `amplify.jsonc`.
- Vite uses `output_directory: dist`, no adapter.
- A single-page app with client routes needs `"spa_fallback": "/index.html"` in `amplify.jsonc`.
- Credentials check: `aws amplifygen3 app list`. First deploy goes to `preview`. A `production` deploy happens only after the user says yes.
- Headers (CSP, X-Frame-Options) cannot be set in `amplify.jsonc` and a plain Vite site cannot set them. Record this as a known gap (section 8).
- Before first deploy run `aws amplifygen3 app get --app release-recovery-lab` to confirm the name is not an existing app we did not create.

## 2. Project layout

```
release-recovery-lab/
  amplify.jsonc                 created by `aws amplifygen3 create`
  index.html
  package.json
  src/
    main.tsx
    App.tsx
    strings.ts                  all user-visible English text
    sim/
      types.ts                  State, Action, Event, Check types
      scenario.ts               initial state, evidence text, constants
      engine.ts                 pure function: step(state, action) -> state
      checks.ts                 check definitions and result rules
      debrief.ts                builds debrief from final state
      engine.test.ts
    ui/
      Briefing.tsx
      MetricsPanel.tsx          SVG line charts plus a text table
      EventsPanel.tsx
      NotesPanel.tsx
      ActionBar.tsx
      OutcomeNote.tsx           aria-live region
      VerifyStep.tsx            check selection and results
      Debrief.tsx
    styles.css
  .kiro/specs/release-recovery-lab/
```

## 3. Simulation model

The engine is a pure, deterministic reducer with no timers and no randomness. Time advances only when an action is taken.

### 3.1 State

```ts
type State = {
  minute: number;               // minutes since the 25% stage began
  stage: 25 | 50 | 100;         // share of pods on v2.41.0
  rolloutHeld: boolean;
  version: "mixed" | "v2.40.3" | "v2.41.0" | "v2.41.1";
  dualWrite: boolean;           // writes slot_ref and delivery_slots
  backfillDone: boolean;
  downMigrationRun: boolean;
  nullSlotRefs: number;         // orders missing slot_ref
  errorRate: number;            // percent
  p95Ms: number;
  dataLossOrders: number;
  decisionsLeft: number;        // starts at 6
  history: Sample[];            // for charts
  events: Event[];
  opened: Set<EvidenceId>;
  log: ActionId[];
};
```

### 3.2 Baseline at start (minute 0, 25% stage)

| Value | Start |
|---|---|
| errorRate | 0.4% before rollout, 6.1% when the player first sees the screen (minute 12) |
| p95Ms | 310 (baseline 240) |
| nullSlotRefs | 1,840 |
| stage | 25 |

Per-step drift while `dualWrite` is false and v2.41.0 pods exist: `nullSlotRefs += 420 * (share of v2.41.0 pods)`, scaled by stage.

### 3.3 Actions and effects (one step = 5 simulated minutes)

| Action | Available when | Effect |
|---|---|---|
| `pause` | rollout not held, version mixed | `rolloutHeld = true`. Stage stays. nullSlotRefs keeps growing at the current stage rate. errorRate holds near current value. |
| `rollback` | version mixed or v2.41.0 | `version = v2.40.3`, new bad rows stop. nullSlotRefs stops growing. errorRate drops to about 2.4%, the share of requests that touch existing rows with null `slot_ref`. |
| `fixForward` | not already v2.41.1 | First step: hotfix builds and canaries, no change except an event. Second step: `v2.41.1` lands with `dualWrite = true`. New bad rows stop. Errors on old pods remain on existing rows. |
| `runBackfill` | after rollback or hotfix landed | nullSlotRefs falls to 0 over two steps. errorRate falls below 0.6%. |
| `runDownMigration` | after rollback | Trap. Drops `delivery_slots`. `dataLossOrders = count of bookings made since minute 0`. errorRate looks low, data loss recorded. |
| `resumeRollout` | held, before recovery | Stage advances. Without dualWrite it worsens everything. |
| `waitAndWatch` | any | Time advances with no change, current drift continues. |

If the player rolls back and then also chooses fixForward, the engine rejects it as unavailable and the UI hides it.

### 3.4 Check results

Each check returns `pass`, `fail`, or `warn` plus a one-line result string, computed from final state.

| Group | Check | Pass rule |
|---|---|---|
| Service | Error rate under 1% for 10 minutes | `errorRate < 1` |
| Service | p95 within 10% of baseline | `p95Ms <= 264` |
| Service | Synthetic checkout on old and new pods | passes if no pods mixed, or if `dualWrite` or `backfillDone` |
| Data | Null `slot_ref` count for orders since minute 0 | `nullSlotRefs == 0` |
| Data | `orders` count equals `delivery_slots` bookings | fail if `downMigrationRun` |
| Data | Sample 50 affected orders readable by running version | pass if backfillDone |
| Distractor | CPU usage on pods | always pass, adds no information |
| Distractor | Restart all pods | warn, "does not address the cause" |

### 3.5 Debrief rules

Built from the final state and the log. It reports: path taken, minutes to recovery, orders affected (peak `nullSlotRefs`), data loss, checks run and missed, and the decision result. The strongest-path explanation is a fixed paragraph, under 150 words.

Strongest path (documented, one of several acceptable): rollback or pause, then fix forward or run backfill, then verify both check groups.

## 4. UI plan

- One page, three zones: briefing (top), evidence tabs and charts (center), action bar and outcome note (bottom).
- Steps: Briefing, Investigate, Decide (repeat), Verify, Debrief.
- Charts are small inline SVG. Each has a text table alternative.
- A persistent "Simulation: no real systems are touched" banner.
- Palette and type chosen for AA contrast, a calm control-room look with no copied branding.

## 5. Task plan

1. **Scaffold.** Vite React TS app, ESLint, Vitest. `npm run build` passes.
2. **Engine and tests.** Types, scenario data, reducer, checks, debrief. Tests for AC4 to AC7, AC9, AC11, AC12.
3. **Evidence UI.** Briefing, metrics, events, notes with opened markers (R1 to R5).
4. **Decision UI.** Action bar, outcome notes, state-dependent actions (R6 to R11).
5. **Verify and debrief UI.** Check selection gate, results, debrief, play again (R12 to R18).
6. **Accessibility pass.** Keyboard walkthrough, contrast check with an automated tool, `aria-live` verification.
7. **Amplify setup.** `aws amplifygen3 app list`, `aws amplifygen3 create --name release-recovery-lab`, confirm `deploy` block uses `dist`, add `spa_fallback`.
8. **Preview deploy.** Run `npm run build`, then `aws amplifygen3 deploy` (preview). Play through on the printed URL (AC16).
9. **Production deploy.** Only after the user explicitly approves.

## 6. Test plan

- Unit: engine reducer paths, determinism (same log twice gives equal state), check results.
- Component: action availability by state, verify gate (AC10).
- Manual: keyboard-only run, network tab shows no calls except static assets (AC8), screen reader check of outcome notes.
- Automated accessibility: axe-core on each step.

## 7. Later options (not in this spec)

Saved results and team sessions could use the Amplify Gen 3 managed backend with sign-in and row level security. Not needed for one incident.

## 8. Risks and open points

- **Headers gap.** A plain Vite site on Amplify cannot set CSP or X-Frame-Options. If this matters for judging, switch to Next.js static export with `headers()`, or accept the gap and document it.
- **Credentials.** `aws amplifygen3 app list` must succeed before deploy. If not, run `aws login`.
- **Scenario realism.** Have one on-call engineer read the migration notes and confirm they are plausible and do not give away the answer.
- **Name collision.** Check the app name is free before first deploy.

## 9. Milestone 1 clarifications (supersede sections 3.1 to 3.4 where they differ)

### 9.1 What Pause does

Pause freezes rollout progress only. It does not stop `v2.41.0` from serving traffic. Pods already on `v2.41.0` keep writing orders without `slot_ref` while `slot_v2` is on and no hotfix has landed.

- The rollout stays at its current stage instead of advancing one stage per step.
- New affected rows keep being created at the rate for that stage (420 per step at 25%).
- Rows missing `slot_ref` and orders ever affected keep growing.
- The error rate plateaus, because it saturates once the rows live traffic touches are all affected (see 9.2). A flat error rate does not mean the data problem has stopped.

### 9.2 Separate outcomes

The engine tracks these separately and the debrief reports them separately.

| Outcome | Field | Changes when |
|---|---|---|
| Rollout state | `rollout.status`, `rollout.stage`, `newPodsVersion`, `hotfixStatus` | pause, resume, rollback, hotfix landing, auto-advance |
| New affected rows being created | `isCreatingNewAffectedRows` = no dual write and stage above 0 | rollback (immediately), hotfix landing (end of its second step) |
| Existing rows missing `slot_ref` | `missingSlotRefs` (and `affectedOrdersEver`, which never decreases) | grows while rows are created, shrinks only through backfill |
| Booking loss | `bookingsLost` | only through the down-migration |

`errorRate` and `p95Ms` are readings derived only from `missingSlotRefs`: `touch = min(1, missing / 2000)`, `errorRate = 0.4 + 6.2 * touch`, `p95 = 240 + 76 * touch`. At the start (1,840 rows) this gives 6.1% and 310 ms, and the maximum is 6.6% and 316 ms.

### 9.3 Step order (one step = 5 simulated minutes, one decision)

1. Apply the action's immediate effect. Rollback sets stage 0 at once. Backfill takes a snapshot of the rows missing at that moment.
2. Create new affected rows for the step if the pods still write without `slot_ref`.
3. Advance the hotfix. It lands at the end of the step after the one in which it was chosen.
4. Advance the backfill. Pass 1 repairs half the snapshot, pass 2 the rest. Rows created after the snapshot stay missing.
5. If the rollout is `progressing`, advance one stage (25, 50, 100).
6. Advance time, recompute metrics, append a history sample.

### 9.4 Changes from sections 3.2 to 3.4

- **Rollback no longer lowers the error rate to 2.4%.** It stops growth only. Errors stay near the same level until the backfill runs.
- **Backfill is available at any time** while rows are missing and no pass is running, not only after a rollback or hotfix. It does not resolve the incident while rows are still being created.
- **Down-migration loses `missingSlotRefs` bookings at the moment it runs**, not all bookings since minute 0. After a finished backfill it loses none. It is offered only after a rollback and not during a backfill pass.
- **After a down-migration `missingSlotRefs` becomes 0** because the data is gone. The error rate drops and the service looks healthy. Only `data.reconcile` and `data.sample` expose the loss.
- **Start minute is 15**, not 12, to align with 5-minute steps.
- **`waitAndWatch` does not freeze the rollout.** Drift follows the rollout state.
- **Hotfix landing** sets dual write on and the new pods to `v2.41.1`. It does not repair existing rows.
- **Pause first does not reduce rows when the hotfix lands within two steps.** It costs a decision step. `fixForward` alone and `pause` then `fixForward` both end with 1,260 new rows.
- **Check list.** Service: error rate under 1% for two consecutive samples (one sample gives a warning), p95 within 264 ms, synthetic checkout. Data: null count (fails while rows are still being created), reconcile, sample. Distractors: CPU (pass, no information), restart pods (warn).
- **Recovery decision opens** when error rate is under 1% and p95 is at most 264 ms, or when the 6 decisions are used. A healthy-looking state after the down-migration therefore opens it.
- **Verdicts:** `recovered_verified`, `premature_recovery`, `data_loss` (takes precedence), `monitoring_with_open_issues`, `monitoring_after_recovery`, `resume_safe`, `resume_unsafe`. An issue is "missed" when no selected check would reveal it.

### 9.5 Open items

- Gen 3 response headers (CSP, X-Frame-Options) stay open for the hosting milestone. Vite is kept for this milestone.
- The seeded history before minute 15 is narrative only and is not produced by the engine.
