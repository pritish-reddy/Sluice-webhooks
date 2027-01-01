import { checkGuides } from "./guides.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { observe, shot, sizes } from "./browser-helpers.mjs";
import figures from "../src/features/docs/figures.json" with { type: "json" };
const base = "http://localhost:3000";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const problems = observe(page);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.locator(".headline").waitFor();
    const navRight = await page.locator(".floatNav").evaluate((nav) =>
      Math.max(
        ...[...nav.children]
          .filter((child) => getComputedStyle(child).display !== "none")
          .map((child) => child.getBoundingClientRect().right),
      ),
    );
    assert.ok(navRight <= width, `navigation overflows at ${width}px`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await shot(page, "hero");
    const nav = page.getByRole("button", {
      name: width <= 800 ? "Open navigation" : "Product",
      exact: true,
    });
    await nav.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: /Delivery trace/ }).waitFor();
    assert.ok(await page.locator(".floatNav").evaluate(n => n.scrollWidth <= n.clientWidth));
    const signIn = page.locator('a[href="/sign-in"]:visible');
    assert.equal(await signIn.count(), 1);
    assert.ok(await signIn.evaluate(n => n.offsetHeight < 2 * parseFloat(getComputedStyle(n).lineHeight) || n.classList.contains("mobileSignIn")));
    await shot(page, "nav");
    await page.keyboard.press("Escape");
    await page.locator(".floatNav [aria-haspopup=menu]:focus").waitFor();
    if (width === 375 || width === 768 || width === 1440) {
      for (let i = 0; i < 4; i++) {
        await page.waitForTimeout(3000);
        await shot(page, "ribbon" + i);
      }
    }
    await page.getByRole("button", { name: "Timeout", exact: true }).click();
    await page.getByText(/Reconcile its inbox/).waitFor();
    await page.locator("#trace").scrollIntoViewIfNeeded();
    if (width === 1440 || width === 390) await shot(page, "trace");
    await page.getByRole("button", { name: "Failed response" }).click();
    await page.getByText(/Check receiver health/).waitFor();
    await page.getByRole("button", { name: "Python", exact: true }).click();
    await page
      .getByText(/requests.post/)
      .first()
      .waitFor();
    await page.goto(base + "/docs/quickstart", {
      waitUntil: "domcontentloaded",
    });
    await page.locator("h1").waitFor();
    const docsHeaderRight = await page
      .locator(".docsSite > header")
      .evaluate((header) =>
        Math.max(
          ...[...header.children].map((child) =>
            child.getBoundingClientRect().right,
          ),
        ),
      );
    assert.ok(docsHeaderRight <= width, `docs header overflows at ${width}px`);
    await page.evaluate(() => document.fonts.ready);
    await shot(page, "docs");
    await page.getByRole("searchbox").fill("webhook-timestamp");
    await page
      .getByRole("link", { name: "Signature verification", exact: true })
      .first()
      .click();
    await page.waitForURL("**/docs/signatures");
    await page.locator("article,main h1").first().waitFor();
    if (width === 1440) {
      await page.goto(base + "/docs/replay", {
        waitUntil: "domcontentloaded",
      });
      const target = page
        .locator(".docsNav")
        .getByRole("link", { name: "Errors and request IDs", exact: true });
      await target.evaluate((link) => link.scrollIntoView({ block: "center" }));
      const before = await page.locator(".docsNav").evaluate((nav) => nav.scrollTop);
      assert.ok(before > 0, "test requires a scrolled documentation sidebar");
      await target.click();
      await page.waitForURL("**/docs/errors");
      await page
        .getByRole("heading", {
          name: "Errors and request IDs",
          exact: true,
        })
        .waitFor();
      const after = await page.locator(".docsNav").evaluate((nav) => nav.scrollTop);
      assert.equal(after, before);
      assert.equal(
        await page
          .locator(".docsNav")
          .getByRole("link", { name: "Errors and request IDs", exact: true })
          .getAttribute("aria-current"),
        "page",
      );
      await page.emulateMedia({
        colorScheme: "dark",
        reducedMotion: "reduce",
      });
      await page.evaluate(() => localStorage.removeItem("sluice:theme"));
      await page.goto(base);
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "dark",
      );
      await page.waitForFunction(
        () => document.querySelector(".themeToggleIcon") !== null,
      );
      await page.waitForFunction(
        () => document.querySelector("canvas.flow")?.width > 0,
      );
      assert.equal(
        await page.locator(".brandMarkDark").first().evaluate((logo) =>
          getComputedStyle(logo).display,
        ),
        "block",
      );
      const darkFlow = await page
        .locator("canvas.flow")
        .evaluate((canvas) => canvas.toDataURL());
      const homeToggle = page.getByRole("button", { name: "Toggle theme" });
      await homeToggle.click();
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
      await page.waitForFunction(
        (initial) => document.querySelector("canvas.flow")?.toDataURL() !== initial,
        darkFlow,
      );
      const lightFlow = await page
        .locator("canvas.flow")
        .evaluate((canvas) => canvas.toDataURL());
      assert.notEqual(lightFlow, darkFlow);
      assert.equal(
        await page.evaluate(() => localStorage.getItem("sluice:theme")),
        "light",
      );
      await page.reload();
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForTimeout(100);
      assert.equal(
        await page.locator("html").getAttribute("data-theme"),
        "light",
      );
      await page.goto(base + "/docs/quickstart");
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
      const docsToggle = page.getByRole("button", { name: "Toggle theme" });
      await docsToggle.click();
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "dark",
      );
      await page.waitForFunction(
        () =>
          getComputedStyle(document.querySelector(".docsSite > header"))
            .backgroundColor === "rgb(25, 27, 45)",
      );
      assert.equal(
        await page
          .locator(".docsSite > header")
          .evaluate((header) => getComputedStyle(header).backgroundColor),
        "rgb(25, 27, 45)",
      );
      await page.evaluate(() => localStorage.removeItem("sluice:theme"));
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(base);
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === "light",
      );
      await page.goto(base + "/sign-in");
      const authToggle = page.getByRole("button", { name: "Toggle theme" });
      await authToggle.waitFor();
      assert.equal(await authToggle.getAttribute("aria-label"), "Toggle theme");
      await page.goto(base);
    }
    console.log("Public route checks", width, problems.length);
  }
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(base);
  const narrowNavRight = await page.locator(".floatNav").evaluate((nav) =>
    Math.max(
      ...[...nav.children]
        .filter((child) => getComputedStyle(child).display !== "none")
        .map((child) => child.getBoundingClientRect().right),
    ),
  );
  assert.ok(narrowNavRight <= 320, "home navigation overflows at 320px");
  await page.goto(base + "/docs/quickstart");
  const narrowDocsHeaderRight = await page
    .locator(".docsSite > header")
    .evaluate((header) =>
      Math.max(
        ...[...header.children].map((child) =>
          child.getBoundingClientRect().right,
        ),
      ),
    );
  assert.ok(narrowDocsHeaderRight <= 320, "docs header overflows at 320px");
  const origin = process.env.SITE_URL || "https://sluice.site";
  const sitemap = await (await page.request.get(base + "/sitemap.xml")).text();
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(locations).size, 19);
  for (const location of locations) {
    const url = new URL(location);
    assert.equal(url.origin, origin);
    assert.ok(url.pathname === "/" || /^\/docs(\/|$)/.test(url.pathname));
  }
  const robots = await (await page.request.get(base + "/robots.txt")).text();
  assert.ok(robots.includes("Disallow: /dashboard") && robots.includes(origin + "/sitemap.xml"));
  for (const path of ["/", "/docs/quickstart"]) {
    await page.goto(base + path);
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    const shared = await page.locator('meta[property="og:url"]').getAttribute("content");
    assert.equal(new URL(canonical).href, origin + path);
    assert.equal(new URL(shared).href, origin + path);
    const image = new URL(await page.locator('meta[property="og:image"]').first().getAttribute("content"));
    assert.equal(image.origin, origin);
    assert.equal((await page.request.get(base + image.pathname)).status(), 200);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(base);
  await page.waitForTimeout(600);
  const still = () =>
    page.locator("canvas.flow").evaluate((canvas) => canvas.toDataURL());
  assert.equal(await page.locator(".heroMark [data-ready]").count(), 0);
  const frame = await still();
  await page.waitForTimeout(300);
  assert.ok(frame === (await still()) && frame.length > 10000);
  await page.setViewportSize({ width: 390, height: 844 });
  await checkGuides(page, base, locations);
  for (const [slug, entries] of Object.entries(figures)) {
    await page.goto(base + (slug ? "/docs/" + slug : "/docs"));
    for (const { path, width, height, alt } of entries) {
      const figure = page.getByRole("img", { name: alt, exact: true });
      await figure.scrollIntoViewIfNeeded();
      assert.equal(await figure.getAttribute("src"), "/docs-media/" + path);
      await figure.evaluate((image) => image.decode());
      assert.deepEqual(
        await figure.evaluate((image) => [image.naturalWidth, image.naturalHeight]),
        [width, height],
      );
    }
    await shot(page, "guide-" + (slug || "intro"));
  }
  await page.goto(base + "/docs/reference");
  assert.equal(await page.locator(".operation").count(), 29);
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox");
  assert.ok(await search.evaluate(n => n === document.activeElement));
  await search.fill("missing-guide-xyz");
  await page.getByText(/No matching guides/).waitFor();
  await search.press("Escape");
  assert.equal(await search.inputValue(), "");
  await search.fill("POST /v1/events");
  await search.press("Enter");
  await page.waitForURL("**/reference#post-v1-events");
  await page.locator("#post-v1-events[open]").waitFor();
  await page.reload();
  await page.locator("#post-v1-events[open]").waitFor();
  await shot(page,"operation");
  await page.goto(base + "/dashboard", { waitUntil: "domcontentloaded" });
  await page.waitForURL("**/sign-in**");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(2300);
    await shot(page, "signin");
  }
  console.log(
    "Signed-out redirect",
    new URL(page.url()).pathname.startsWith("/sign-in"),
    "Clerk form visible",
    await page.locator(".cl-signIn-root").isVisible(),
  );
  assert.match(await page.locator('meta[name="robots"]').first().getAttribute("content"), /noindex/);
  if (process.env.CI === "true") {
    for (const path of ["/sign-in","/sign-up"]) {
      await page.goto(base+path);
      await page.getByRole("alert").getByText(/Sign-in is unavailable/).waitFor();
      assert.equal(await page.locator(".cl-rootBox").count(),0);
      await page.getByRole("link",{name:"Authentication guide"}).click();
      await page.waitForURL("**/docs/authentication");
    }
  }
  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type.startsWith("webgl") ? null : get.call(this, type, ...args);
    };
  });
  await fallback.goto(base);
  await fallback.locator(".themeToggleIcon").waitFor();
  await fallback.mouse.move(950, 420);
  await fallback.waitForTimeout(400);
  assert.equal(await fallback.locator(".heroMark [data-ready]").count(), 0);
  assert.match(await fallback.locator(".heroMark").evaluate(el =>
    getComputedStyle(el, "::before").backgroundImage), /sluice-icon/);
  await fallback.getByRole("button", {name:"Timeout", exact:true}).click();
  await fallback.locator(".beamNote").getByText("Unknown").waitFor();
  await fallback.close();
  assert.deepEqual(problems, []);
} finally {
  await browser.close();
}
