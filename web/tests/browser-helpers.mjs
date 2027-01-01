import assert from "node:assert/strict";
import { writeFile, mkdir } from "node:fs/promises";
export const sizes = [
  [375, 812],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
];
export async function shot(page, label) {
  const width = page.viewportSize().width;
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  assert.ok(
    overflow <= 1,
    `${label} at ${width}px overflowed by ${overflow}px`,
  );
  if (!process.env.SLUICE_SCREENSHOTS) return;
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a=>a.animationName==="dialog-in").map(a=>a.finished)));
  const dir = process.env.SLUICE_SCREENSHOTS;
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/${label}-${width}.png`, await page.screenshot());
}
export function observe(page) {
  const problems = [];
  page.on("pageerror", (err) => problems.push(err.name));
  page.on("console", (msg) => {
    if (msg.type() === "error")
      problems.push(
        /hydration|didn't match|hydrating/i.test(msg.text())
          ? "hydration"
          : "console error",
      );
  });
  page.setDefaultTimeout(8000);
  return problems;
}
