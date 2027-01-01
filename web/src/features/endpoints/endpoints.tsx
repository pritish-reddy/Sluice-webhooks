"use client";
import Link from "next/link";
import { useState, useId } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  readSubscriptions,
  type Endpoint,
  type Application,
} from "@/lib/resources";
import {
  Action,
  Heading,
  Empty,
  Grid,
  Id,
  usePages,
  useWorkspace,
  Result,
  More,
  Status,
  HistoryLinks,
  Ref,
  field,
  Validation,
  date,
} from "../dashboard/shared";
function EndpointForm({ appId, ep }: { appId: string; ep?: Endpoint }) {
  const { api, owner, base } = useWorkspace();
  const hint = useId();
  return (
    <Action
      primary={!ep}
      action={ep ? "Save endpoint" : "Create endpoint"}
      trigger={ep ? "Edit endpoint" : undefined}
      run={async (data) => {
        const url = ep && !owner ? ep.url : field(data, "url");
        let destination: URL;
        try {
          destination = new URL(url);
        } catch (cause) {
          if (!(cause instanceof TypeError)) throw cause;
          throw new Validation(
            "Enter a valid public HTTPS endpoint URL without embedded credentials or a fragment.",
          );
        }
        const authority = /^https:\/\/([^/?#]*)/i.exec(url)?.[1];
        if (
          url !== url.trim() ||
          destination.protocol !== "https:" ||
          !authority ||
          !destination.hostname ||
          destination.username !== "" ||
          destination.password !== "" ||
          authority?.includes("@") ||
          url.includes("#") ||
          destination.port === "0"
        )
          throw new Validation(
            "Enter a valid public HTTPS endpoint URL without embedded credentials or a fragment.",
          );
        const changed = ep && url !== ep.url;
        if (changed && !data.has("confirm"))
          throw new Validation("Confirm replacement of the signing secret.");
        let subscriptions;
        try {
          subscriptions = readSubscriptions(field(data, "subscriptions"));
        } catch (e) {
          throw new Validation((e as Error).message);
        }
        const input = {
          subscriptions,
          description: field(data, "description") || null,
        };
        const saved = ep
          ? await api.editEndpoint(ep.id, {
              ...input,
              ...(changed ? { url } : {}),
            })
          : await api.createEndpoint(appId, {
              url,
              ...input,
              is_enabled: data.has("enabled"),
            });
        return {
          message: saved.signing_secret
            ? "Install this signing secret on the receiver before sending."
            : "Endpoint saved.",
          secret: saved.signing_secret,
          ...(!ep && {
            href: base + "/endpoints/" + saved.id,
            label: "View endpoint",
          }),
        };
      }}
    >
      <label>
        Destination URL
        <input
          type="url"
          name="url"
          defaultValue={ep?.url}
          required
          maxLength={2048}
          disabled={!!ep && !owner}
          placeholder="https://receiver.example/hook"
        />
      </label>
      <p className="muted">
        {ep && !owner
          ? "Only owners can change the URL."
          : "Use a public HTTPS address permitted by the operator’s destination policy."}
      </p>
      {ep && owner && (
        <label>
          <span>
            <input type="checkbox" name="confirm" />
            If I change the URL, replace the signing secret immediately.
            Previous deliveries cannot be replayed to a different URL.
          </span>
        </label>
      )}
      <label>
        Description
        <input
          name="description"
          maxLength={500}
          defaultValue={ep?.description ?? ""}
        />
      </label>
      <label>
        Subscriptions
        <textarea
          name="subscriptions"
          aria-describedby={hint}
          defaultValue={ep?.subscriptions.join("\n")}
          placeholder="document.completed"
        />
      </label>
      <p className="muted" id={hint}>
        Up to 50 exact, case-sensitive names separated by commas or lines. Empty
        matches nothing.
      </p>
      {!ep && (
        <label>
          <span>
            <input type="checkbox" name="enabled" defaultChecked />
            Enable on creation
          </span>
        </label>
      )}
    </Action>
  );
}
export function EndpointList({ app }: { app: Application }) {
  const { api } = useWorkspace();
  const q = usePages(["endpoints", app.id], (c, s) =>
    api.endpoints(app.id, c, s),
  );
  return (
    <>
      <div className="row">
        <h2>Destinations for {app.name}</h2>
        {app.is_active ? (
          <EndpointForm appId={app.id} />
        ) : (
          <p>Enable this application to register destinations.</p>
        )}
      </div>
      <Result q={q}>
        {q.items.length ? (
          <Grid head={["Destination", "Status", "Subscriptions", "Created"]}>
            {q.items.map((e) => (
              <tr key={e.id}>
                <td>
                  <Ref path="endpoints" id={e.id} label={e.url} />
                </td>
                <td>
                  <Status value={e.is_enabled ? "enabled" : "disabled"} />
                </td>
                <td>
                  <div className="resourceName">
                    {e.subscriptions.length ? (
                      <>
                        <code>{e.subscriptions[0]}</code>
                        {e.subscriptions.length > 1 && (
                          <small>+{e.subscriptions.length - 1} more</small>
                        )}
                      </>
                    ) : (
                      "No matching events"
                    )}
                  </div>
                </td>
                <td>{date(e.created_at)}</td>
              </tr>
            ))}
          </Grid>
        ) : (
          <Empty title="No endpoints yet">
            Register an approved HTTPS destination.{" "}
            <Link className="link" href="/docs/endpoints">
              Configure approved URLs
            </Link>
          </Empty>
        )}
        <More q={q} />
      </Result>
    </>
  );
}
export function Endpoints() {
  const { api, base } = useWorkspace();
  const apps = usePages(["apps"], api.applications);
  const [selected, choose] = useState("");
  const app = apps.items.find((a) => a.id === selected) ?? apps.items[0];
  return (
    <>
      <Heading
        title="Endpoints"
        description="Destinations are listed per application."
      />
      <Result q={apps}>
        {app ? (
          <>
            <label className="max-w-sm">
              Application
              <select value={app.id} onChange={(e) => choose(e.target.value)}>
                {apps.items.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            <More q={apps} />
            <EndpointList key={app.id} app={app} />
          </>
        ) : (
          <Empty title="Create an application first">
            <Link className="link" href={base + "/applications"}>
              Go to applications
            </Link>
          </Empty>
        )}
      </Result>
    </>
  );
}
export function EndpointView({ id }: { id: string }) {
  const { api, owner, base } = useWorkspace();
  const q = useQuery({
    queryKey: ["endpoint", id],
    queryFn: ({ signal }) => api.endpoint(id, signal),
  });
  const ep = q.data;
  return (
    <Result q={q}>
      {ep && (
        <>
          <Heading
            title="Endpoint"
            description="Signed HTTP requests go to this receiver."
          >
            <EndpointForm appId={ep.application_id} ep={ep} />
          </Heading>
          <section className="panel grid gap-5">
            <dl className="facts">
              <dt>Destination</dt>
              <dd className="destination">
                <code>{ep.url}</code>
              </dd>
              <dt>Endpoint ID</dt>
              <dd>
                <Id id={id} />
              </dd>
              <dt>Application</dt>
              <dd>
                <Ref
                  id={ep.application_id}
                  path="applications"
                  label={ep.application_id}
                />
              </dd>
              <dt>Status</dt>
              <dd>
                <Status value={ep.is_enabled ? "enabled" : "disabled"} />
              </dd>
              <dt>Description</dt>
              <dd>{ep.description || "—"}</dd>
              <dt>Subscriptions</dt>
              <dd>
                {ep.subscriptions.length
                  ? ep.subscriptions.map((s) => (
                      <code key={s} className="subscription">
                        {s}
                      </code>
                    ))
                  : "No matching events"}
              </dd>
              <dt>Updated</dt>
              <dd>{date(ep.updated_at)}</dd>
            </dl>
            <HistoryLinks filter="endpoint_id" id={id} />
          </section>
          <div className="flex flex-wrap gap-3">
            {ep.is_enabled && (
              <Action
                action="Send test"
                run={async () => {
                  const event = await api.test(id);
                  return {
                    message:
                      "Test event accepted. Inspect the delivery for the receiver outcome.",
                    href: base + "/events/" + event.id,
                    label: "Inspect event",
                  };
                }}
              >
                <p>
                  Send a synthetic <code>sluice.test</code> webhook to{" "}
                  <strong>{ep.url}</strong>? This creates a real event
                  regardless of subscriptions.
                </p>
              </Action>
            )}
            <Action
              action={ep.is_enabled ? "Disable endpoint" : "Enable endpoint"}
              danger={ep.is_enabled}
              run={async () => {
                await api.editEndpoint(id, { is_enabled: !ep.is_enabled });
                return { message: "Endpoint status updated." };
              }}
            >
              {ep.is_enabled
                ? "Stop new deliveries to this endpoint? History will remain accessible."
                : "Resume sending matching events to this destination?"}
            </Action>
            {owner && (
              <Action
                action="Rotate secret"
                danger
                run={async () => ({
                  secret: (await api.rotate(id)).signing_secret,
                  message: "Update the receiver before resuming delivery.",
                })}
              >
                <p>
                  Replace the signing secret for <strong>{ep.url}</strong>{" "}
                  immediately? The old one stops working. The new secret appears
                  once.
                </p>
              </Action>
            )}
          </div>
        </>
      )}
    </Result>
  );
}
