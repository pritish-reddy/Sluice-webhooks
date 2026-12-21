import assert from "node:assert/strict";
import test from "node:test";
import { canonical, validateDeployment } from "../src/lib/site.ts";

const production = {
  VERCEL_ENV: "production",
  SITE_URL: canonical,
  NEXT_PUBLIC_API_BASE_URL: "https://api.example",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_fixture",
  CLERK_SECRET_KEY: "sk_live_fixture",
};

test("production requires the apex, HTTPS origin and server-only Clerk pair", () => {
  validateDeployment(production);
  for (const key of Object.keys(production).filter((key) => key !== "VERCEL_ENV")) {
    assert.throws(() => validateDeployment({ ...production, [key]: undefined }));
  }
  for (const base of [
    "http://localhost:8000", "https://127.0.0.1", "https://localhost",
    "https://api.example/v1", "https://name@api.example", "https://preview.vercel.app",
  ]) {
    assert.throws(() => validateDeployment({ ...production, NEXT_PUBLIC_API_BASE_URL: base }));
  }
  assert.throws(() => validateDeployment({ ...production, SITE_URL: "https://www.sluice.site" }));
  assert.throws(() => validateDeployment({ ...production, CLERK_SECRET_KEY: "sk_test_fixture" }));
});

test("previews reject live credentials and anonymous local builds remain possible", () => {
  validateDeployment({});
  assert.throws(() => validateDeployment({ ...production, VERCEL_ENV: "preview" }));
});
