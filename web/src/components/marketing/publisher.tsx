"use client";
import { useRef, useState } from "react";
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
function requests(documentId: string) {
  const body = { ...sample, data: { document_id: documentId } };
  const snippets = examples(base, body);
  // This fixed example has string values and objects only. Both are valid Python literals.
  return {
    ...snippets,
    Python: `import os
import requests

event = ${JSON.stringify(body, null, 2)}
key = os.environ["SLUICE_API_KEY"]
response = requests.post(
    "${base}/events",
    headers={"Authorization": f"Bearer {key}"},
    json=event, allow_redirects=False, timeout=40,
)
print(response.status_code)`,
  };
}
function documentFrom(text: string): string | null {
  try {
    const data = JSON.parse(text);
    if (
      data &&
      typeof data.document_id === "string" &&
      /^doc_[a-z0-9_-]{1,32}$/i.test(data.document_id) &&
      Object.keys(data).length === 1
    )
      return data.document_id;
  } catch {
    /* Keep the last accepted example while editing. */
  }
  return null;
}
export function Publisher() {
  const { eventId, documentId, dispatch } = useSimulation();
  const [response, set] = useState(false);
  const responseTab = useRef<HTMLButtonElement>(null);
  const [previous, remember] = useState(eventId);
  const [text, edit] = useState(JSON.stringify({ document_id: documentId }));
  if (previous !== eventId) {
    remember(eventId);
    edit(JSON.stringify({ document_id: documentId }));
  }
  const draft = documentFrom(text);
  const request = requests(draft ?? documentId);
  const [lang, change] = useState<keyof typeof request>("curl");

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
        <button
          ref={responseTab}
          aria-pressed={response}
          onClick={() => set(true)}
        >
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
      <form
        className="runExample"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft) return;
          dispatch({ type: "publish", documentId: draft });
          set(true);
          responseTab.current?.focus();
        }}
      >
        {!response && (
          <>
            <label htmlFor="sampleData">Synthetic data · JSON</label>
            <input
              id="sampleData"
              value={text}
              maxLength={100}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={!draft}
              aria-describedby="demoHint"
              onChange={(e) => edit(e.target.value)}
            />
          </>
        )}
        <div id="demoHint" role="status">
          {!draft && !response ? (
            'Use one document_id, for example {"document_id":"doc_123"}. Start with doc_ and use 1–32 letters, digits, underscores or hyphens.'
          ) : response ? (
            <>
              201 accepted · Three deliveries ·{" "}
              <a href="#trace">View trace →</a>
            </>
          ) : (
            "Simulation · No requests sent"
          )}
        </div>
        {response ? (
          <button type="button" onClick={() => set(false)}>
            Edit request
          </button>
        ) : (
          <button className="btn primary" disabled={!draft}>
            Run example
          </button>
        )}
      </form>
    </div>
  );
}
