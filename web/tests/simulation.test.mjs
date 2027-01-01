import assert from "node:assert/strict";
import test from "node:test";
import { initial, simulation } from "../src/components/marketing/simulation.ts";

test("only Audit receives a second attempt, even with two clicks and a selection change", () => {
  const pending = simulation(initial, { type: "replay" });
  assert.equal(simulation(pending, { type: "replay" }), pending);
  const other = simulation(pending, { type: "select", index: 2 });
  const done = simulation(other, {
    type: "complete",
    generation: pending.generation,
  });
  assert.equal(done.selected, 2);
  assert.equal(done.eventId, initial.eventId);
  for (const index of [0, 2])
    assert.equal(done.deliveries[index], initial.deliveries[index]);
  assert.equal(done.deliveries[2].attempts[0].http, null);
  assert.equal(done.deliveries[1].id, initial.deliveries[1].id);
  assert.deepEqual(done.deliveries[1].attempts, [
    { http: 503, duration: 312 },
    { http: 204, duration: 103 },
  ]);
  assert.equal(simulation(done, { type: "replay" }), done);
});
test("reset and replacement reject stale completions, even during a new replay", () => {
  const pending = simulation(initial, { type: "replay" });
  for (const type of ["reset", "publish"]) {
    const fresh = simulation(pending, { type });
    const next = simulation(fresh, { type: "replay" });
    assert.equal(
      simulation(next, { type: "complete", generation: pending.generation }),
      next,
    );
    assert.deepEqual(
      simulation(simulation(next, { type: "reset" }), { type: "reset" })
        .deliveries,
      initial.deliveries,
    );
  }
});
test("every publication has four new identities", () => {
  const run = simulation(initial, { type: "publish", documentId: "doc_9" });
  assert.equal(run.documentId, "doc_9");
  const next = simulation(run, { type: "publish" });
  const ids = [initial, run, next].flatMap((s) => [
    s.eventId,
    ...s.deliveries.map((d) => d.id),
  ]);
  assert.equal(new Set(ids).size, 12);
});
