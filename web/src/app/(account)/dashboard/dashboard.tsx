"use client";

import Link from "next/link";
import { UserButton, useAuth, useUser } from "@clerk/nextjs";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ApiError, dashboardApi, type Profile, type Workspace } from "@/lib/api";

function message(error: unknown) {
  const detail = errorDetail(error);
  return error instanceof ApiError && error.requestId
    ? detail + " Request ID " + error.requestId
    : detail;
}

function errorDetail(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401: return "Your session was rejected. Sign out and sign in again.";
      case 409: return "That slug is already taken. Choose another.";
      case 422: return error.invalidCursor
        ? "Refresh to restart the workspace list."
        : "Check the name and slug, then try again.";
      case 503: return "A service is temporarily unavailable. Refresh before trying again.";
    }
  }
  return "Couldn’t reach Sluice. Refresh to check your workspaces before retrying.";
}

export default function Dashboard() {
  const { user, isLoaded } = useUser();
  const { sessionId } = useAuth();
  if (!isLoaded) return <p role="status">Loading your account…</p>;
  if (!user || !sessionId) return <Link className="link" href="/sign-in">Sign in to continue</Link>;

  return (
    <>
      <div className="my-9 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">Workspaces</h1>
          <p className="mt-1 truncate text-slate-600">
            Signed in as {user.fullName || user.primaryEmailAddress?.emailAddress || user.username || "a Clerk user"}
          </p>
        </div>
        <UserButton />
      </div>
      <WorkspacePanel key={sessionId} />
    </>
  );
}

function WorkspacePanel() {
  const { getToken } = useAuth();
  const api = useMemo(() => dashboardApi(getToken), [getToken]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [items, setItems] = useState<Workspace[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const me = await api.me(signal);
        const page = await api.workspaces(undefined, signal);
        if (signal.aborted) return;
        setProfile(me);
        setItems(page.items);
        setCursor(page.next_cursor);
      } catch (err) {
        if (!signal.aborted) setError(message(err));
      }
    }
    void load();
    return () => controller.abort();
  }, [api]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const created = await api.create({
        name: String(data.get("name")),
        slug: String(data.get("slug")),
      });
      setItems(previous => [created, ...previous]);
      form.reset();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function more() {
    if (!cursor) return;
    setBusy(true);
    setError("");
    try {
      const page = await api.workspaces(cursor);
      setItems(previous => [...previous, ...page.items]);
      setCursor(page.next_cursor);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && <p role="alert" className="mb-5 break-all rounded-lg bg-red-50 p-4 text-red-900">{error}</p>}
      {!profile && !error && <p role="status">Loading your workspaces…</p>}
      {profile && (
        <>
          <p className="mb-6 text-sm text-slate-600">Sluice user <code className="break-all">{profile.id}</code></p>
          <div className="grid items-start gap-5 md:grid-cols-[1.3fr_1fr]">
            <section className="panel" aria-live="polite">
              <h2 className="text-lg font-semibold">Your workspaces</h2>
              {!items.length && <p className="mt-4 text-slate-600">Create your first workspace to get started.</p>}
              <ul className="divide-y divide-slate-200">
                {items.map(workspace => (
                  <li key={workspace.id} className="flex items-center justify-between gap-4 py-4">
                    <div className="min-w-0 break-words">
                      <p className="font-semibold">{workspace.name}</p>
                      <p className="text-sm text-slate-600">{workspace.slug}</p>
                    </div>
                    <span className="rounded-md bg-teal-50 px-2 py-1 text-sm text-teal-900">{workspace.role}</span>
                  </li>
                ))}
              </ul>
              {cursor && <button className="link" disabled={busy} onClick={more}>Load more</button>}
            </section>
            <form className="panel grid gap-5" onSubmit={create}>
              <h2 className="text-lg font-semibold">New workspace</h2>
              <label className="font-medium">Name
                <input name="name" placeholder="SignFlow" required maxLength={150} />
              </label>
              <label className="font-medium">Slug
                <input name="slug" placeholder="signflow" required maxLength={100} aria-describedby="slug-help" />
                <span id="slug-help" className="mt-2 block text-sm font-normal text-slate-600">
                  Use letters A–Z, digits and single hyphens between words.
                </span>
              </label>
              <button className="action" disabled={busy}>Create workspace</button>
            </form>
          </div>
        </>
      )}
    </>
  );
}
