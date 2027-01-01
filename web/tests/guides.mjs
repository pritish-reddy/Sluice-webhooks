import assert from "node:assert/strict";
import { shot } from "./browser-helpers.mjs";

// Exercise each generated page, including guides without a figure.
export async function checkGuides(page, base, locations) {
  const paths = locations.map((href) => new URL(href).pathname);
  const guides = paths.filter((path) => path.startsWith("/docs"));
  assert.equal(guides.length, 18);
  for (const path of guides) {
    const response = await page.goto(base + path);
    assert.equal(response.status(), 200, path);
    assert.equal(await page.locator("main h1").count(), 1);
    assert.equal(
      await page.locator('.docsNav [aria-current="page"]').getAttribute("href"),
      path,
    );
    const broken = await page.locator("a").evaluateAll((links, paths) =>
      links.flatMap((link) => {
        if (link.origin !== location.origin) return [];
        if (link.pathname === location.pathname && link.hash)
          return document.getElementById(link.hash.slice(1)) ? [] : [link.hash];
        return paths.includes(link.pathname) ? [] : [link.pathname];
      }), [...paths, "/dashboard", "/sign-in", "/sign-up"]);
    assert.deepEqual(broken, [], path);
    await shot(page, "article-" + (path.split("/")[2] || "intro"));
  }
}
