import { copyFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import figures from "../src/features/docs/figures.json" with { type: "json" };

const source = new URL("../../docs/assets/", import.meta.url);
const destination = new URL("../public/docs-media/", import.meta.url);

for (const { path } of Object.values(figures).flat()) {
  if (!/^(diagrams|engineering|screenshots)\/[a-z0-9-]+\.(png|svg|webp)$/.test(path)) {
    throw new Error(`Invalid documentation asset path: ${path}`);
  }
  const output = fileURLToPath(new URL(path, destination));
  await mkdir(dirname(output), { recursive: true });
  await copyFile(new URL(path, source), output);
}
