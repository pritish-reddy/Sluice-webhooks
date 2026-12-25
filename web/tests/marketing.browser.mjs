import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { observe, sizes } from "./browser-helpers.mjs";

const browser = await chromium.launch();
const dir = process.env.SLUICE_SCREENSHOTS;
if (dir) await mkdir(dir, { recursive: true });
try {
  const page = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const errors = observe(page);
  const site = "http://localhost:3000";
  let apiRequests = 0;
  await page.route("http://localhost:8000/**", (route) => {
    apiRequests++;
    return route.abort();
  });
  const button = (name, within = page) =>
    within.getByRole("button", { name, exact: true });
  const select = (s) => page.locator(s);
  const settle = (ms) => page.waitForTimeout(ms);
  async function position(selector) {
    const view = select(selector);
    await view.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await settle(540);
    return view;
  }
  async function capture(name, selector) {
    if (!dir) return;
    const view = await position(selector);
    await view.screenshot({
      path: `${dir}/${name}-${page.viewportSize().width}.png`,
    });
  }
  async function openProduct(width) {
    const trigger = button(width > 800 ? "Product" : "Open navigation");
    await trigger.click();
    await page.getByRole("menuitem").first().waitFor();
  }
  async function checkWidths(width) {
    const issues = await page.evaluate(() => {
      const boxes = document.querySelectorAll(
        ".marketing button, .marketing .settingsWindow, .marketing pre, .marketing .receipt, .marketing .miniTimeline, .marketing .previewMain",
      );
      return [...boxes]
        .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
        .map((el) =>
          [el.tagName, el.className, el.clientWidth, el.scrollWidth].join(" "),
        );
    });
    assert.deepEqual(
      issues,
      [],
      "Clipped at " + width + "px: " + issues.join(", "),
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  }
  const matrix = [...sizes, [1280, 800]].sort((a, b) => a[0] - b[0]);
  for (const [width, height] of matrix) {
    await page.setViewportSize({ width, height });
    await page.goto(site, { waitUntil: "domcontentloaded" });
    await page.locator(".headline").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await settle(450);
    assert.equal(
      await page.evaluate(
        () =>
          [...document.querySelectorAll(".marketing *")].filter((el) =>
            ["sticky", "fixed"].includes(getComputedStyle(el).position),
          ).length,
      ),
      0,
    );
    await page.mouse.wheel(0, 360);
    await page.waitForFunction(() => scrollY > 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await openProduct(width);
    await settle(250);
    if (dir) await page.screenshot({ path: `${dir}/menu-${width}.png` });
    const ids = [375, 1440].includes(width)
      ? ["features", "publish", "inspect", "trace", "showcase"]
      : ["showcase"];
    for (const id of ids) {
      if (!(await page.getByRole("menu").isVisible())) await openProduct(width);
      await page
        .getByRole("menuitem")
        .and(select('[href="#' + id + '"]'))
        .click();
      await page.getByRole("menu").waitFor({ state: "detached" });
      await page.waitForFunction(
        (id) =>
          document.activeElement?.id === id &&
          Math.abs(document.getElementById(id).getBoundingClientRect().top) < 2,
        id,
      );
    }
    const results = select(".deliveryTable button");
    for (const [index, output] of ["204", "503", "Timeout"].entries()) {
      await results.nth(index).evaluate((row) =>
        row.scrollIntoView({ block: "center", inline: "center" }),
      );
      await results.nth(index).click();
      assert.ok(
        await select(".consoleBackdrop").evaluate((box) => {
          const frame = box.querySelector(".browserFrame").getBoundingClientRect();
          const bounds = box.getBoundingClientRect();
          return (
            frame.left >= bounds.left && frame.right <= bounds.right &&
            frame.top >= bounds.top && frame.bottom <= bounds.bottom
          );
        }),
        "Delivery selection cropped the dashboard at " + width + "px",
      );
      assert.equal(
        await select(".readouts strong").first().innerText(),
        output,
      );
      await checkWidths(width);
    }
    await results.nth(1).click();
    await capture("showcase", "#showcase");
    await position("#trace");
    await select(".beamBox[data-running=true]").waitFor();
    // Phones show the publication status in the lead above the compact diagram.
    await select("#trace .lead").getByText("201", { exact: true }).waitFor();
    await select(".beamStart")
      .getByText("201 Created")
      .waitFor({ state: width > 850 ? "visible" : "hidden" });
    for (const [i, name] of [
      "Success",
      "Failed response",
      "Timeout",
    ].entries()) {
      await button(name).click();
      assert.equal(
        await select(".beamNote .demoOutcome").textContent(),
        ["Delivered", "Failed", "Unknown"][i],
      );
    }
    await capture("trace", "#trace");
    await position("#features");
    const tabs = page.getByRole("tab");
    assert.equal(await tabs.count(), 6);
    const panel = page.getByRole("tabpanel");
    await tabs.first().focus();
    await page.keyboard.press("ArrowDown");
    await select(
      '.featureList button:nth-child(2)[aria-selected="true"]:focus',
    ).waitFor();
    await page.keyboard.press("ArrowRight");
    await select(
      '.featureList button:nth-child(3)[aria-selected="true"]:focus',
    ).waitFor();
    assert.equal(await tabs.nth(2).getAttribute("aria-selected"), "true");
    for (let i = 0; i < 6; i++) {
      await tabs.nth(i).click();
      await page.waitForFunction(
        () => document.querySelectorAll('[role="tabpanel"]').length === 1,
      );
      await settle(350);
      assert.equal(await panel.count(), 1);
      assert.equal(
        await tabs.nth(i).getAttribute("aria-controls"),
        await panel.getAttribute("id"),
      );
      if (i === 0) {
        await button("Revoke example key", panel).click();
        await button("Reset example", panel).click();
      }
      if (i === 1)
        await panel.getByRole("button", { name: /LegalFlow/ }).click();
      if (i === 2) {
        await panel.getByRole("checkbox").last().check();
        await panel.getByText(/3 of 3/).waitFor();
      }
      if (i === 3) {
        await button("Change body", panel).click();
        await panel.getByText("Rejected").waitFor();
      }
      if (i === 4) await panel.getByRole("combobox").selectOption("1");
      if (i === 5) {
        await button("Replay delivery", panel).click();
        await button("Reset", panel).click();
      }
      await checkWidths(width);
      if (i === 0 || [390, 1440].includes(width))
        await capture("feature" + i, "#features");
    }
    await position("#publish");
    await select(".beamBox[data-running=false]").waitFor();
    for (const lang of ["JavaScript", "Python", "curl"]) {
      await button(lang).click();
      const snippet = await select("#publish pre").textContent();
      assert.match(snippet, /SLUICE_API_KEY/);
      assert.doesNotMatch(snippet, /X-Workspace-Id|Idempotency-Key/i);
      await checkWidths(width);
    }
    await button("Copy", select("#publish")).click();
    assert.match(
      await page.evaluate(() => navigator.clipboard.readText()),
      /curl -X POST/,
    );
    await capture("editor", "#publish");
    await button("Example response").click();
    assert.equal(
      JSON.parse(await select("#publish pre").textContent()).delivery_count,
      3,
    );
    await checkWidths(width);
    if (width === 390 || width === 1440) await capture("response", "#publish");
    await position("#inspect");
    const replay = select("#inspect");
    const id = await replay.locator(".idStrip code").innerText();
    await button("Replay delivery", replay).click();
    await button("Replaying…", replay).waitFor();
    await replay.getByText("Attempt 02").waitFor();
    await replay.getByText("HTTP 204").waitFor();
    assert.equal(await replay.locator(".idStrip code").innerText(), id);
    await capture("replay", "#inspect");
    await button("Reset", replay).click();
    assert.equal(await replay.getByText("Attempt 02").count(), 0);
    for (const q of await select(".question button").all()) {
      await q.click();
      assert.equal(await q.getAttribute("aria-expanded"), "true");
    }
    await capture("faq", ".questions");
    await capture("closing", ".finalPitch");
    await position("footer");
    await checkWidths(width);
    await page.mouse.wheel(0, -450);
    await page.waitForFunction(
      () => scrollY + innerHeight < document.documentElement.scrollHeight - 100,
    );
    if (dir) {
      await tabs.first().click();
      await button("Request").click();
      await select(".question button").last().click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(500);
      await page.screenshot({
        path: `${dir}/page-${width}.png`,
        fullPage: true,
      });
    }
    console.log(width, "passed");
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  const holidayToggle = button("Toggle Holiday Mode");
  const publishBackground = await select("#publish").evaluate(
    (node) => getComputedStyle(node).backgroundImage,
  );
  const initialTheme = await page.locator("html").getAttribute("data-theme");
  assert.equal(await holidayToggle.getAttribute("aria-pressed"), "false");
  assert.equal(
    await page.locator("html").getAttribute("data-holiday"),
    "false",
  );
  await holidayToggle.click();
  assert.equal(await holidayToggle.getAttribute("aria-pressed"), "true");
  await page.waitForFunction(
    () => document.documentElement.dataset.holiday === "true",
  );
  await select(".holidayScene canvas").waitFor();
  const sceneBounds = await select(".holidayScene").evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    return {
      position: getComputedStyle(node).position,
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
    };
  });
  assert.equal(sceneBounds.position, "fixed");
  assert.equal(sceneBounds.width, sceneBounds.viewportWidth);
  assert.equal(sceneBounds.height, sceneBounds.viewportHeight);
  assert.equal(
    await select(".holidayScene").evaluate(
      (node) => getComputedStyle(node).pointerEvents,
    ),
    "none",
  );
  assert.equal(
    await select("#publish").evaluate(
      (node) => getComputedStyle(node).backgroundColor,
    ),
    "rgba(0, 0, 0, 0)",
  );
  await button("Toggle theme").click();
  await page.waitForFunction(
    (theme) => document.documentElement.dataset.theme !== theme,
    initialTheme,
  );
  assert.equal(
    await page.locator("html").getAttribute("data-holiday"),
    "true",
  );
  await button("Toggle theme").click();
  await page.waitForFunction(
    (theme) => document.documentElement.dataset.theme === theme,
    initialTheme,
  );
  assert.equal(
    await page.evaluate(() => localStorage.getItem("sluice:holiday")),
    "true",
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.documentElement.dataset.holiday === "true",
  );
  await button("Toggle Holiday Mode").waitFor({ state: "visible" });
  assert.equal(
    await button("Toggle Holiday Mode").getAttribute("aria-pressed"),
    "true",
  );
  await select(".holidayScene canvas").waitFor();
  await button("Toggle Holiday Mode").click();
  await page.waitForFunction(
    () => document.documentElement.dataset.holiday === "false",
  );
  await page.waitForFunction(
    () => document.querySelector(".holidayScene") === null,
  );
  assert.equal(
    await select("#publish").evaluate(
      (node) => getComputedStyle(node).backgroundImage,
    ),
    publishBackground,
  );
  console.log(
    "Holiday mode toggle, persistence, layering, and theme coexistence passed",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await position("#trace");
  assert.equal(await select(".beamBox").getAttribute("data-running"), "false");
  assert.equal(
    await select(".packet")
      .first()
      .evaluate((node) => getComputedStyle(node).display),
    "none",
  );
  await button("Failed response").click();
  await button("Replay delivery", select("#inspect")).click();
  await select("#inspect").getByText("Attempt 02").waitFor();
  await button("Toggle Holiday Mode").click();
  await select(".holidayScene canvas").waitFor();
  assert.equal(
    await page.locator("html").getAttribute("data-holiday"),
    "true",
  );
  await button("Toggle Holiday Mode").click();
  await page.waitForFunction(
    () => document.documentElement.dataset.holiday === "false",
  );
  assert.equal(apiRequests, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Reduced motion, replay, native scrolling and no API traffic passed",
  );
} finally {
  await browser.close();
}
