"use client";
import { useState } from "react";
import {
  useWorkspace,
  usePages,
  More,
  Result,
  Heading,
  field,
  Empty,
} from "../dashboard/shared";
import { jsonObject, eventType } from "@/lib/resources";
import { PublisherCode } from "@/components/ui/code";
export function Playground() {
  const { api } = useWorkspace();
  const apps = usePages(["apps"], api.applications);
  const [body, set] = useState<object>();
  const [error, show] = useState("");
  return (
    <>
      <Heading
        title="Publishing playground"
        description="Build a request for your server. Nothing is sent from this page."
      />
      <p className="hint">
        Use synthetic data. Set SLUICE_API_KEY privately on the publishing
        server. Every submission creates an independent event, even with
        identical input. Check history before repeating.
      </p>
      <Result q={apps}>
        <div className="pair items-start">
          <div>
            {apps.items.length ? (
              <form
                className="panel grid gap-4"
                onChange={() => set(undefined)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  show("");
                  try {
                    const type = field(data, "type");
                    if (!eventType.test(type))
                      throw new Error("Use an exact dot-separated event name.");
                    set({
                      application_id: field(data, "app"),
                      type,
                      data: jsonObject(field(data, "data")),
                      metadata: jsonObject(field(data, "metadata")),
                    });
                  } catch (err) {
                    show((err as Error).message);
                  }
                }}
              >
                <label>
                  Application
                  <select required name="app" defaultValue="">
                    <option disabled value="">
                      Choose active application
                    </option>
                    {apps.items.map((a) => (
                      <option key={a.id} disabled={!a.is_active} value={a.id}>
                        {a.name} · {a.id.slice(0, 8)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Type
                  <input
                    name="type"
                    required
                    maxLength={255}
                    defaultValue="document.completed"
                  />
                </label>
                <label>
                  Data
                  <textarea
                    name="data"
                    required
                    defaultValue='{"document_id":"doc_123"}'
                  />
                </label>
                <label>
                  Metadata
                  <textarea name="metadata" required defaultValue="{}" />
                </label>
                {error && (
                  <p role="alert" className="failure">
                    {error}
                  </p>
                )}
                <button className="btn primary">Generate examples</button>
              </form>
            ) : (
              <Empty title="Register an application to get started" />
            )}
            <More q={apps} />
          </div>
          {body ? (
            <PublisherCode body={body} />
          ) : (
            <Empty title="Your request will appear here">
              Generate curl, Python and JavaScript examples.
            </Empty>
          )}
        </div>
      </Result>
    </>
  );
}
