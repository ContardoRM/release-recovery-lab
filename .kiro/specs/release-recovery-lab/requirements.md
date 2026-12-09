# Release Recovery Lab: Requirements

Competition: AWS Amplify Your Ideas, category #workplace-efficiency.
Scope of this spec: one playable incident, English only, fully simulated.

## 1. Purpose

On-call engineers and release leads rarely get to practice the decision that matters most in a bad rollout: pause, roll back, or fix forward. Release Recovery Lab lets them practice that decision on a safe, simulated incident and ends with the checks they should run before saying "recovered".

## 2. Users

- On-call engineer: needs practice reading signals under time pressure.
- Release lead: needs a shared, low-stakes way to discuss rollback versus fix-forward trade-offs with a team.

## 3. The incident (original scenario)

**Company and service.** Harborline, a grocery delivery company. The service is `slot-api`, which books customer delivery windows ("slots") at checkout.

**Story.** Release `v2.41.0` of `slot-api` is rolling out in stages (25%, 50%, 100%). It ships with database migration `0147_split_delivery_slots`. After the 25% stage, checkout errors rise from 0.4% to about 6% and keep climbing as the rollout moves to 50%.

**Hidden cause (revealed only through evidence and consequences).** Migration 0147 added a new `delivery_slots` table and a cutover flag `slot_v2`. With the flag on, `v2.41.0` writes only to `delivery_slots` and stops populating the legacy column `orders.slot_ref`. `v2.40.3` pods still read `orders.slot_ref`, so they fail on orders created by `v2.41.0`. The backfill job `0147b` that copies slot data back to `slot_ref` was written but never scheduled. The migration is additive and is not reversible without data loss (dropping `delivery_slots` would delete bookings).

**Trade-offs the player must discover.**

| Choice | What it fixes | What it leaves |
|---|---|---|
| Pause rollout | Stops spread to more pods | Existing v2.41.0 pods keep writing bad rows. Errors plateau, not recover. |
| Roll back to v2.40.3 | Stops new bad rows | Old code now fails on rows already missing `slot_ref`. Needs backfill to fully recover. Must not run the down-migration. |
| Fix forward (`v2.41.1` re-enables dual write, then run backfill `0147b`) | Fixes both new and old rows | Slower to start. Riskier if the hotfix is untested. |

No single action alone reaches full recovery. The best path combines stopping the spread, restoring `slot_ref` coverage, and verifying. Several paths are acceptable, with different costs.

## 4. Functional requirements

### 4.1 Evidence
- **R1.** Show a metrics view with time series for: checkout error rate, p95 latency, and the count of orders with `slot_ref IS NULL`. Values come from the simulation state, not live systems.
- **R2.** Show a deployment events timeline (rollout stage changes, flag changes, migration run, alerts) with timestamps.
- **R3.** Show database migration notes for `0147` and `0147b`, written as an engineer's notes. They contain the clues but never state the answer.
- **R4.** The player can open and read each evidence item at any time. Reading evidence does not advance simulated time.
- **R5.** Mark which evidence items the player has opened.

### 4.2 Decisions
- **R6.** Offer three primary actions: Pause rollout, Roll back, Fix forward.
- **R7.** Each action advances simulated time by a fixed step (for example 5 minutes) and updates metrics and events by the rules in the design doc.
- **R8.** After each action the player sees a short outcome note and updated evidence. Notes describe what changed, not whether the choice was right.
- **R9.** Follow-up actions depend on state. Examples: after a rollback, "Run backfill 0147b" and "Run down-migration 0147" become available. The down-migration is a trap that destroys bookings in the simulation.
- **R10.** The incident has at most 6 decisions before it reaches the recovery decision.
- **R11.** Each primary action that targets `production` shows a plain-language "simulated" label. No action contacts any real system.

### 4.3 Recovery decision and verification
- **R12.** When metrics are stable or the decision limit is reached, show the recovery decision step with three options: Declare recovered, Keep monitoring, Resume rollout.
- **R13.** Before the recovery decision is accepted, the player selects the checks they will run from a list. The list contains both useful and unhelpful checks.
- **R14.** The check list covers two groups:
  - Service recovery: error rate below 1% for a stated window, p95 latency back to baseline, a synthetic checkout succeeds on old and new pods.
  - Data integrity: zero rows with `slot_ref IS NULL` among orders created during the incident window, order count in `orders` matches bookings in `delivery_slots`, no orphan rows, a sample of affected orders is readable by the running version.
- **R15.** Each check, when selected, returns a simulated result that depends on the path taken. Some checks fail on weaker paths, which is how the player learns what was missed.

### 4.4 Debrief
- **R16.** End with a debrief that shows: the path taken, the simulated timeline, orders affected, whether data loss occurred, checks run and missed, and the decision outcome.
- **R17.** The debrief names the strongest path and explains why in under 150 words, with no wording that depends on a hidden score.
- **R18.** Offer "Play again" that resets all state.

## 5. Non-functional requirements

- **N1. Simulation only.** No network calls to AWS APIs or any other service for incident behavior. The simulation is deterministic: the same choices always give the same results.
- **N2. English-first.** All user-visible text is in English and stored in one strings module so later translation is possible.
- **N3. Accessibility.** Keyboard operable, visible focus, color is never the only signal (charts have text values), WCAG 2.1 AA contrast for text, `aria-live` for outcome notes.
- **N4. Performance.** First load under 200 KB of JavaScript gzip. No backend.
- **N5. Session length.** A full playthrough takes 5 to 10 minutes.
- **N6. No personal data.** No accounts, no analytics, no storage of player data beyond optional in-memory state.
- **N7. Original work.** Scenario text, UI, and code are written for this project. No copied assets or third-party incident reports.
- **N8. Hosting.** Deploys as a static site with AWS Amplify Gen 3.

## 6. Out of scope for this spec

- Multiple incidents, difficulty levels, localization beyond English.
- Accounts, leaderboards, team mode, persistence.
- Any real deployment, rollback, or database action.

## 7. Acceptance criteria

Each criterion is testable by a person or an automated test.

**Evidence**
- **AC1.** On first load the player sees the incident summary and three evidence panels (metrics, deployment events, migration notes) without scrolling past a single screen of navigation.
- **AC2.** Opening an evidence item does not change simulated time or metric values (R4).
- **AC3.** The migration notes mention that `slot_v2` stops writing `slot_ref` and that `0147b` is not scheduled, and never say which action to pick.

**Decisions**
- **AC4.** Choosing Pause from the start results in: rollout held at its current stage, v2.41.0 pods still serving traffic, new affected rows still being created, and the total number of affected orders still growing. The error rate plateaus and is not a sign of recovery. It does not reach "recovered".
- **AC5.** Choosing Roll back from the start results in: no new affected rows once the rollback is effective, existing rows still missing `slot_ref`, and an error rate above 1% until backfill `0147b` is run.
- **AC6.** Choosing Fix forward from the start results in: new affected rows continuing until the hotfix lands (end of its second step), then stopping. Existing rows still missing `slot_ref` keep the error rate above 1% until backfill `0147b` runs.
- **AC7.** Running the down-migration after a rollback, before the backfill has repaired the rows, sets `bookingsLost > 0`, a distinct outcome from missing `slot_ref` rows. The debrief reports data loss even if service metrics look healthy.
- **AC8.** Every primary action is labeled as simulated, and the app makes no network request other than loading its own static assets (verified in the browser network tab).
- **AC9.** The same sequence of choices produces identical metrics and events on every run.

**Recovery and verification**
- **AC10.** The recovery decision cannot be submitted, and no debrief is produced, until the player has selected at least one check from each group (service health and data integrity). Distractor checks count toward neither group.
- **AC11.** Selecting "Declare recovered" on a path where `slot_ref` nulls remain nonzero, and where the player did not run the null-count check, produces a debrief that reports the missed data issue.
- **AC12.** On the best path (stop spread, restore `slot_ref` coverage, verify both groups), the debrief reports full recovery with no data loss.

**Quality**
- **AC13.** All actions and the check list are operable by keyboard alone.
- **AC14.** Text contrast meets WCAG 2.1 AA, verified with an automated check.
- **AC15.** `npm run build` succeeds and unit tests for the simulation engine pass, covering AC4 to AC7, AC9, AC11 and AC12.
- **AC16.** The site deploys to an Amplify preview environment and the preview URL, taken from CLI output, loads and plays through to the debrief.
