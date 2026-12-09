import { describe, expect, it } from "vitest";
import { createInitialState, step, type ActionId, type State } from "../sim";
import { flatteningNote, signalsOf, sourceLabel } from "./model";

const run = (...a: ActionId[]) => a.reduce<State>((s, x) => step(s, x), createInitialState());

describe("signals are separate values with their own deltas", () => {
  it("shows no deltas before the player acts", () => {
    const g = signalsOf(createInitialState());
    expect(g.rolloutStage).toBe(25);
    expect(g.errorRate).toEqual({ value: 6.1, delta: null });
    expect(g.missingSlotRefs).toEqual({ value: 1840, delta: null });
  });

  it("after Pause: rollout is held, error rate moves a little, missing orders grow by 420", () => {
    const g = signalsOf(run("pause"));
    expect(g.rolloutStatus).toBe("held");
    expect(g.rolloutStage).toBe(25);
    expect(g.missingSlotRefs.delta).toBe(420);
  });
});

describe("flattening note: flat error rate while affected orders grow", () => {
  it("is absent before any action", () => {
    expect(flatteningNote(createInitialState())).toBeNull();
  });

  it("appears on the second step of a pause, with the facts", () => {
    expect(flatteningNote(run("pause"))).toBeNull(); // first step still moves the error rate (6.1 to 6.6)
    expect(flatteningNote(run("pause", "waitAndWatch"))).toEqual({ errorRate: 6.6, missingFrom: 2260, missingTo: 2680 });
  });

  it("is absent after a rollback, where affected orders stop growing", () => {
    expect(flatteningNote(run("rollback", "waitAndWatch"))).toBeNull();
  });
});

describe("explain source label (accuracy)", () => {
  it("calls a model response an AI explanation", () => {
    const l = sourceLabel({ source: "model" });
    expect(l.heading).toBe("AI explanation");
    expect(l.note).toMatch(/Bedrock/);
    expect(sourceLabel({ source: "model", cached: true }).note).toMatch(/Reused/);
  });

  it("calls every fallback a Simulation debrief and never mentions AI authorship", () => {
    for (const reason of ["disabled", "rate_limited", "timeout", "model_error", "invalid_output"] as const) {
      const l = sourceLabel({ source: "fallback", fallbackReason: reason });
      expect(l.heading).toBe("Simulation debrief");
      expect(l.note).not.toMatch(/Written by/);
    }
    expect(sourceLabel({ source: "fallback", fallbackReason: "disabled" }).note).toMatch(/turned off/);
  });
});
