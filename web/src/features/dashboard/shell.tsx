"use client";
import { useState, useEffect, type ReactNode } from "react";
import {
  QueryClientProvider,
  QueryClient,
  useQuery,
} from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  BookOpen,
  LayoutDashboard,
  Boxes,
  Webhook,
  Radio,
  Send,
  KeyRound,
  Settings,
  Menu,
  Search,
  ChevronDown,
  Check,
  RefreshCw,
  Plus,
  Terminal,
} from "lucide-react";
import { Brand } from "@/components/ui/brand";
import { ThemeToggle, useTheme } from "@/components/ui/theme";
import type { dashboardApi, Workspace } from "@/lib/api";
import { uuid, validSlug } from "@/lib/resources";
import {
  Context,
  Failure,
  Loading,
  Modal,
  Task,
  Validation,
  field,
  nameField,
  More,
  usePages,
} from "./shared";
type Props = {
  api: ReturnType<typeof dashboardApi>;
  account: ReactNode;
  name: string;
  children: ReactNode;
};
const pages = [
  ["", "Overview", LayoutDashboard],
  ["applications", "Applications", Boxes],
  ["endpoints", "Endpoints", Webhook],
  ["events", "Events", Radio],
  ["deliveries", "Deliveries", Send],
  ["events/publish", "Playground", Terminal],
  ["api-keys", "API keys", KeyRound],
  ["workspace", "Workspace", Settings],
] as const;
export function Cache({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, staleTime: 0, gcTime: 0 },
          mutations: { retry: false },
        },
      }),
  );
  useEffect(() => () => client.clear(), [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
export function Console(props: Props) {
  const { theme } = useTheme();
  const workspaceId = usePathname().split("/")[2];
  return (
    <Cache key={workspaceId}>
      <div className="console" data-theme={theme}>
        <Shell {...props} />
      </div>
    </Cache>
  );
}
function Shell({ api, account, name, children }: Props) {
  const path = usePathname();
  const router = useRouter();
  const [id = "", section = "", detail] = path.split("/").slice(2);
  const base = "/dashboard/" + id;
  const me = useQuery({
    queryKey: ["me"],
    queryFn: ({ signal }) => api.me(signal),
  });
  const list = usePages(["workspaces"], api.workspaces, !!me.data);
  const scope = uuid.test(id) ? api.scope(id) : null;
  const current = useQuery({
    queryKey: ["workspace", id],
    queryFn: ({ signal }) => scope!.detail(signal),
    enabled: !!me.data && !!scope,
  });
  const ws = current.data;
  const [dialog, setDialog] = useState<
    "switch" | "create" | "menu" | "search" | null
  >(null);
  const [term, setTerm] = useState("");
  const [leaving, setLeaving] = useState(false);
  function choose(workspace: Workspace) {
    setDialog(null);
    if (workspace.id === id) return;
    setLeaving(true);
    router.replace("/dashboard/" + workspace.id);
  }
  const first = list.items[0]?.id;
  useEffect(() => {
    if (leaving || !me.data || !first) return;
    const key = "sluice:workspace:" + me.data.id;
    if (ws && ws.id === id) localStorage.setItem(key, id);
    else if (!id) {
      const saved = localStorage.getItem(key);
      router.replace(
        "/dashboard/" + (saved && uuid.test(saved) ? saved : first),
      );
    }
  }, [leaving, me.data, first, id, ws, router]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault();
        setTerm("");
        setDialog("search");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const active =
    section === "events" && detail === "publish" ? "events/publish" : section;
  const heading = pages.find(([slug]) => section === slug)?.[1] ?? "Dashboard";
  function links(search = "") {
    return (
      <nav aria-label="Workspace navigation">
        {search &&
          !pages.some(([, label]) =>
            label.toLowerCase().includes(search.toLowerCase()),
          ) &&
          !"documentation".includes(search.toLowerCase()) && (
            <p role="status" className="muted p-3">
              No matching pages
            </p>
          )}
        {pages
          .filter(([, label]) =>
            label.toLowerCase().includes(search.toLowerCase()),
          )
          .map(([slug, label, Icon]) => (
            <Link
              key={label}
              data-page={slug}
              aria-current={active === slug ? "page" : undefined}
              href={base + (slug ? "/" + slug : "")}
              onClick={() => setDialog(null)}
            >
              <Icon size={17} />
              {label}
            </Link>
          ))}
        {"documentation".includes(search.toLowerCase()) && (
          <Link href="/docs" onClick={() => setDialog(null)}>
            <BookOpen size={17} />
            Documentation
          </Link>
        )}
      </nav>
    );
  }
  const switcher = (
    <button className="switcher" onClick={() => setDialog("switch")}>
      <span className="workspaceInitial" aria-hidden>
        {ws?.name.slice(0, 1)}
      </span>
      <span className="workspaceName">
        {ws?.name ?? "Workspaces"}
        <small>{ws?.role}</small>
      </span>
      <ChevronDown size={16} />
    </button>
  );
  const controls = (
    <div className="flex gap-2 items-center">
      <ThemeToggle compact />
      {account}
    </div>
  );
  const create = (
    <button className="btn primary" onClick={() => setDialog("create")}>
      <Plus size={16} />
      Create workspace
    </button>
  );
  const close = () => setDialog(null);
  const error = me.error || list.error || current.error;
  const ready = me.data && ws && scope && !error && ws.id === id && !leaving;
  const workspaceList = (
    <div className="grid gap-2">
      {list.items.map((w) => (
        <button key={w.id} className="menuItem" onClick={() => choose(w)}>
          <span className="truncate">
            {w.name}
            <small>
              {w.slug} · {w.role}
            </small>
          </span>
          {id === w.id && <Check size={16} />}
        </button>
      ))}
      <More q={list} />
      {create}
    </div>
  );
  return (
    <>
      {ready && me.data && ws ? (
        <div className="consoleGrid">
          <aside className="rail">
            <Brand />
            {switcher}
            <button
              className="find"
              onClick={() => {
                setTerm("");
                setDialog("search");
              }}
            >
              <Search size={16} />
              Quick find <kbd>Ctrl K</kbd>
            </button>
            <span className="railLabel">Workspace</span>
            {links()}
            <div className="railAccount mt-auto">
              <div className="flex gap-2 items-center">
                <span className="truncate">{name}</span>
                {controls}
              </div>
            </div>
          </aside>
          <div className="min-w-0">
            <header className="top">
              <div className="mobileRow">
                <button
                  className="iconBtn"
                  aria-label="Open navigation"
                  onClick={() => setDialog("menu")}
                >
                  <Menu size={20} />
                </button>
                <Brand icon />
                {switcher}
                {controls}
              </div>
              <div className="crumbs">
                <Link href={base}>{ws.name}</Link> /{" "}
                <Link href={base + (section ? "/" + section : "")}>
                  {heading}
                </Link>
                {detail && (
                  <>
                    {" "}
                    /{" "}
                    {detail === "publish" ? (
                      "Playground"
                    ) : (
                      <code>{detail.slice(0, 8)}</code>
                    )}
                  </>
                )}
              </div>
              <button
                className="iconBtn"
                aria-label="Refresh data"
                onClick={() => window.location.reload()}
              >
                <RefreshCw size={16} />
              </button>
            </header>
            <main className="work">
              <Cache key={path + ":" + ws.role}>
                <Context.Provider
                  value={{
                    workspace: ws,
                    api: scope!,
                    profile: me.data,
                    owner: ws.role === "owner",
                    base,
                  }}
                >
                  {children}
                </Context.Provider>
              </Cache>
            </main>
          </div>
        </div>
      ) : (
        <main className="mx-auto max-w-lg px-5 py-16 grid gap-7">
          <div className="flex justify-between">
            <Brand />
            {controls}
          </div>
          {error || (id && !scope) ? (
            <>
              <Failure error={error} retry={() => window.location.reload()} />
              {workspaceList}
            </>
          ) : list.data && !first && !id ? (
            <section className="panel onboard grid gap-4">
              <p className="eyebrow">Welcome to Sluice</p>
              <h1>Create your first workspace</h1>
              <p className="muted">
                Start with a home for your publisher keys, applications and
                delivery history. You’ll be its owner.
              </p>
              {create}
            </section>
          ) : (
            <Loading />
          )}
        </main>
      )}
      {dialog === "switch" && (
        <Modal title="Switch workspace" close={close}>
          {workspaceList}
        </Modal>
      )}
      {dialog === "create" && (
        <Task
          action="Create workspace"
          close={close}
          run={async (data) => {
            const slug = field(data, "slug");
            if (!validSlug(slug))
              throw new Validation(
                "Use letters, digits and single hyphens between words.",
              );
            const w = await api.create({ name: nameField(data), slug });
            choose(w);
            void list.refetch();
          }}
        >
          <p className="muted">
            You’ll own this workspace. Its credentials and delivery history are
            separate from your other workspaces.
          </p>
          <label>
            Name
            <input
              required
              name="name"
              maxLength={150}
              placeholder="SignFlow"
            />
          </label>
          <label>
            Slug
            <input
              required
              name="slug"
              maxLength={100}
              placeholder="signflow"
            />
          </label>
          <p className="muted">
            Use letters, digits and single hyphens. Slugs are unique and saved
            in lowercase.
          </p>
        </Task>
      )}
      {ready && (dialog === "menu" || dialog === "search") && (
        <Modal
          title={dialog === "menu" ? "Navigate" : "Quick find"}
          close={close}
        >
          <div
            className="palette"
            onKeyDown={(e) => {
              const entries = Array.from(
                e.currentTarget.querySelectorAll<HTMLElement>("input,a"),
              );
              if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                entries[1]?.click();
              }
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              const index = entries.indexOf(e.target as HTMLElement);
              entries[
                (index + (e.key === "ArrowDown" ? 1 : -1) + entries.length) %
                  entries.length
              ]?.focus();
            }}
          >
            {dialog === "search" && (
              <input
                aria-label="Find a page"
                placeholder="Find a page…"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
            )}
            <div className="command">
              {links(dialog === "menu" ? "" : term.trim())}
            </div>
            {dialog === "search" && (
              <p className="keyHelp">↑ ↓ Navigate · Enter Open · Esc Close</p>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
