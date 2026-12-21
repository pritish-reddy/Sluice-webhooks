export type Page<T> = {
  items: T[];
  has_more: boolean;
  next_cursor: string | null;
};
export type Role = "owner" | "member";
export type Member = {
  id: string;
  role: Role;
  full_name: string | null;
  avatar_url: string | null;
  joined_at: string;
};
type Resource = { id: string; created_at: string };
export type KeyInfo = Resource & {
  name: string;
  key_prefix: string;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
};
export type AppInput = {
  name: string;
  external_id: string | null;
  metadata: Record<string, unknown>;
};
export type Application = Resource &
  AppInput & { updated_at: string; is_active: boolean };
export type EndpointInput = {
  url: string;
  description: string | null;
  subscriptions: string[];
  is_enabled: boolean;
};
export type Endpoint = Resource &
  EndpointInput & { application_id: string; updated_at: string };
export type EventSummary = Resource & {
  application_id: string;
  type: string;
  synthetic: boolean;
};
export type EventDetail = EventSummary & {
  data: Record<string, unknown>;
  metadata: Record<string, unknown>;
};
export type Accepted = Omit<EventSummary, "synthetic"> & {
  status: "accepted";
  delivery_count: number;
};
export const states = [
  "delivered",
  "failed",
  "unknown",
  "delivering",
  "pending",
] as const;
export type State = (typeof states)[number];
export type Delivery = Resource & {
  application_id: string;
  event_id: string;
  endpoint_id: string;
  type: string;
  status: State;
  attempt_count: number;
  last_attempt_at: string | null;
  delivered_at: string | null;
  updated_at: string;
};
export type Attempt = {
  id: string;
  status: "processing" | "delivered" | "failed" | "unknown";
  attempt_number: number;
  started_at: string;
  finished_at: string | null;
  signed_at: string | null;
  duration_ms: number | null;
  response_status_code: number | null;
  error_type: string | null;
  reason: string | null;
};
export type Filters = Partial<
  Record<"application_id" | "endpoint_id" | "type" | "since" | "until", string>
> & { status?: State };
export type Overview = {
  since: string;
  total_events: number;
  total_deliveries: number;
  successful: number;
  failed: number;
  incomplete: number;
  success_rate: number | null;
  average_duration_ms: number | null;
  max_duration_ms: number | null;
  recent_events: EventSummary[];
  recent_failures: Delivery[];
  series: {
    date: string;
    deliveries: number;
    successful: number;
    failed: number;
  }[];
};
export function keyState(key: KeyInfo, now = Date.now()) {
  return key.revoked_at
    ? "revoked"
    : key.expires_at && Date.parse(key.expires_at) <= now
      ? "expired"
      : "active";
}
export function canReplay(role: Role, status: State) {
  return role === "owner" && (status === "failed" || status === "unknown");
}
export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const eventType = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
export function readSubscriptions(input: string) {
  const names = input.trim() ? input.split(/[,\n]/).map((x) => x.trim()) : [];
  if (
    names.length > 50 ||
    new Set(names).size !== names.length ||
    names.some((x) => !eventType.test(x) || x.length > 255)
  )
    throw new Error(
      "Use up to 50 distinct event names, separated by commas or new lines. Each segment accepts letters, digits, _ and -.",
    );
  return names;
}
export function jsonObject(text: string): Record<string, unknown> {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Enter valid JSON.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Use a JSON object with named fields.");
  return value;
}
export function validSlug(s: string) {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/i.test(s.trim()) && s.trim().length <= 100;
}
