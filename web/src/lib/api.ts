import type {
  Page,
  Member,
  KeyInfo,
  Application,
  AppInput,
  Endpoint,
  EndpointInput,
  EventSummary,
  EventDetail,
  Delivery,
  Attempt,
  State,
  Overview,
  Accepted,
  Filters,
  Role,
} from "./resources";
export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
};
export type WorkspaceInput = { name: string; slug: string };
export type Workspace = WorkspaceInput & {
  id: string;
  role: Role;
  created_at: string;
  updated_at: string;
};

const problems: Record<string, string> = {
  slug_conflict: "This slug is taken. Choose another.",
  external_id_conflict: "This external ID already belongs to an application.",
  application_unavailable_or_full:
    "Check that the application is active and below its endpoint limit.",
  destination_unavailable:
    "Destination rejected. Check that the URL is public HTTPS, resolves only to public IP addresses, and matches any configured destination allowlist.",
  webhook_encryption_unavailable:
    "Delivery is disabled. Ask your operator to configure endpoint encryption and review the optional destination allowlist.",
  destination_ineligible:
    "The original destination is no longer eligible. Check its URL and enablement.",
  delivery_ineligible:
    "This delivery changed or another replay started. Refresh its attempts before deciding what to do.",
  application_disabled: "Enable the application first.",
  endpoint_disabled: "Enable this endpoint first.",
};
const messages: Record<number, string> = {
  401: "Your session was rejected. Sign out and sign in again.",
  403: "You don’t have permission. Check your role with the workspace owner.",
  404: "Resource unavailable in this workspace. Check the ID or switch workspace.",
  409: "The resource has changed or conflicts with an existing record. Refresh and check before retrying.",
  413: "The request is too large. Reduce the payload.",
  422: "Check the submitted fields and filters.",
  429: "Too many requests. Wait before trying again.",
  503: "The service is temporarily unavailable. Check the result before trying again.",
};
export class ApiError extends Error {
  readonly status: number;
  readonly requestId?: string;
  readonly invalidCursor: boolean;
  constructor(
    status: number,
    response?: Response,
    paginating = false,
    code = "",
  ) {
    super(
      paginating && status === 422
        ? "Cursor expired or invalid. Refresh to restart the list."
        : Object.hasOwn(problems, code)
          ? problems[code]
          : (messages[status] ??
            "Sluice request failed. Check the result before retrying."),
    );
    this.status = status;
    this.invalidCursor = paginating && status === 422;
    const id = response?.headers.get("X-Request-ID");
    if (id && /^req_[a-f0-9]{32}$/.test(id)) this.requestId = id;
  }
}
export function apiBase() {
  const url = new URL(
    process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000",
  );
  if (url.protocol !== "https:" && url.origin !== "http://localhost:8000")
    throw new Error("Invalid API origin");
  const prefix = url.pathname.replace(/\/$/, "") || "/v1";
  if (
    !/^\/v[1-9][0-9]*$/.test(prefix) ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error("Invalid API base URL");
  return url.origin + prefix;
}
type Options = {
  method?: "GET" | "POST" | "DELETE" | "PATCH";
  body?: object;
  signal?: AbortSignal;
  workspace?: string;
  params?: Record<string, string | undefined>;
};
function segment(id: string) {
  if (!/^[a-zA-Z0-9-]+$/.test(id)) throw new ApiError(404);
  return id;
}
export function dashboardApi(getToken: () => Promise<string | null>) {
  const base = apiBase();
  async function request<T>(
    path: string,
    { method = "GET", body, signal, workspace, params }: Options = {},
  ): Promise<T> {
    signal?.throwIfAborted();
    const token = await getToken();
    signal?.throwIfAborted();
    if (!token) throw new ApiError(401);
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params ?? {}))
      if (value) query.set(key, value);
    const response = await fetch(
      base + path + (query.size ? "?" + query : ""),
      {
        method,
        headers: {
          Authorization: "Bearer " + token,
          ...(workspace ? { "X-Workspace-Id": workspace } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: JSON.stringify(body),
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal,
      },
    );
    if (!response.ok) {
      const problem = await response.json().catch(() => null);
      throw new ApiError(
        response.status,
        response,
        query.has("cursor"),
        typeof problem?.code === "string" ? problem.code : "",
      );
    }
    return response.status === 204
      ? (undefined as T)
      : (response.json() as Promise<T>);
  }
  return {
    me: (signal?: AbortSignal) => request<Profile>("/me", { signal }),
    workspaces: (cursor?: string, signal?: AbortSignal) =>
      request<Page<Workspace>>("/workspaces", { params: { cursor }, signal }),
    create: ({ name, slug }: WorkspaceInput) =>
      request<Workspace>("/workspaces", {
        method: "POST",
        body: { name, slug },
      }),
    scope(workspace: string) {
      const root = "/workspaces/" + segment(workspace);
      const keys = root + "/api-keys";
      const app = (id: string) => "/applications/" + segment(id);
      const endpoint = (id: string) => "/endpoints/" + segment(id);
      const event = (id: string) => "/events/" + segment(id);
      const delivery = (id: string) => "/deliveries/" + segment(id);
      const read = <T>(
        path: string,
        signal?: AbortSignal,
        params?: Options["params"],
      ) => request<T>(path, { workspace, signal, params });
      const list = <T>(
        path: string,
        cursor?: string,
        signal?: AbortSignal,
        filters?: Filters,
      ) => read<Page<T>>(path, signal, { ...filters, cursor });
      const write = <T>(
        path: string,
        body?: object,
        method: "POST" | "PATCH" = "POST",
      ) => request<T>(path, { workspace, method, body });
      return {
        detail: (signal?: AbortSignal) => request<Workspace>(root, { signal }),
        members: (cursor?: string, signal?: AbortSignal) =>
          request<Page<Member>>(root + "/members", {
            params: { cursor },
            signal,
          }),
        keys: (cursor?: string, signal?: AbortSignal) =>
          request<Page<KeyInfo>>(keys, { params: { cursor }, signal }),
        issue: (name: string, expires_at?: string) =>
          request<KeyInfo & { key: string }>(keys, {
            method: "POST",
            body: { name, expires_at },
          }),
        revoke: (id: string) =>
          request<void>(keys + "/" + segment(id), { method: "DELETE" }),
        overview: (days: number, signal?: AbortSignal) =>
          read<Overview>("/overview", signal, { days: String(days) }),
        applications: (cursor?: string, signal?: AbortSignal) =>
          list<Application>("/applications", cursor, signal),
        application: (id: string, signal?: AbortSignal) =>
          read<Application>(app(id), signal),
        createApplication: (input: AppInput) =>
          write<Application>("/applications", input),
        editApplication: (
          id: string,
          input: Partial<AppInput & { is_active: boolean }>,
        ) => write<Application>(app(id), input, "PATCH"),
        endpoints: (id: string, cursor?: string, signal?: AbortSignal) =>
          list<Endpoint>(app(id) + "/endpoints", cursor, signal),
        endpoint: (id: string, signal?: AbortSignal) =>
          read<Endpoint>(endpoint(id), signal),
        createEndpoint: (id: string, input: EndpointInput) =>
          write<Endpoint & { signing_secret: string }>(
            app(id) + "/endpoints",
            input,
          ),
        editEndpoint: (id: string, input: Partial<EndpointInput>) =>
          write<Endpoint & { signing_secret?: string }>(
            endpoint(id),
            input,
            "PATCH",
          ),
        rotate: (id: string) =>
          write<{ signing_secret: string }>(endpoint(id) + "/rotate-secret"),
        test: (id: string) => write<Accepted>(endpoint(id) + "/test"),
        events: (filters: Filters, cursor?: string, signal?: AbortSignal) =>
          list<EventSummary>("/events", cursor, signal, filters),
        event: (id: string, signal?: AbortSignal) =>
          read<EventDetail>(event(id), signal),
        deliveries: (
          filters: Filters,
          cursor?: string,
          signal?: AbortSignal,
          eventId?: string,
        ) =>
          list<Delivery>(
            eventId ? event(eventId) + "/deliveries" : "/deliveries",
            cursor,
            signal,
            filters,
          ),
        delivery: (id: string, signal?: AbortSignal) =>
          read<Delivery>(delivery(id), signal),
        attempts: (id: string, cursor?: string, signal?: AbortSignal) =>
          list<Attempt>(delivery(id) + "/attempts", cursor, signal),
        replay: (id: string, reason?: string) =>
          write<{ id: string; status: State; attempt_number: number }>(
            delivery(id) + "/replay",
            reason ? { reason } : undefined,
          ),
      };
    },
  };
}
export type ScopedApi = ReturnType<ReturnType<typeof dashboardApi>["scope"]>;
