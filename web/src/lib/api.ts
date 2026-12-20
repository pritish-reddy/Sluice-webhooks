export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

export type WorkspaceInput = { name: string; slug: string };
export type Workspace = WorkspaceInput & {
  id: string;
  role: "owner" | "member";
  created_at: string;
  updated_at: string;
};

type WorkspacePage = {
  items: Workspace[];
  has_more: boolean;
  next_cursor: string | null;
};

export class ApiError extends Error {
  readonly status: number;
  readonly requestId?: string;
  readonly invalidCursor: boolean;

  constructor(status: number, response?: Response, paginating = false) {
    super("Sluice request failed");
    this.status = status;
    this.invalidCursor = paginating && status === 422;
    const id = response?.headers.get("X-Request-ID");
    if (id && /^req_[a-f0-9]{32}$/.test(id)) this.requestId = id;
  }
}

export function dashboardApi(getToken: () => Promise<string | null>) {
  const url = new URL(process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000");
  if (url.protocol !== "https:" && url.origin !== "http://localhost:8000") {
    throw new Error("Invalid API origin");
  }
  const prefix = url.pathname.replace(/\/$/, "") || "/v1";
  if (!/^\/v[1-9][0-9]*$/.test(prefix) || url.search || url.hash || url.username || url.password) {
    throw new Error("Invalid API base URL");
  }
  const base = url.origin + prefix;

  async function request<T>(path: string, body?: WorkspaceInput, signal?: AbortSignal): Promise<T> {
    const token = await getToken();
    if (!token) throw new ApiError(401);
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: JSON.stringify(body),
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal,
    });
    if (!response.ok) throw new ApiError(response.status, response, path.includes("?cursor="));
    return response.json() as Promise<T>;
  }

  return {
    me: (signal?: AbortSignal) => request<Profile>("/me", undefined, signal),
    workspaces: (cursor?: string, signal?: AbortSignal) =>
      request<WorkspacePage>(
        "/workspaces" + (cursor ? "?" + new URLSearchParams({ cursor }) : ""),
        undefined,
        signal,
      ),
    create: ({ name, slug }: WorkspaceInput) =>
      request<Workspace>("/workspaces", { name, slug }),
  };
}
