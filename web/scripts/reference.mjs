// Read only the public local schema. Keep operation shapes, never examples or environment-specific URLs.
import { writeFile } from "node:fs/promises";
const response = await fetch("http://localhost:8000/openapi.json", {
  redirect: "error",
});
if (!response.ok) throw Error("Start the development FastAPI server first.");
const { paths, components } = await response.json();
function fields(shape) {
  if (shape?.anyOf) return [...new Set(shape.anyOf.flatMap(fields))];
  const schema = components.schemas[shape?.$ref?.split("/").at(-1)] ?? shape;
  return Object.keys(schema?.properties ?? {}).map(
    (k) => k + (schema.required?.includes(k) ? "" : "?"),
  );
}
const rows = [];
for (const [path, methods] of Object.entries(paths)) {
  for (const [key, op] of Object.entries(methods)) {
    const method = key.toUpperCase();
    const [status, success] = Object.entries(op.responses).find(([code]) =>
      code.startsWith("2"),
    );
    const params = op.parameters ?? [];
    rows.push({
      method,
      path,
      status,
      workspace: params.some((p) => p.name === "X-Workspace-Id"),
      query: params.filter((p) => p.in === "query").map((p) => p.name),
      input: fields(op.requestBody?.content?.["application/json"]?.schema),
      output: fields(success.content?.["application/json"]?.schema),
    });
  }
}
if (!rows.some((op) => op.path === "/v1/overview"))
  throw Error("Expected the default v1 direct API.");
await writeFile(
  new URL("../src/features/docs/reference.json", import.meta.url),
  JSON.stringify(rows, null, 2) + "\n",
);
