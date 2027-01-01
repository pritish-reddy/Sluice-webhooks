"use client";
import { useState } from "react";
import { Code } from "@/components/ui/code";
import { apiBase } from "@/lib/api";
import { examples, sample } from "@/lib/snippets";
import { useSimulation } from "./examples";
import type { Accepted } from "@/lib/resources";

const accepted: Omit<Accepted, "id"> = {
  application_id: sample.application_id,
  type: sample.type,
  status: "accepted",
  delivery_count: 3,
  created_at: "2026-05-22T12:00:00Z",
};
const base = apiBase();
const snippets = examples(base);
// This fixed example has string values and objects only. Both are valid Python literals.
const request = {
  ...snippets,
  Python: `import os
import requests

event = ${JSON.stringify(sample, null, 2)}
key = os.environ["SLUICE_API_KEY"]
response = requests.post(
    "${base}/events",
    headers={"Authorization": f"Bearer {key}"},
    json=event, allow_redirects=False, timeout=40,
)
print(response.status_code)`,
};

export function Publisher() {
  const { eventId } = useSimulation();
  const [lang, change] = useState<keyof typeof request>("curl");
  const [response, set] = useState(false);
  return (
    <div className="requestEditor">
      <div
        className="editorViews"
        role="group"
        aria-label="Publisher example view"
      >
        <button aria-pressed={!response} onClick={() => set(false)}>
          Request
        </button>
        <button aria-pressed={response} onClick={() => set(true)}>
          Example response
        </button>
        <span>{response ? "201 Created" : "POST /events"}</span>
      </div>
      <div
        className="editorLanguages"
        role="group"
        aria-label="Example language"
        hidden={response}
      >
        {(Object.keys(request) as (keyof typeof request)[]).map((language) => (
          <button
            key={language}
            aria-pressed={language === lang}
            onClick={() => change(language)}
          >
            {language}
          </button>
        ))}
      </div>
      {response && (
        <div className="locationLine">
          <b>201 Created · </b>Location{" "}
          <code>
            {new URL(base).pathname}/events/{eventId}
          </code>
        </div>
      )}
      <Code
        key={response ? "response" : lang}
        value={
          response
            ? JSON.stringify({ id: eventId, ...accepted }, null, 2)
            : request[lang]
        }
        language={response ? "json" : lang.toLowerCase()}
      >
        <span className="sr-only">{response ? "Example response" : lang}</span>
      </Code>
    </div>
  );
}
