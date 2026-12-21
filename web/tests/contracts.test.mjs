import assert from "node:assert/strict";
import test from "node:test";
import { dashboardApi, ApiError } from "../src/lib/api.ts";
import {
  canReplay,
  keyState,
  readSubscriptions,
  validSlug,
  jsonObject,
} from "../src/lib/resources.ts";
import { examples } from "../src/lib/snippets.ts";
import { articles, docUrl } from "../src/features/docs/articles.ts";
import operations from "../src/features/docs/reference.json" with { type: "json" };
test("workspace headers follow the management contract, publisher writes stay separate", async (t) => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8000";
  const scope = dashboardApi(async () => "fixture").scope("alpha");
  const fetch = t.mock.method(globalThis, "fetch", async (url, init) =>
    init.method === "DELETE"
      ? new Response(null, { status: 204 })
      : Response.json({}),
  );
  await scope.detail();
  await scope.members();
  await scope.keys();
  await scope.issue("service");
  await scope.revoke("key");
  await scope.applications();
  await scope.endpoints("app");
  await scope.events({ status: "failed", type: "invoice.paid" }, "opaque+/=");
  await scope.editEndpoint("ep", { description: null });
  await scope.test("ep");
  await scope.replay("delivery");
  const calls = fetch.mock.calls.map((c) => c.arguments);
  calls.forEach(([url, init], i) => {
    assert.equal(init.headers["X-Workspace-Id"], i < 5 ? undefined : "alpha");
    assert.ok(!(init.method === "POST" && url.endsWith("/events")));
  });
  assert.equal(new URL(calls[7][0]).searchParams.get("cursor"), "opaque+/=");
  assert.equal(calls[8][1].method, "PATCH");
  assert.equal(calls[10][1].body, undefined);
  assert.throws(() => scope.application("../events"), { status: 404 });
});
test("cancellation while waiting for a token prevents dispatch", async (t) => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8000";
  const controller = new AbortController();
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail());
  const api = dashboardApi(async () => {
    controller.abort();
    return "fixture";
  });
  await assert.rejects(api.scope("beta").overview(7, controller.signal), {
    name: "AbortError",
  });
  assert.equal(fetch.mock.callCount(), 0);
});
test("known API failures are actionable and redact server messages", async (t) => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8000";
  let status = 0;
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      {
        code: status === 409 ? "delivery_ineligible" : "private",
        detail: "private",
      },
      { status },
    ),
  );
  for (status of [401, 403, 404, 409, 422, 429, 503]) {
    await assert.rejects(
      dashboardApi(async () => "fixture")
        .scope("one")
        .replay("id"),
      (e) =>
        e instanceof ApiError &&
        e.status === status &&
        !e.message.includes("private") &&
        (status !== 409 || e.message.includes("replay")),
    );
  }
  assert.equal(fetch.mock.callCount(), 7);
});
test("only owners can replay eligible states, key states reflect revocation and expiry", () => {
  for (const status of [
    "delivered",
    "pending",
    "delivering",
    "failed",
    "unknown",
  ]) {
    assert.equal(canReplay("member", status), false);
    assert.equal(
      canReplay("owner", status),
      ["failed", "unknown"].includes(status),
    );
  }
  assert.equal(keyState({ expires_at: "2000-01-01T00:00:00Z" }), "expired");
  assert.equal(keyState({ revoked_at: "yesterday" }), "revoked");
});
test("form boundaries mirror workspace and subscription validation", () => {
  assert.ok(validSlug("Sign-flow2"));
  for (const s of ["bad--slug", "bad/slug", "-bad", "x".repeat(101)])
    assert.ok(!validSlug(s));
  assert.deepEqual(readSubscriptions("one.created, Two_2"), [
    "one.created",
    "Two_2",
  ]);
  assert.deepEqual(readSubscriptions(""), []);
  for (const s of [
    "x,x",
    "one..two",
    "*",
    "x".repeat(256),
    Array.from({ length: 51 }, (_, i) => String(i)).join(","),
  ])
    assert.throws(() => readSubscriptions(s));
  for (const s of ["[]", "null", "false", "{bad}"])
    assert.throws(() => jsonObject(s));
});
test("examples use publisher credentials and protect shell quoting", () => {
  const samples = examples("https://api.example/v2", {
    data: { name: "O'Neil", paid: true },
  });
  for (const text of Object.values(samples)) {
    assert.match(text, /SLUICE_API_KEY/);
    assert.match(text, /v2\/events/);
    assert.doesNotMatch(text, /X-Workspace|Idempotency|Clerk/);
  }
  assert.ok(samples.curl.includes("'\\''"));
});
test("all guides have distinct URLs and all direct methods appear in the reference", () => {
  assert.equal(new Set(articles.map((a) => docUrl(a.slug))).size, 18);
  assert.equal(operations.length, 29);
  assert.ok(
    operations.some(
      (o) =>
        o.method === "POST" &&
        o.path === "/v1/events" &&
        !o.workspace &&
        o.status === "201",
    ),
  );
  assert.ok(
    operations.some(
      (o) => o.method === "GET" && o.path === "/v1/events" && o.workspace,
    ),
  );
});
