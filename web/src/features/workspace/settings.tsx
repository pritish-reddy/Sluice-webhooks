"use client";
import { useUser, SignOutButton, useClerk } from "@clerk/nextjs";
import {
  useWorkspace,
  Grid,
  Id,
  Heading,
  usePages,
  Result,
  date,
  More,
} from "../dashboard/shared";
export default function Settings() {
  const { workspace: w, api, profile } = useWorkspace();
  const q = usePages(["members"], api.members);
  const { openUserProfile } = useClerk();
  const { user } = useUser();
  return (
    <>
      <Heading
        title="Workspace"
        description="Switch or create workspaces from the workspace menu."
      />
      <div className="pair workspaceDetails">
        <section className="panel">
          <h2>{w.name}</h2>
          <dl className="facts">
            <dt>Workspace ID</dt>
            <dd>
              <Id id={w.id} />
            </dd>
            <dt>Slug</dt>
            <dd>{w.slug}</dd>
            <dt>Your role</dt>
            <dd className="roleLabel">{w.role}</dd>
            <dt>Created</dt>
            <dd>{date(w.created_at)}</dd>
          </dl>
        </section>
        <section className="panel">
          <h2>My account</h2>
          <p>
            {user?.fullName ||
              user?.primaryEmailAddress?.emailAddress ||
              "Clerk account"}
          </p>
          <div className="my-3">
            Sluice user <Id id={profile.id} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => openUserProfile()}>
              Manage profile
            </button>
            <SignOutButton>
              <button className="btn">Sign out</button>
            </SignOutButton>
          </div>
        </section>
      </div>
      <h2>Members</h2>
      <Result q={q}>
        <Grid head={["Member", "Role", "Joined"]}>
          {q.items.map((m) => (
            <tr key={m.id}>
              <td>
                {m.full_name || m.id} {m.id === profile.id && "(you)"}
              </td>
              <td>
                <span className="roleLabel">{m.role}</span>
              </td>
              <td>{date(m.joined_at)}</td>
            </tr>
          ))}
        </Grid>
        <More q={q} />
      </Result>
    </>
  );
}
