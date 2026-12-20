import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, dashboardApi } from "../src/lib/api.ts";

test("dashboard requests use fresh in-memory credentials and scoped URLs", async (t) => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8000";
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  let calls = 0;
  const api = dashboardApi(async () => "synthetic-" + ++calls);
  await api.me();
  await api.create({ name: "One", slug: "one", role: "owner" });
  await api.workspaces("opaque==");
  assert.equal(calls, 3);
  const requests = fetch.mock.calls.map(call => call.arguments);
  assert.deepEqual(requests.map(([url]) => url), [
    "http://localhost:8000/v1/me",
    "http://localhost:8000/v1/workspaces",
    "http://localhost:8000/v1/workspaces?cursor=opaque%3D%3D",
  ]);
  for (const [index, [, init]] of requests.entries()) {
    assert.equal(init.headers.Authorization, "Bearer synthetic-" + (index + 1));
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.cache, "no-store");
  }
  assert.equal(requests[1][1].method, "POST");
  assert.deepEqual(JSON.parse(requests[1][1].body), { name: "One", slug: "one" });
});

test("missing session fails before dispatch and upstream errors are sanitized", async (t) => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example/v2/";
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("diagnostic", { status: 503 }));
  await assert.rejects(dashboardApi(async () => null).me(), { status: 401 });
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(dashboardApi(async () => "synthetic").me(), (error) =>
    error instanceof ApiError && error.status === 503 && !error.message.includes("diagnostic")
  );
  assert.equal(fetch.mock.calls[0].arguments[0], "https://api.example/v2/me");
});

test("rejects insecure remote hosts and ambiguous API bases", () => {
  for (const value of ["http://api.example", "https://api.example/v1?debug=1", "https://api.example/subpath"]) {
    process.env.NEXT_PUBLIC_API_BASE_URL = value;
    assert.throws(() => dashboardApi(async () => null));
  }
});


test("pagination failures preserve only a validated request ID", async (t) => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8000";
  const api = dashboardApi(async () => "synthetic");
  const id = "req_" + "a".repeat(32);
  let header = id;
  t.mock.method(globalThis, "fetch", async () =>
    new Response("private diagnostic", { status: 422, headers: { "X-Request-ID": header } })
  );
  await assert.rejects(api.workspaces("stale"), { invalidCursor: true, requestId: id });
  header = "untrusted";
  await assert.rejects(api.create({ name: "", slug: "" }), (error) =>
    error instanceof ApiError && !error.invalidCursor && !error.requestId
  );
});
