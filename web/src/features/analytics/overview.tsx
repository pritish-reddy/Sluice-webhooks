"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { CheckCircle2, ArrowRight, Circle } from "lucide-react";
import { keyState } from "@/lib/resources";
import {
  Heading,
  Result,
  usePages,
  useWorkspace,
  Empty,
  date,
  duration,
  More,
} from "../dashboard/shared";
const Trend = dynamic(() => import("./trend"), {
  ssr: false,
  loading: () => (
    <div className="h-64" role="status">
      Loading chart…
    </div>
  ),
});
function Guide() {
  const { base, api, owner } = useWorkspace();
  const keys = usePages(["keys"], api.keys, owner);
  const apps = usePages(["apps"], api.applications);
  const [chosen, select] = useState("");
  const app =
    apps.items.find((a) => a.id === chosen) ??
    apps.items.find((a) => a.is_active);
  const eps = usePages(
    ["endpoints", app?.id],
    (c, s) => api.endpoints(app!.id, c, s),
    !!app,
  );
  const ep = eps.items.find((e) => e.is_enabled);
  const tests = usePages(
    ["tests", ep?.id],
    (c, s) => api.events({ endpoint_id: ep!.id, type: "sluice.test" }, c, s),
    !!ep,
  );
  const test = tests.items.find((e) => e.synthetic);
  const deliveries = usePages(
    ["testResult", test?.id],
    (c, s) => api.deliveries({}, c, s, test!.id),
    !!test,
  );
  const delivery = deliveries.items[0];
  const steps = [
    ["Create a workspace", "workspace", true],
    [
      owner
        ? "Create an active publisher key"
        : "Ask an owner for publisher access",
      "api-keys",
      owner && keys.items.some((k) => keyState(k) === "active"),
    ],
    ["Register an active application", "applications", !!app],
    [
      "Register an enabled endpoint",
      app ? "applications/" + app.id : "endpoints",
      !!ep,
    ],
    ["Send a test webhook", ep ? "endpoints/" + ep.id : "endpoints", !!test],
    [
      "Inspect the attempt",
      delivery
        ? "deliveries/" + delivery.id
        : test
          ? "events/" + test.id
          : "deliveries",
      false,
    ],
  ] as const;
  return (
    <details className="panel" open={!test}>
      <summary className="font-semibold">
        First webhook checklist{" "}
        <span className="checklistCount">
          {steps.filter(([, , done]) => done).length} of {steps.length} checked
        </span>
      </summary>
      <p className="muted my-3">
        Based on loaded records and the newest enabled endpoint in the selected
        application. Open the final step to review the outcome.
      </p>
      {app && (
        <label className="mb-3 max-w-sm">
          Application
          <select value={app.id} onChange={(e) => select(e.target.value)}>
            {apps.items
              .filter((a) => a.is_active)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </label>
      )}
      {steps.map(([label, path, done]) => (
        <Link
          className="todo"
          data-complete={done}
          key={label}
          href={base + "/" + path}
        >
          {done ? (
            <CheckCircle2 aria-label="Complete" size={17} />
          ) : (
            <Circle aria-label="Open" size={17} />
          )}
          {label}
          <ArrowRight className="ml-auto" size={14} />
        </Link>
      ))}
      {(
        [
          [keys, "keys"],
          [apps, "applications"],
          [eps, "endpoints"],
          [tests, "tests"],
        ] as const
      ).map(([query, label]) =>
        query.hasNextPage ? (
          <div key={label}>
            More {label} available <More q={query} />
          </div>
        ) : null,
      )}
      {[keys, apps, eps, tests, deliveries].some((q) => q.error) && (
        <p role="alert">
          Some steps could not be checked. Refresh or open the relevant page.
        </p>
      )}
    </details>
  );
}
export default function Overview() {
  const { api, base } = useWorkspace();
  const [days, set] = useState(7);
  const q = useQuery({
    queryKey: ["overview", days],
    queryFn: ({ signal }) => api.overview(days, signal),
  });
  const d = q.data;
  return (
    <>
      <Heading
        title="Overview"
        description="Workspace activity · UTC, including synthetic tests"
      >
        <select
          aria-label="Date range"
          style={{ width: "auto" }}
          value={days}
          onChange={(e) => set(Number(e.target.value))}
        >
          {[1, 7, 14, 30, 90].map((n) => (
            <option key={n} value={n}>
              {n === 1 ? "Today" : "Last " + n + " days"}
            </option>
          ))}
        </select>
      </Heading>
      <Result q={q}>
        {d && (
          <>
            {!d.total_events && <Guide />}
            <dl className="panel metrics">
              {[
                ["Events", d.total_events],
                ["Deliveries", d.total_deliveries],
                [
                  "Success rate",
                  d.success_rate === null
                    ? "—"
                    : d.success_rate.toLocaleString("en", {
                        style: "percent",
                        maximumFractionDigits: 2,
                      }),
                ],
                ["Incomplete", d.incomplete],
                ["Successful", d.successful],
                ["Failed", d.failed],
                ["Avg. duration", duration(d.average_duration_ms)],
                ["Max. duration", duration(d.max_duration_ms)],
              ].map(([title, value]) => (
                <div
                  className="metric"
                  data-metric={value === 0 ? undefined : title}
                  key={title}
                >
                  <dt>{title}</dt>
                  <dd>
                    <b>{value.toLocaleString("en")}</b>
                  </dd>
                </div>
              ))}
            </dl>
            <section className="panel">
              <div className="row">
                <h2>Delivery trends</h2>
                <span className="muted">
                  UTC · {days === 1 ? "Today" : "Last " + days + " days"}
                </span>
              </div>
              {d.series.length ? (
                <Trend data={d} />
              ) : (
                <Empty title="No deliveries in this period">
                  Events with no matching subscriptions still count as accepted.
                </Empty>
              )}
              <details className="text-xs mt-4 muted">
                <summary>How these metrics work</summary>
                <p className="mt-2">
                  From {date(d.since)}. Success rate counts currently delivered
                  obligations divided by all deliveries created in the window.
                  Incomplete includes pending, delivering and unknown outcomes.
                  Duration covers completed attempts, including replays. Replay
                  can change earlier buckets. Only dates with deliveries appear.
                </p>
              </details>
            </section>
            <div className="pair">
              {(["events", "deliveries"] as const).map((path) => {
                const events = path === "events";
                const items = events ? d.recent_events : d.recent_failures;
                return (
                  <section key={path} className="panel">
                    <div className="row mb-3">
                      <h2>{events ? "Recent events" : "Recent failures"}</h2>
                      <Link
                        className="link"
                        aria-label={"View all " + path}
                        href={base + "/" + path}
                      >
                        View all
                      </Link>
                    </div>
                    {items.length ? (
                      items.map((e) => (
                        <Link
                          key={e.id}
                          href={base + "/" + path + "/" + e.id}
                          className="recent"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium">{e.type}</div>
                            <small className="muted">
                              {date(e.created_at)}
                            </small>
                          </div>
                          {"attempt_count" in e && (
                            <span className="failureCount">
                              {e.attempt_count}{" "}
                              {e.attempt_count === 1 ? "attempt" : "attempts"}
                            </span>
                          )}
                          <ArrowRight size={15} className="ml-auto" />
                        </Link>
                      ))
                    ) : (
                      <Empty
                        title={
                          events ? "No recent events" : "No failed deliveries"
                        }
                      />
                    )}
                  </section>
                );
              })}
            </div>
            {!!d.total_events && <Guide />}
          </>
        )}
      </Result>
    </>
  );
}
