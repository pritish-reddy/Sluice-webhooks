"use client";
import { useQuery } from "@tanstack/react-query";
import { canReplay } from "@/lib/resources";
import {
  Action,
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
  duration,
} from "../dashboard/shared";
export function DeliveryView({ id }: { id: string }) {
  const { api, workspace } = useWorkspace();
  const q = useQuery({
    queryKey: ["delivery", id],
    queryFn: ({ signal }) => api.delivery(id, signal),
  });
  const d = q.data;
  const attempts = usePages(["attempts", id], (c, s) => api.attempts(id, c, s));
  return (
    <Result q={q}>
      {d && (
        <>
          <Heading title="Delivery details" description={d.type}>
            {canReplay(workspace.role, d.status) && (
              <Action
                action="Replay delivery"
                danger
                run={async (data) => {
                  const result = await api.replay(
                    id,
                    field(data, "reason") || undefined,
                  );
                  return {
                    message: `Attempt ${result.attempt_number} recorded as ${result.status}. The delivery ID is unchanged.`,
                  };
                }}
              >
                <p>
                  The receiver may already have processed this delivery.
                  Reconcile its inbox first. Replay sends the same bytes and
                  delivery ID with a fresh signature to the unchanged
                  destination.
                </p>
                <label>
                  Reason (optional)
                  <input
                    name="reason"
                    maxLength={255}
                    placeholder="Receiver restored"
                  />
                </label>
                <p className="muted">
                  Keep sensitive information out of the reason.
                </p>
              </Action>
            )}
          </Heading>
          <section className="panel grid gap-4">
            <dl className="facts">
              <dt>Delivery ID</dt>
              <dd>
                <Id id={id} />
              </dd>
              <dt>Outcome</dt>
              <dd>
                <Status value={d.status} />
              </dd>
              {(["event", "application", "endpoint"] as const).map((key) => (
                <div key={key} className="contents">
                  <dt className="capitalize">{key}</dt>
                  <dd>
                    <Ref
                      path={key + "s"}
                      id={d[`${key}_id`]}
                      label={d[`${key}_id`]}
                    />
                  </dd>
                </div>
              ))}
              <dt>Created</dt>
              <dd>{date(d.created_at)}</dd>
              <dt>Last attempt</dt>
              <dd>{date(d.last_attempt_at)}</dd>
              <dt>Delivered</dt>
              <dd>{date(d.delivered_at)}</dd>
            </dl>
            <p className="hint">
              {
                {
                  pending: "Committed without a completed dispatch.",
                  delivering:
                    "Dispatch started. An interruption can leave it incomplete.",
                  delivered: "The destination responded with HTTP 2xx.",
                  failed:
                    "The attempt failed. Review its classification before replay.",
                  unknown:
                    "The remote effect is unknown. Check receiver records before replay.",
                }[d.status]
              }{" "}
              No automatic retries.
            </p>
          </section>
          <h2>Attempts · {d.attempt_count}</h2>
          <Result q={attempts}>
            {attempts.items.length ? (
              <ol className="timeline">
                {attempts.items.map((a) => (
                  <li className="panel" key={a.id}>
                    <div className="row mb-4">
                      <h3>Attempt {a.attempt_number}</h3>
                      <Status value={a.status} />
                    </div>
                    <dl className="facts">
                      <dt>HTTP response</dt>
                      <dd>{a.response_status_code ?? "None observed"}</dd>
                      <dt>Duration</dt>
                      <dd>{duration(a.duration_ms)}</dd>
                      <dt>Classification</dt>
                      <dd>
                        {a.error_type === "timeout"
                          ? "Timeout · remote effect unknown"
                          : (a.error_type ?? "—")}
                      </dd>
                      <dt>Started</dt>
                      <dd>{date(a.started_at)}</dd>
                      <dt>Signed</dt>
                      <dd>{date(a.signed_at)}</dd>
                      <dt>Finished</dt>
                      <dd>{date(a.finished_at)}</dd>
                      {a.reason && (
                        <>
                          <dt>Replay reason</dt>
                          <dd>{a.reason}</dd>
                        </>
                      )}
                    </dl>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty title="No attempt recorded" />
            )}
            <More q={attempts} />
          </Result>
        </>
      )}
    </Result>
  );
}
