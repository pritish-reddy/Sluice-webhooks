"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { states, uuid, type Filters, type State } from "@/lib/resources";
import {
  Grid,
  Result,
  More,
  Heading,
  Ref,
  Empty,
  Id,
  Status,
  useWorkspace,
  usePages,
  field,
  date,
} from "../dashboard/shared";
import { Code } from "@/components/ui/code";
function FilterForm({
  initial,
  apply,
}: {
  initial: Filters;
  apply: (f: Filters) => void;
}) {
  const [error, set] = useState("");
  return (
    <form
      className="panel filters"
      onReset={() => {
        set("");
        apply(initial);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        set("");
        const filters: Filters = {};
        for (const k of [
          "application_id",
          "endpoint_id",
          "type",
          "since",
          "until",
        ] as const) {
          const v = field(data, k);
          if (!v) continue;
          if (k.endsWith("_id") && !uuid.test(v)) {
            set("Use public UUIDs for application and endpoint filters.");
            return;
          }
          filters[k] =
            k === "since" || k === "until" ? new Date(v).toISOString() : v;
        }
        if (filters.since && filters.until && filters.since >= filters.until) {
          set("End must be after start.");
          return;
        }
        if (field(data, "status"))
          filters.status = field(data, "status") as State;
        apply(filters);
      }}
    >
      <label>
        Delivery status
        <select name="status">
          <option value="">All statuses</option>
          {states.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label>
        Event type
        <input name="type" maxLength={255} placeholder="Any type" />
      </label>
      <label>
        Application ID
        <input
          name="application_id"
          defaultValue={initial.application_id}
          placeholder="Any UUID"
        />
      </label>
      <label>
        Endpoint ID
        <input
          name="endpoint_id"
          defaultValue={initial.endpoint_id}
          placeholder="Any UUID"
        />
      </label>
      <label>
        From (local)
        <input type="datetime-local" name="since" />
      </label>
      <label>
        Before (local)
        <input type="datetime-local" name="until" />
      </label>
      <div className="flex flex-wrap gap-2 whitespace-nowrap">
        <button className="btn primary">Apply filters</button>
        <button className="btn" type="reset">
          Reset
        </button>
      </div>
      {error && (
        <p role="alert" className="failure col-span-full">
          {error}
        </p>
      )}
    </form>
  );
}
export function History({ events = false }: { events?: boolean }) {
  const { base } = useWorkspace();
  const params = useSearchParams();
  const router = useRouter();
  const resource = events ? "events" : "deliveries";
  const initial: Filters = {};
  for (const k of ["application_id", "endpoint_id"] as const) {
    const value = params.get(k);
    if (value && uuid.test(value)) initial[k] = value;
  }
  return (
    <>
      <Heading
        title={events ? "Events" : "Deliveries"}
        description={
          events
            ? "Accepted publications, including events without a destination."
            : "Current outcomes of logical deliveries. Select an ID for individual attempts."
        }
      >
        {events && (
          <Link className="btn primary" href={base + "/events/publish"}>
            Publishing playground
          </Link>
        )}
      </Heading>
      <form
        className="grid max-w-lg grid-cols-[minmax(0,1fr)_max-content] items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const id = field(new FormData(e.currentTarget), "id");
          if (uuid.test(id)) router.push(base + "/" + resource + "/" + id);
        }}
      >
        <input
          required
          name="id"
          aria-label="Public ID"
          placeholder={events ? "Find by event UUID" : "Find by delivery UUID"}
          pattern={uuid.source.slice(1, -1).replaceAll("a-f", "a-fA-F")}
        />
        <button className="btn">Open</button>
      </form>
      <Filtered
        key={JSON.stringify(initial) + events}
        events={events}
        initial={initial}
      />
    </>
  );
}
function Filtered({ initial, events }: { initial: Filters; events: boolean }) {
  const [filters, apply] = useState(initial);
  return (
    <>
      <FilterForm initial={initial} apply={apply} />
      {events ? (
        <EventList filters={filters} />
      ) : (
        <DeliveryList filters={filters} />
      )}
    </>
  );
}
function EventList({ filters }: { filters: Filters }) {
  const { api } = useWorkspace();
  const q = usePages(["events", filters], (c, s) => api.events(filters, c, s));
  return (
    <Result q={q}>
      {q.items.length ? (
        <Grid head={["Event ID", "Type", "Source", "Application", "Accepted"]}>
          {q.items.map((e) => (
            <tr key={e.id}>
              <td>
                <Ref path="events" id={e.id} />
              </td>
              <td>
                <Ref path="events" id={e.id} label={e.type} />
              </td>
              <td>{e.synthetic ? "Test" : "Publisher"}</td>
              <td>
                <Ref path="applications" id={e.application_id} />
              </td>
              <td>{date(e.created_at)}</td>
            </tr>
          ))}
        </Grid>
      ) : (
        <Empty title="No matching events">
          Try another filter or send a test from an enabled endpoint.
        </Empty>
      )}
      <More q={q} />
    </Result>
  );
}
export function DeliveryList({
  filters = {},
  eventId,
}: {
  filters?: Filters;
  eventId?: string;
}) {
  const { api } = useWorkspace();
  const q = usePages(["deliveries", filters, eventId], (c, s) =>
    api.deliveries(filters, c, s, eventId),
  );
  return (
    <Result q={q}>
      {q.items.length ? (
        <Grid
          head={[
            "Delivery ID",
            "Status",
            "Event",
            "Endpoint",
            "Attempts",
            "Created",
          ]}
        >
          {q.items.map((d) => (
            <tr key={d.id}>
              <td>
                <Ref id={d.id} path="deliveries" />
              </td>
              <td>
                <Status value={d.status} />
              </td>
              <td>
                <Ref path="events" id={d.event_id} label={d.type} />
              </td>
              <td>
                <Ref path="endpoints" id={d.endpoint_id} />
              </td>
              <td>{d.attempt_count}</td>
              <td>{date(d.created_at)}</td>
            </tr>
          ))}
        </Grid>
      ) : (
        <Empty
          title={eventId ? "No destinations matched" : "No matching deliveries"}
        />
      )}
      <More q={q} />
    </Result>
  );
}
export function EventView({ id }: { id: string }) {
  const { api } = useWorkspace();
  const q = useQuery({
    queryKey: ["event", id],
    queryFn: ({ signal }) => api.event(id, signal),
  });
  const e = q.data;
  return (
    <Result q={q}>
      {e && (
        <>
          <Heading
            title={e.type}
            description={
              (e.synthetic ? "Synthetic test" : "Publisher event") +
              " · Accepted " +
              date(e.created_at)
            }
          />
          <dl className="panel facts">
            <dt>Event ID</dt>
            <dd>
              <Id id={id} />
            </dd>
            <dt>Application</dt>
            <dd>
              <Ref
                path="applications"
                id={e.application_id}
                label={e.application_id}
              />
            </dd>
          </dl>
          <h2>Logical deliveries</h2>
          <DeliveryList eventId={id} />
          <div className="pair">
            {(["data", "metadata"] as const).map((key) => (
              <section key={key}>
                <h2 className="mb-3">
                  {key === "data" ? "Event data" : "Publisher metadata"}
                </h2>
                <Code value={JSON.stringify(e[key], null, 2)} />
              </section>
            ))}
          </div>
        </>
      )}
    </Result>
  );
}
