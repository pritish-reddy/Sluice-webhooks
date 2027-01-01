"use client";
import {
  createContext,
  useContext,
  useState,
  useRef,
  useId,
  type ReactNode,
  type FormEvent,
  type CSSProperties,
} from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { Inbox, X, Plus, ArrowRight, LoaderCircle } from "lucide-react";
import {
  ApiError,
  type ScopedApi,
  type Workspace,
  type Profile,
} from "@/lib/api";
import type { Page } from "@/lib/resources";
import { CopyButton } from "@/components/ui/copy";
export const Context = createContext<{
  api: ScopedApi;
  workspace: Workspace;
  profile: Profile;
  base: string;
  owner: boolean;
} | null>(null);
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error("Workspace required");
  return value;
}
export function usePages<T>(
  queryKey: readonly unknown[],
  read: (cursor: string | undefined, signal: AbortSignal) => Promise<Page<T>>,
  enabled = true,
) {
  const q = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => read(pageParam, signal),
    getNextPageParam: (p) => p.next_cursor ?? undefined,
    enabled,
  });
  return { ...q, items: q.data?.pages.flatMap((page) => page.items) ?? [] };
}
export function Failure({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  const e = error instanceof ApiError ? error : null;
  return (
    <div role="alert" className="failure">
      {e?.message ??
        "Couldn’t reach Sluice. Check the connection and refresh before retrying."}
      {e?.requestId && (
        <div className="requestId">
          Request ID <code>{e.requestId}</code>
          <CopyButton compact value={e.requestId} label="Copy request ID" />
        </div>
      )}
      {e?.status === 401 && (
        <Link className="link ml-2" href="/sign-in">
          Sign in
        </Link>
      )}
      {retry && (
        <button
          className="link ml-2"
          onClick={() => {
            if (e?.invalidCursor) window.location.reload();
            else retry();
          }}
        >
          Refresh
        </button>
      )}
    </div>
  );
}
export function Loading() {
  return (
    <div role="status" className="loadingRows">
      <LoaderCircle size={18} className="motion-safe:animate-spin" />
      Loading…
      <span aria-hidden />
      <span aria-hidden />
    </div>
  );
}
type ReadState = { error: unknown; isPending: boolean; refetch: () => void };
export function Result({ q, children }: { q: ReadState; children: ReactNode }) {
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  if (q.isPending) return <Loading />;
  return children;
}
export function More({
  q,
}: {
  q: {
    hasNextPage: boolean;
    fetchNextPage: () => void;
    isFetchingNextPage: boolean;
  };
}) {
  return q.hasNextPage ? (
    <button
      className="btn mt-4"
      disabled={q.isFetchingNextPage}
      onClick={() => q.fetchNextPage()}
    >
      {q.isFetchingNextPage ? "Loading…" : "Load more"}
    </button>
  ) : null;
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty" role="status">
      <Inbox size={23} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}
export const date = (str: string | null) =>
  str
    ? new Date(str).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "medium",
        timeZone: "UTC",
      }) + " UTC"
    : "—";
export const duration = (ms: number | null) =>
  ms === null
    ? "—"
    : ms.toLocaleString("en", { maximumFractionDigits: 1 }) + " ms";
export function Status({ value }: { value: string }) {
  return (
    <span className="status" data-status={value}>
      {value}
    </span>
  );
}
export function Id({ id }: { id: string }) {
  return (
    <span className="publicId">
      <code className="break-all">{id}</code>
      <CopyButton compact label="Copy ID" value={id} />
    </span>
  );
}
export function Ref({
  path,
  id,
  label,
}: {
  path: string;
  id: string;
  label?: string;
}) {
  const { base } = useWorkspace();
  return (
    <Link className="link" title={id} href={base + "/" + path + "/" + id}>
      {label ?? <code>{id.slice(0, 8)}…</code>}
    </Link>
  );
}
export function Grid({
  head,
  children,
}: {
  head: string[];
  children: ReactNode;
}) {
  return (
    <div
      className="tableWrap"
      tabIndex={0}
      role="region"
      aria-label={head[0] + " table"}
    >
      <table
        style={
          Object.fromEntries(
            head.map((label, i) => ["--col-" + (i + 1), JSON.stringify(label)]),
          ) as CSSProperties
        }
      >
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function HistoryLinks({
  filter,
  id,
}: {
  filter: "application_id" | "endpoint_id";
  id: string;
}) {
  const { base } = useWorkspace();
  return (
    <div className="flex gap-4">
      {["events", "deliveries"].map((k) => (
        <Link
          className="link capitalize"
          key={k}
          href={base + "/" + k + "?" + filter + "=" + id}
        >
          {k}
          <ArrowRight size={14} />
        </Link>
      ))}
    </div>
  );
}
export function Modal({
  title,
  children,
  close,
  locked = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  locked?: boolean;
}) {
  const previous = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !locked) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className="dialog consoleForm"
          aria-describedby={undefined}
          data-drawer={title === "Navigate" || undefined}
          onOpenAutoFocus={(event) => {
            if (document.activeElement instanceof HTMLElement)
              previous.current = document.activeElement;
            const field = (
              event.target as HTMLElement
            ).querySelector<HTMLElement>(
              "input:not(:disabled),textarea:not(:disabled),select:not(:disabled)",
            );
            if (field) {
              event.preventDefault();
              field.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            if (previous.current?.isConnected) {
              event.preventDefault();
              previous.current.focus({ preventScroll: true });
            }
          }}
        >
          <div className="flex items-center justify-between mb-4">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close
              disabled={locked}
              className="iconBtn"
              aria-label="Close"
            >
              <X size={18} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function field(data: FormData, key: string) {
  return String(data.get(key) ?? "").trim();
}
export function nameField(data: FormData) {
  const v = field(data, "name");
  if (!v) throw new Validation("Enter a name.");
  return v;
}
export class Validation extends Error {}
export type Outcome = {
  secret?: string;
  message?: string;
  href?: string;
  label?: string;
} | void;
type FormProps = {
  action: string;
  danger?: boolean;
  children: ReactNode;
  run: (data: FormData) => Promise<Outcome>;
  close: () => void;
  title?: string;
};
export function Task({
  action,
  danger,
  run,
  children,
  close,
  title,
}: FormProps) {
  const cache = useQueryClient();
  const description = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [result, setResult] = useState<Outcome>();
  function dismiss() {
    if (result) void cache.invalidateQueries();
    setResult(undefined);
    close();
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const data = new FormData(e.currentTarget);
    try {
      const outcome = await run(data);
      setResult(outcome ?? { message: action + " completed." });
    } catch (err) {
      setError(err);
      if (!(err instanceof Validation)) void cache.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }
  if (result)
    return (
      <Modal
        title={result.secret ? "Save your secret" : "Request complete"}
        close={dismiss}
      >
        {result.secret && (
          <>
            <p className="secretNotice mb-4">
              Visible only once. Copy this value into your secret manager now.
              You can’t retrieve it later.
            </p>
            <div className="secret">
              <code>{result.secret}</code>
              <CopyButton label="Copy secret" value={result.secret} />
            </div>
          </>
        )}
        <p role="status">{result.message}</p>
        <div className="flex flex-wrap gap-2 mt-5">
          <button className="btn" onClick={dismiss}>
            Done
          </button>
          {result.href && (
            <Link className="btn primary" href={result.href} onClick={dismiss}>
              {result.label}
              <ArrowRight size={15} />
            </Link>
          )}
        </div>
      </Modal>
    );
  return (
    <Modal title={title ?? action} close={dismiss} locked={busy}>
      <form
        onSubmit={submit}
        aria-busy={busy}
        aria-describedby={error ? description : undefined}
        className="grid gap-4"
      >
        {children}
        {!!error && (
          <div id={description}>
            {error instanceof Validation ? (
              <p role="alert" className="failure">
                {error.message}
              </p>
            ) : (
              <Failure error={error} />
            )}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={dismiss}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={"btn " + (danger ? "danger" : "primary")}
            disabled={busy}
          >
            {busy ? "Working…" : action}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Action(
  props: Omit<FormProps, "close"> & { primary?: boolean; trigger?: string },
) {
  const [open, set] = useState(false);
  return (
    <>
      <button
        className={"btn " + (props.primary ? "primary" : "")}
        onClick={() => set(true)}
      >
        {props.primary && <Plus size={15} />}
        {props.trigger ?? props.action}
      </button>
      {open && <Task {...props} close={() => set(false)} />}
    </>
  );
}
