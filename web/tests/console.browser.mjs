// Synthetic browser fixture. No application route, Clerk initialization or network fallback.
import { build } from "esbuild";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { observe, shot, sizes } from "./browser-helpers.mjs";
const shims = {
  "next/link": `export default function Link({href,onClick,...rest}){return <a href={href} {...rest} onClick={e=>{e.preventDefault();onClick?.(e);window.navigate(href)}}/>}`,
  "next/image": `export default function Image({unoptimized,...props}){return <img {...props}/>}`,
  "next/dynamic": `import {lazy} from "react";export default load=>lazy(load)`,
  "next/navigation": `export function usePathname(){return location.pathname}export function useRouter(){return {replace:window.navigate,push:window.navigate}}export function useSearchParams(){return new URLSearchParams(location.search)}export function notFound(){throw Error("invalid test path")}`,
  "@clerk/nextjs": `export const useAuth=()=>({getToken:async()=>"fixture",isLoaded:true,isSignedIn:!!window.actor,userId:window.actor,sessionId:window.actor});
 export const useUser=()=>({user:{fullName:"Demo user"}});export const UserButton=()=> <span>DU</span>;export const useClerk=()=>({});export const SignOutButton=()=>null;`,
};
const bundle = await build({
  stdin: {
    contents: `
 import {createRoot} from "react-dom/client";
 import {ThemeProvider} from "./src/components/ui/theme";
 import {Session} from "./src/features/dashboard/session";
 import Page from "./src/app/(account)/dashboard/[workspace]/[[...view]]/page";
 const root=createRoot(document.getElementById("root"));
 window.actor="demo";
 window.navigate=async path=>{
 history.replaceState({}, "",path);
 const [, , workspace,...view]=location.pathname.split("/");
 const content=workspace?await Page({params:Promise.resolve({workspace,view})}):null;
 root.render(<ThemeProvider><Session>{content}</Session></ThemeProvider>);
 };
 `,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_API_BASE_URL": '"http://localhost:8000"',
  },
  plugins: [
    {
      name: "fixture",
      setup(builder) {
        builder.onResolve({ filter: /^(next\/|@clerk\/)/ }, (args) =>
          args.path in shims
            ? { path: args.path, namespace: "test" }
            : undefined,
        );
        builder.onLoad({ filter: /.*/, namespace: "test" }, (args) => ({
          contents: shims[args.path],
          loader: "jsx",
          resolveDir: process.cwd(),
        }));
      },
    },
  ],
  bundle: true,
  jsx: "automatic",
  write: false,
});
const dir = ".next/static/chunks/";
const css = (
  await Promise.all(
    (await readdir(dir))
      .filter((f) => f.endsWith(".css"))
      .map((f) => readFile(dir + f, "utf8")),
  )
).join("\n");
const browser = await chromium.launch();
const id = (n) => String(n).padStart(8, "0") + "-1234-4567-89ab-123456789abc";
const alpha = id(1),
  beta = id(2),
  app = id(3),
  event = id(4),
  delivery = id(5),
  endpoint = id(6);
const root = "/dashboard/" + alpha;
const now = "2026-05-22T12:00:00Z";
const pageOf = (...items) => ({ items, next_cursor: null, has_more: false });
const ws = [
  {
    id: alpha,
    role: "owner",
    name: "SignFlow",
    slug: "signflow",
    created_at: now,
  },
  { id: beta, role: "member", name: "Studio", slug: "studio", created_at: now },
];
const one = {
  id: app,
  created_at: now,
  name: "HireStack",
  metadata: {},
  is_active: true,
  external_id: "cus_1001",
};
const example = {
  id: event,
  application_id: app,
  created_at: now,
  type: "document.completed",
  synthetic: false,
};
const failed = {
  ...example,
  id: delivery,
  event_id: event,
  endpoint_id: endpoint,
  status: "failed",
  attempt_count: 1,
  last_attempt_at: now,
  delivered_at: null,
};
const target = {
  id: endpoint,
  application_id: app,
  url: "https://receiver.example/hook",
  subscriptions: [example.type],
  is_enabled: true,
  created_at: now,
  updated_at: now,
};
const series = [4, 8, 9, 6, 10, 12, 7].map((deliveries, i) => ({
  date: "2026-05-" + (16 + i),
  deliveries,
  successful: deliveries - 1,
  failed: 1,
}));
const summary = {
  since: now,
  total_events: 56,
  total_deliveries: 56,
  successful: 49,
  failed: 7,
  incomplete: 0,
  success_rate: 0.875,
  average_duration_ms: 71,
  max_duration_ms: 238,
  recent_events: [example],
  recent_failures: [failed],
  series,
};
const empty = {
  ...summary,
  total_events: 0,
  total_deliveries: 0,
  successful: 0,
  failed: 0,
  success_rate: null,
  average_duration_ms: null,
  max_duration_ms: null,
  series: [],
  recent_events: [],
  recent_failures: [],
};
try {
  const page = await browser.newPage();
  const issues = observe(page);
  const windows=[];
  let noWorkspace = true,
    bad = false,
    slow = false,
    keysRead = 0,
    postCount = 0;
  const local = "http://localhost:4173";
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice(3);
    if (url.origin === local) {
      if (url.pathname.startsWith("/brand/"))
        return route.fulfill({ path: "public" + url.pathname });
      if (url.pathname.endsWith(".woff2"))
        return route.fulfill({ path: "src/app/fonts/inter.woff2" });
      return route.fulfill({
        contentType: "text/html",
        body: '<!DOCTYPE html><html style="--font-inter:inter"><body><div id="root"></div></body></html>',
      });
    }
    assert.equal(url.origin, "http://localhost:8000");
    const headers = {
      "Access-Control-Allow-Origin": local,
      "Access-Control-Allow-Headers": "*",
      "Access-Control-Allow-Methods": "*",
    };
    if (req.method() === "OPTIONS")
      return route.fulfill({ headers, status: 204 });
    const scoped = req.headers()["x-workspace-id"];
    const send = (json) => route.fulfill({ headers, json });
    if (path === "/me") return send({ id: id(9) });
    if (path === "/workspaces")
      return send(noWorkspace ? pageOf() : pageOf(...ws));
    if (path.startsWith("/workspaces/")) {
      assert.equal(scoped, undefined);
      if (path.endsWith("api-keys")) {
        assert.ok(path.includes(alpha));
        if (req.method() === "POST") {
          postCount++;
          return send({ key: "one-time-fixture" });
        }
        keysRead++;
        return send(pageOf({id:id(30),name:"Example publisher",key_prefix:"fixture",created_at:now,revoked_at:null,expires_at:null,last_used_at:null}));
      }
      if (path.endsWith("/members")) return send(pageOf({id:id(9),full_name:"Demo user",role:"owner",joined_at:now}));
      return send(ws.find((w) => path.endsWith(w.id)));
    }
    assert.ok([alpha, beta].includes(scoped));
    if (path === "/overview") {
      windows.push(url.searchParams.get("days"));
      return send(scoped === alpha ? summary : empty);
    }
    if (path === "/applications") {
      if (bad)
        return route.fulfill({
          headers,
          status: 503,
          json: { detail: "NEVER_RENDER" },
        });
      if (slow) await new Promise((resolve) => setTimeout(resolve, 350));
      if (scoped === beta) return send(pageOf());
      return send(
        url.searchParams.has("cursor")
          ? pageOf({ ...one, id: id(10), name: "LegalFlow" })
          : { items: [one], has_more: true, next_cursor: "next" },
      );
    }
    if(path==="/applications/"+app)return send(one);
    if (path.endsWith("/endpoints"))
      return send(scoped === beta ? pageOf() : pageOf(target));
    if (path.startsWith("/endpoints/")) return send(target);
    if (path === "/events")
      return send(url.searchParams.has("type") ? pageOf() : pageOf(example));
    if (path === "/deliveries") return send(pageOf(failed));
    if (path.endsWith("/attempts"))
      return send(
        pageOf({
          id: id(8),
          status: "failed",
          attempt_number: 1,
          started_at: now,
          finished_at: now,
          signed_at: now,
          duration_ms: 71,
          response_status_code: 503,
          error_type: "http_error",
        }),
      );
    if (path === "/deliveries/" + delivery) return send(failed);
    throw Error("Unexpected fixture route");
  });
  await page.goto(local + "/dashboard");
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const go = (path) => page.evaluate((path) => window.navigate(path), path);
  const see = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await go("/dashboard");
  await see("Create your first workspace");
  await shot(page, "onboard");
  await click("Create workspace");
  await page.locator('[name="name"]').fill("Team");
  await page.locator('[name="slug"]').fill("bad--slug");
  await page.locator('button[type="submit"]').click();
  await page.getByRole("alert").waitFor();
  await page.keyboard.press("Escape");
  noWorkspace = false;
  await go(root);
  await page.locator(".recharts-surface").first().waitFor();
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(280);
    await shot(page, "chart");
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await click("Toggle theme");
  await page.waitForTimeout(250);
  await shot(page, "dark");
  await page.getByLabel("Date range").selectOption("30");
  await page.locator(".recharts-surface").first().waitFor();
  assert.equal(windows.at(-1),"30");
  await page.getByText("View trend data by date").click();
  assert.equal(await page.locator("figure tbody tr").count(),series.length);
  await shot(page,"trendData");
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").waitFor();
  const find=page.getByLabel("Find a page");
  await find.waitFor();
  assert.ok(await find.evaluate(el=>el===document.activeElement));
  await find.fill("no-such-page");
  await see("No matching pages");
  await find.fill("playground");
  await shot(page, "palette");
  await find.press("ArrowDown");
  assert.equal(await page.locator(".command a:focus").innerText(),"Playground");
  await page.keyboard.press("Escape");
  await go(root + "/applications");
  await see("HireStack");
  await click("Load more");
  await see("LegalFlow");
  await shot(page, "apps");
  await page.setViewportSize({ width: 375, height: 812 });
  await shot(page, "table");
  await click("Open navigation");
  const drawer=page.getByRole("dialog");
  await drawer.getByRole("link",{name:"Deliveries"}).waitFor();
  await shot(page,"drawer");
  await page.keyboard.press("Shift+Tab");
  assert.ok(await drawer.evaluate(el=>el.contains(document.activeElement)));
  await page.keyboard.press("Escape");
  await page.locator(".mobileRow button:focus").waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await click("Create application");
  await page.getByRole("dialog").waitFor();
  await shot(page, "form");
  await page.locator('[name="name"]:focus').waitFor();
  await page.keyboard.press("Escape");
  await go(root+"/applications/"+app);
  await see("Destinations for HireStack");
  await page.getByRole("link",{name:target.url}).waitFor();
  await shot(page,"application");
  await click("Create endpoint");
  await page.locator('input[name="url"]').fill("http://receiver.example/hook");
  await page.locator('button[type="submit"]').click();
  await page.getByRole("alert").filter({hasText:/valid public HTTPS/}).waitFor();
  await page.keyboard.press("Escape");
  await go(root+"/endpoints");
  await page.getByRole("link",{name:target.url}).waitFor();
  await shot(page,"destinations");
  await go(root + "/endpoints/" + endpoint);
  await see("Edit endpoint");
  await shot(page,"destination");
  await click("Edit endpoint");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "endpoint");
  await page.keyboard.press("Escape");
  for (const view of ["events", "deliveries"]) {
    await go(root + "/" + view);
    await see("Apply filters");
    for (const [width, height] of [[320, 720], ...sizes, [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await shot(page, view);
      for (const name of ["Open", "Apply filters", "Reset"]) {
        const button = page.getByRole("button", { name, exact: true });
        const fits = await button.evaluate((el) => {
          const text = document.createRange();
          text.selectNodeContents(el);
          const bounds = el.getBoundingClientRect();
          const row = el.parentElement.getBoundingClientRect();
          return (
            text.getClientRects().length === 1 &&
            el.scrollWidth <= el.clientWidth &&
            bounds.left >= row.left &&
            bounds.right <= row.right
          );
        });
        assert.ok(fits, `${view} ${name} wrapped or overflowed at ${width}px`);
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Public ID").fill(delivery);
  await click("Open");
  await see("Attempt 1");
  await shot(page, "timeline");
  await page.locator(".timeline").scrollIntoViewIfNeeded();
  await shot(page, "attempt");
  await click("Replay delivery");
  await page.getByRole("dialog").waitFor();
  await shot(page, "replay");
  await page.keyboard.press("Escape");
  await go(root + "/events/publish");
  await see("Generate examples");
  await page.locator('select[name="app"]').selectOption(app);
  await click("Generate examples");
  await page.locator(".codeBlock").waitFor();
  await shot(page, "playground");
  await go(root+"/workspace");
  await see("Members");
  await see("Demo user (you)");
  await shot(page,"workspace");
  await go(root + "/api-keys");
  await click("Revoke key");
  await page.getByRole("dialog").getByText(/cannot be undone/).waitFor();
  await shot(page,"revoke");
  await page.keyboard.press("Escape");
  await click("Create key");
  await page.locator('[name="name"]').fill("Fixture");
  await page.locator('button[type="submit"]').click();
  await see("one-time-fixture");
  await shot(page, "reveal");
  await click("Done");
  assert.equal(await page.locator(".secret").count(), 0);
  assert.ok(
    !(await page.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage]).includes(
        "one-time-fixture",
      ),
    )),
  );
  await click("Create key");
  await page.locator('[name="name"]').fill("Fixture");
  await page.locator('button[type="submit"]').click();
  await see("one-time-fixture");
  assert.equal(postCount, 2);
  const before = keysRead;
  await go("/dashboard/" + beta + "/api-keys");
  await see("Owner access required");
  assert.equal(await page.locator(".secret").count(), 0);
  assert.equal(before, keysRead);
  await go("/dashboard/"+beta+"/endpoints/"+endpoint);
  await click("Edit endpoint");
  assert.ok(await page.locator('input[name="url"]').isDisabled());
  await page.keyboard.press("Escape");
  assert.equal(await page.getByText("Rotate secret").count(),0);
  await go("/dashboard/" + beta + "/deliveries/" + delivery);
  await see("Attempt 1");
  assert.equal(await page.getByText("Replay delivery").count(), 0);
  await go(root + "/applications");
  await see("HireStack");
  await page.locator(".mobileRow .switcher").click();
  await page.getByRole("button", { name: /Studio.*member/i }).click();
  await see("No deliveries in this period");
  await shot(page, "empty");
  assert.equal(await page.locator(".metric b").filter({hasText:"—"}).count(),3);
  slow = true;
  await go(root + "/applications");
  await page.waitForTimeout(120);
  await go("/dashboard/" + beta + "/applications");
  await see("No applications yet");
  assert.equal(await page.getByText("HireStack").count(), 0);
  slow = false;
  bad = true;
  await go(root + "/applications");
  await page.getByRole("alert").waitFor();
  await shot(page, "error");
  assert.ok(!(await page.content()).includes("NEVER_RENDER"));
  await page.evaluate(() => {
    window.actor = null;
    return window.navigate(location.pathname);
  });
  await see("Sign in to continue");
  assert.equal(await page.locator(".console").count(), 0);
  // Chromium emits one resource error for the intentionally failed HTTP request.
  assert.deepEqual(
    issues.filter((x) => x !== "console error"),
    [],
  );
  assert.ok(issues.length <= 1);
  console.log(
    "Console fixture passed. Eight widths, history controls, both themes, onboarding, membership, isolation, errors, paging, dialogs and one-time secrets.",
  );
} finally {
  await browser.close();
}
