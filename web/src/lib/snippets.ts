export const sample = {
  application_id: "99147655-a4ef-4c1f-8c22-5c47ef9be789",
  type: "document.completed",
  data: { document_id: "doc_123" },
  metadata: { source: "signing" },
};
export function examples(base: string, body: object = sample) {
  const data = JSON.stringify(body, null, 2);
  const url = base + "/events";
  return {
    curl: `curl -X POST '${url}' \\
  -H "Authorization: Bearer $SLUICE_API_KEY" \\
  -H 'Content-Type: application/json' \\
  --data-raw '${data.replaceAll("'", "'\\''")}'`,
    Python: `import json, os, requests

event = json.loads(${JSON.stringify(JSON.stringify(body))})
response = requests.post(
    "${url}",
    headers={"Authorization": "Bearer " + os.environ["SLUICE_API_KEY"]},
    json=event, allow_redirects=False, timeout=40,
)
print(response.status_code)`,
    JavaScript: `const response = await fetch("${url}", {
  method: "POST",
  redirect: "error",
  headers: {
    Authorization: "Bearer " + process.env.SLUICE_API_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(${data.replaceAll("\n", "\n  ")}),
});
console.log(response.status);`,
  };
}
