"use client";
import {
  Action,
  Heading,
  Grid,
  Empty,
  usePages,
  useWorkspace,
  Result,
  More,
  Status,
  field,
  nameField,
  date,
  Validation,
} from "../dashboard/shared";
import { keyState } from "@/lib/resources";
export default function Keys() {
  const { api, owner } = useWorkspace();
  const q = usePages(["keys"], api.keys, owner);
  if (!owner)
    return (
      <Empty title="Owner access required">
        Only workspace owners can view or manage publisher keys.
      </Empty>
    );
  return (
    <>
      <Heading
        title="API keys"
        description="Publisher credentials for server-side use only."
      >
        <Action
          primary
          action="Create key"
          run={async (data) => {
            const raw = field(data, "expires");
            if (raw && !(Date.parse(raw) > Date.now()))
              throw new Validation("Choose a future time.");
            const issued = await api.issue(
              nameField(data),
              raw ? new Date(raw).toISOString() : undefined,
            );
            return {
              secret: issued.key,
              message:
                "Use this publisher key as a bearer token on your server.",
            };
          }}
        >
          <label>
            Name
            <input
              name="name"
              required
              maxLength={150}
              placeholder="Signing service"
            />
          </label>
          <label>
            Expiration (optional, local time)
            <input type="datetime-local" name="expires" />
          </label>
          <p className="muted">
            The full credential appears once after creation.
          </p>
        </Action>
      </Heading>
      <Result q={q}>
        {q.items.length ? (
          <Grid
            head={[
              "Name",
              "Prefix",
              "State",
              "Created",
              "Last used",
              "Expires",
              "Revoked",
              "Action",
            ]}
          >
            {q.items.map((k) => (
              <tr key={k.id}>
                <td>{k.name}</td>
                <td>
                  <code>{k.key_prefix}…</code>
                </td>
                <td>
                  <Status value={keyState(k)} />
                </td>
                <td>{date(k.created_at)}</td>
                <td>{date(k.last_used_at)}</td>
                <td>{date(k.expires_at)}</td>
                <td>{date(k.revoked_at)}</td>
                <td>
                  {keyState(k) === "active" ? (
                    <Action
                      action="Revoke key"
                      danger
                      run={async () => {
                        await api.revoke(k.id);
                        return { message: "Publisher key revoked." };
                      }}
                    >
                      Revoke {k.name}? Subsequent requests using this key will
                      fail immediately. This cannot be undone.
                    </Action>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </Grid>
        ) : (
          <Empty title="No publisher keys">
            Create a key to publish from your backend.
          </Empty>
        )}
        <More q={q} />
      </Result>
    </>
  );
}
