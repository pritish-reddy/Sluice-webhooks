"use client";
import { useQuery } from "@tanstack/react-query";
import { jsonObject, type Application } from "@/lib/resources";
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
  nameField,
  Validation,
  date,
} from "../dashboard/shared";
import { EndpointList } from "../endpoints/endpoints";
import { Code } from "@/components/ui/code";
function Form({ app }: { app?: Application }) {
  const { api, base } = useWorkspace();
  return (
    <Action
      primary={!app}
      action={app ? "Save changes" : "Create application"}
      trigger={app ? "Edit application" : undefined}
      run={async (data) => {
        let metadata;
        try {
          metadata = jsonObject(field(data, "metadata"));
        } catch {
          throw new Validation("Metadata must be a JSON object.");
        }
        const input = {
          metadata,
          name: nameField(data),
          external_id: field(data, "external") || null,
        };
        const saved = app
          ? await api.editApplication(app.id, input)
          : await api.createApplication(input);
        return {
          message: "Application saved.",
          ...(!app && {
            href: base + "/applications/" + saved.id,
            label: "Open application",
          }),
        };
      }}
    >
      {!app && (
        <p className="muted">
          Add one recipient. After saving, register the endpoints that should
          receive its events.
        </p>
      )}
      <label>
        Name
        <input
          required
          name="name"
          maxLength={150}
          defaultValue={app?.name}
          placeholder="HireStack"
        />
      </label>
      <label>
        External ID (optional)
        <input
          name="external"
          maxLength={255}
          defaultValue={app?.external_id ?? ""}
          placeholder="cus_1001"
        />
      </label>
      <label>
        Metadata · JSON object
        <textarea
          name="metadata"
          required
          defaultValue={JSON.stringify(app?.metadata ?? {}, null, 2)}
        />
      </label>
    </Action>
  );
}
export function Applications() {
  const { api } = useWorkspace();
  const q = usePages(["apps"], api.applications);
  return (
    <>
      <Heading
        title="Applications"
        description="Each application represents one recipient."
      >
        <Form />
      </Heading>
      <Result q={q}>
        {q.items.length ? (
          <Grid head={["Application", "Status", "External ID", "Created"]}>
            {q.items.map((a) => (
              <tr key={a.id}>
                <td>
                  <div className="resourceName">
                    <Ref path="applications" id={a.id} label={a.name} />
                    <code title={a.id}>{a.id.slice(0, 8)}…</code>
                  </div>
                </td>
                <td>
                  <Status value={a.is_active ? "active" : "disabled"} />
                </td>
                <td>{a.external_id ?? "—"}</td>
                <td>{date(a.created_at)}</td>
              </tr>
            ))}
          </Grid>
        ) : (
          <Empty title="No applications yet">
            Register your first customer to start routing events.
          </Empty>
        )}
        <More q={q} />
      </Result>
    </>
  );
}
export function ApplicationView({ id }: { id: string }) {
  const { api } = useWorkspace();
  const q = useQuery({
    queryKey: ["app", id],
    queryFn: ({ signal }) => api.application(id, signal),
  });
  const app = q.data;
  return (
    <Result q={q}>
      {app && (
        <>
          <Heading title={app.name}>
            <div className="flex gap-2 flex-wrap">
              <Form app={app} />
              <Action
                danger={app.is_active}
                action={
                  app.is_active ? "Disable application" : "Enable application"
                }
                run={async () => {
                  await api.editApplication(id, { is_active: !app.is_active });
                  return { message: "Application status changed." };
                }}
              >
                <p>
                  <strong>{app.name}</strong> ·{" "}
                  {app.is_active
                    ? "New publications and replay will be blocked. Existing history stays available."
                    : "Allow publication to this application again?"}
                </p>
              </Action>
            </div>
          </Heading>
          <section className="panel grid gap-4">
            <dl className="facts">
              <dt>Application ID</dt>
              <dd>
                <Id id={id} />
              </dd>
              <dt>Status</dt>
              <dd>
                <Status value={app.is_active ? "active" : "disabled"} />
              </dd>
              <dt>External ID</dt>
              <dd>{app.external_id ?? "—"}</dd>
              <dt>Created</dt>
              <dd>{date(app.created_at)}</dd>
            </dl>
            <HistoryLinks filter="application_id" id={id} />
            <details>
              <summary>Metadata</summary>
              <Code value={JSON.stringify(app.metadata, null, 2)} />
            </details>
          </section>
          <EndpointList app={app} />
        </>
      )}
    </Result>
  );
}
