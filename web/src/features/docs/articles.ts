export type Article = {
  slug: string;
  group: string;
  title: string;
  intro: string;
  sections: [string, string, string?][];
};
export const articles: Article[] = [
  {
    slug: "",
    group: "Get started",
    title: "Introduction",
    intro:
      "When a document is signed, another application may need to know. Sluice sends that update and keeps a record of each delivery.",
    sections: [
      [
        "How Sluice routes a webhook",
        "A webhook is an HTTP request that tells another application something happened. Publish document.completed from your server with a workspace key and HireStack’s application ID. Sluice sends a signed request to every enabled address in HireStack that subscribes to that event.",
      ],
      [
        "Follow three IDs",
        "The event is the update about the signed document. A delivery tracks one address that should receive it. An attempt records a single try. An owner can retry an eligible delivery under the same ID and see both results together.",
      ],
      [
        "Start with synthetic data",
        "You need a workspace, a server-side publisher key and a public HTTPS receiver. You can explore the dashboard and create applications before configuring an optional destination allowlist.",
      ],
    ],
  },
  {
    slug: "quickstart",
    group: "Get started",
    title: "Quickstart",
    intro:
      "Send a sample document update to an address you control, then see what the receiver returned.",
    sections: [
      [
        "1. Create a workspace",
        "Sign in to the dashboard. Create a workspace with a unique slug. As owner, open API keys, create a named key and store its one-time value in your server’s secret manager as SLUICE_API_KEY.",
      ],
      [
        "2. Add a recipient",
        "In Applications, create HireStack and copy its public UUID. From its detail page create an endpoint using a public HTTPS URL. The optional operator allowlist can restrict it by exact URL or hostname. Subscribe to document.completed. Leave the endpoint disabled until the receiver has its signing secret.",
      ],
      [
        "3. Test the receiver",
        "Configure the receiver to verify the raw request and return 2xx after durable acceptance. Enable the endpoint, select Send test and confirm. Open the returned event, then its delivery. A 2xx result confirms the receiver acknowledged this test.",
      ],
      [
        "4. Publish from your server",
        "Replace the sample UUID with your application ID. Use curl, Python with requests or server-side JavaScript with fetch. Keep the publisher key in the server environment. Run once, then look up the event in Events.",
        "publish",
      ],
    ],
  },
  {
    slug: "authentication",
    group: "Get started",
    title: "Authentication",
    intro: "Use separate credentials for people, publishers and receivers.",
    sections: [
      [
        "Dashboard sessions",
        "Sign in through Clerk. The dashboard obtains a current session bearer for each FastAPI request. GET /me resolves your public Sluice user. A missing email is allowed. Each protected operation checks membership again.",
      ],
      [
        "Selecting a workspace",
        "Workspace routes carry the UUID in the path. Other dashboard resources require X-Workspace-Id with the public workspace UUID. Choose it from GET /workspaces. A session cannot publish business events.",
      ],
      [
        "Machine access",
        "Send a publisher key as a bearer only to POST /events. Omit workspace headers and query parameters. The endpoint signing secret stays at the receiver and verifies incoming requests.",
      ],
    ],
  },
  {
    slug: "workspaces",
    group: "Configure",
    title: "Workspaces",
    intro:
      "A workspace groups the applications, keys and delivery history for one publisher.",
    sections: [
      [
        "Create a workspace",
        "POST /workspaces returns 201 with the creator as owner. Names allow 1–150 characters after trimming. Slugs allow up to 100 ASCII letters or digits separated by single hyphens. They are lowercased and unique. A duplicate returns 409.",
        '{"name":"SignFlow","slug":"signflow"}',
      ],
      [
        "Roles",
        "Both roles can inspect members, create applications, configure subscriptions and send tests. Members can register an endpoint and see its initial secret. Only owners manage publisher keys, change destination URLs, rotate secrets and replay deliveries.",
      ],
      [
        "Switch safely",
        "Use the workspace menu to change scope. Check the workspace name before a write. Use Workspace to compare your role and public UUID. A foreign or missing workspace returns 404.",
      ],
    ],
  },
  {
    slug: "keys",
    group: "Configure",
    title: "Publisher API keys",
    intro:
      "Issue a separate credential for each publishing service so you can revoke access independently.",
    sections: [
      [
        "Issue a credential",
        "An owner sends POST /workspaces/{id}/api-keys. Include a 1–150 character name. Optional expires_at must be a future timestamp with a UTC offset. The 201 response includes key exactly once.",
        '{"name":"Document service"}',
      ],
      [
        "Store the one-time value",
        "Save it directly to your backend secret manager. Never put the key in a URL, screenshot or browser storage. GET lists the key prefix and dates for creation, expiration, last use and revocation.",
      ],
      [
        "Replace a key",
        "Create a replacement, update the publisher, check that the new credential is used, then DELETE /workspaces/{id}/api-keys/{key_id}. A 204 confirms revocation. An expired or revoked credential cannot authorize new publications.",
      ],
    ],
  },
  {
    slug: "applications",
    group: "Configure",
    title: "Applications",
    intro:
      "If HireStack receives your updates, create an application for it. Send its application ID with each event so Sluice chooses HireStack’s addresses.",
    sections: [
      [
        "Register",
        "POST /applications with a name up to 150 characters. The optional external_id is your own identifier, up to 255 characters and unique in this workspace. Duplicate values return 409. Metadata must be an object.",
        '{"name":"HireStack","external_id":"cus_1001","metadata":{}}',
      ],
      [
        "Update or pause",
        "Send only changed fields to PATCH /applications/{id}. Set external_id to null to clear it. Setting is_active to false blocks publication and replay while preserving the history.",
        '{"is_active":false}',
      ],
      [
        "Inspect activity",
        "Open the application to copy its UUID, list its endpoints or filter Events and Deliveries. Application names can repeat. Verify the UUID before routing.",
      ],
    ],
  },
  {
    slug: "endpoints",
    group: "Configure",
    title: "Webhook endpoints",
    intro:
      "Each destination belongs to one application and has an independent signing secret.",
    sections: [
      [
        "Operator setup",
        "Endpoint issuance starts disabled until the API operator supplies a persistent private Fernet key through SLUICE_WEBHOOK_ENCRYPTION_KEY. With SLUICE_WEBHOOK_DESTINATIONS empty, any public HTTPS hostname is accepted; configured entries can restrict by exact URL or hostname. A hostname entry applies to every path and port on that exact host across all workspaces. Shared receivers such as webhook.site should receive synthetic data only. Restart the API after changes. Never place encryption material in the web environment.",
      ],
      [
        "Register a receiver",
        "Replace the example address with a public HTTPS URL. Sluice checks every DNS answer at registration and again before each send, and rejects private, reserved, loopback and link-local addresses. Embedded credentials and fragments are rejected. If configured, the operator allowlist can match an exact URL or hostname. POST /applications/{id}/endpoints returns the signing_secret once.",
        '{"url":"https://receiver.example/hook","subscriptions":["document.completed"],"is_enabled":false}',
      ],
      [
        "Enable and test",
        "Install the secret, then PATCH /endpoints/{id} with is_enabled true. POST /endpoints/{id}/test has no body. It targets just this enabled receiver with sluice.test and bypasses subscription matching. A 201 locates the accepted event.",
      ],
      [
        "Rotate safely",
        "Pause sending first. Changing the URL or issuing POST /endpoints/{id}/rotate-secret immediately replaces the secret and requires an owner. Install the new value before enabling again. Disabled endpoints still count toward capacity.",
      ],
    ],
  },
  {
    slug: "subscriptions",
    group: "Configure",
    title: "Event subscriptions",
    intro: "Use exact names to control which events reach a destination.",
    sections: [
      [
        "Match event names",
        "Names are case-sensitive and allow up to 255 characters. Use letters, digits, underscores and hyphens in dot-separated segments. There are no wildcards. Document.completed and document.completed are different.",
      ],
      [
        "Replace the list",
        "PATCH /endpoints/{id} replaces the entire supplied subscriptions array. Use up to 50 unique names. An empty array stops ordinary matches while allowing direct tests on enabled endpoints.",
        '{"subscriptions":["document.completed","document.voided"]}',
      ],
      [
        "Check routing",
        "Only enabled matches in the selected application receive the event. Zero matches still records an accepted publication. Changing subscriptions affects future matching.",
      ],
    ],
  },
  {
    slug: "publishing",
    group: "Integrate",
    title: "Publishing events",
    intro:
      "POST /events accepts an application ID, an exact type and a JSON data object.",
    sections: [
      [
        "Send once",
        "Replace the example application_id. Set SLUICE_API_KEY securely on your server. Optional metadata stays with the publisher. Do not send X-Workspace-Id, query parameters or Idempotency-Key. The API rejects them.",
        "publish",
      ],
      [
        "Read the result",
        "HTTP 201 with Location means the event and delivery obligations committed. Inspect delivery_count and look up the event ID in the dashboard. The request can wait while direct transmissions run. A receiver’s 503 is an attempt outcome.",
        '{"id":"301ba785-7134-48e3-a937-9b371bceaa21","application_id":"99147655-a4ef-4c1f-8c22-5c47ef9be789","type":"document.completed","status":"accepted","delivery_count":1,"created_at":"2026-12-19T10:05:01Z"}',
      ],
      [
        "If the request times out",
        "Check history before resubmitting. Each new publication is independent and may duplicate business effects. The service has no publisher idempotency yet.",
      ],
    ],
  },
  {
    slug: "receiving",
    group: "Integrate",
    title: "Receiving webhooks",
    intro:
      "Build an HTTPS POST handler that authenticates the raw request before applying business logic.",
    sections: [
      [
        "Envelope",
        "Content-Type is application/json. The body includes the public event ID, event type and data. Publisher metadata is excluded. The webhook-id header holds the logical delivery ID.",
        '{"id":"301ba785-7134-48e3-a937-9b371bceaa21","type":"document.completed","data":{"document_id":"doc_123"}}',
      ],
      [
        "Accept durably",
        "Limit request size, verify the signature and timestamp, then validate the payload. Atomically claim the delivery ID under a unique constraint with your business change or durable inbox insert. Return a 2xx after commit.",
      ],
      [
        "Handle duplicates",
        "A verified retry for an already committed ID may receive another 2xx. For an external effect such as sending mail, use downstream deduplication or a durable handoff. Keep claims through the entire replay window.",
      ],
    ],
  },
  {
    slug: "signatures",
    group: "Integrate",
    title: "Signature verification",
    intro:
      "Before acting on a webhook, verify that the expected sender signed the body you received.",
    sections: [
      [
        "Preserve the original bytes",
        "Require exactly one webhook-id, webhook-timestamp and webhook-signature. The signed input joins the ID, Unix timestamp and original bytes with periods. Reformatting the JSON changes the signature input.",
      ],
      [
        "Verify in Python",
        "Install standardwebhooks. Pass the raw body and the three original headers with lowercase names. This example uses an environment placeholder for the one-time endpoint secret. Reject verification errors before any business write.",
        "verify",
      ],
      [
        "Check freshness",
        "The reference receiver enforces a five-minute window. Synchronize clocks. Each replay signs fresh with the current key and timestamp. Deduplicate on webhook-id even after successful authentication.",
      ],
    ],
  },
  {
    slug: "history",
    group: "Operate",
    title: "Delivery history",
    intro: "Move from accepted event to logical delivery to ordered attempts.",
    sections: [
      [
        "Find an event",
        "Filter GET /events or GET /deliveries by application_id, endpoint_id, type, status, since (inclusive) and until (exclusive). Supply timestamps with offsets. Endpoint or status filters require a matching delivery. Lists are newest first.",
      ],
      [
        "Interpret status",
        "Delivered means a 2xx response. Failed indicates a recorded failure. Unknown means the remote effect is uncertain, including a timeout. Pending and delivering can remain incomplete after interruption. Open an attempt for its HTTP status, error classification and duration. Response bodies are withheld.",
      ],
      [
        "Read the overview",
        "GET /overview?days=7 accepts 1–90 UTC days including today. Totals include synthetic tests. Success rate divides current successful deliveries by all deliveries. Duration includes completed replay attempts. Charts include dates with deliveries. Replays can change past buckets.",
      ],
    ],
  },
  {
    slug: "replay",
    group: "Operate",
    title: "Manual replay",
    intro:
      "After a receiver recovers, an owner can try the same delivery again. The original attempt stays in history.",
    sections: [
      [
        "Reconcile first",
        "Ask the receiver to check its durable record by webhook-id. Confirm the application is active and the original destination remains enabled, approved and unchanged.",
      ],
      [
        "Request an attempt",
        "Confirm Replay delivery in the dashboard or POST /deliveries/{id}/replay. The optional body can explain the decision in 1–255 characters. Avoid sensitive data.",
        '{"reason":"Receiver restored"}',
      ],
      [
        "Inspect the result",
        "HTTP 200 returns id, status and attempt_number. The delivery ID and original body stay stable. Signing uses the current secret. A 409 can indicate a competing claim or ineligible delivery. Refresh before taking any further action.",
      ],
    ],
  },
  {
    slug: "errors",
    group: "Operate",
    title: "Errors and request IDs",
    intro:
      "Keep the returned X-Request-ID for support. Do not include credentials, signatures or private bodies.",
    sections: [
      [
        "400, 413 and 422",
        "Correct malformed input, reduce oversized requests or review the rejected destination, cursor and field formats. Application problems use application/problem+json with a code and request_id.",
      ],
      [
        "401, 403 and 404",
        "Check token type and session validity on 401. Ask an owner about 403. Check both workspace and resource UUIDs for 404. Inaccessible resources can look missing.",
      ],
      [
        "409, 429 and 5xx",
        "Resolve conflicts using fresh state. Back off on 429. For service errors, retain the request ID and reconcile writes before retrying. Automatic resubmission can duplicate work.",
      ],
    ],
  },
  {
    slug: "pagination",
    group: "Reference",
    title: "Pagination",
    intro: "Follow the cursor returned by the previous list response.",
    sections: [
      [
        "Read one page",
        "Use limit from 1 through 100. The default is 25. Each page contains items, has_more and next_cursor. Stop when the cursor is null.",
        '{"items":[],"has_more":false,"next_cursor":null}',
      ],
      [
        "Continue in scope",
        "URL-encode the unchanged next_cursor as cursor with the same caller, workspace, parent and filters. Attempts sort by increasing attempt number. A 422 after a cursor change means restart from page one. Concurrent writes may affect later pages.",
      ],
    ],
  },
  {
    slug: "reference",
    group: "Reference",
    title: "API reference",
    intro:
      "Browse methods, workspace requirements and success shapes generated from the local FastAPI schema.",
    sections: [
      [
        "Conventions",
        "Paths below use the default /v1 prefix. Substitute your configured version. Replace path placeholders with public UUIDs. Fields ending in ? can be omitted. PATCH accepts at least one change. All body examples use JSON.",
      ],
      [
        "Operations",
        "Expand an operation for parameters and fields. Session means a Clerk bearer. Publisher means a workspace key. Both probes are unversioned.",
        "reference",
      ],
    ],
  },
  {
    slug: "limitations",
    group: "Reference",
    title: "MVP limitations",
    intro:
      "The direct release records intent before outbound I/O and executes sends during the request.",
    sections: [
      [
        "Delivery boundaries",
        "An interrupted process can strand a committed delivery or processing attempt. No automatic retry scheduler or worker takes over. Ordering and exactly-once receiver effects are not guaranteed.",
      ],
      [
        "Deployment boundaries",
        "Public HTTPS destinations are accepted by default and checked against public DNS. An optional host allowlist applies across all workspaces. Keep demonstrations synthetic, configure outbound limits and receiver authentication before sending, and use the API base shown in the reference page for this environment.",
      ],
      [
        "Management boundaries",
        "Workspace creation and member inspection are available. Invitations, role editing, workspace deletion and billing have no direct MVP API.",
      ],
    ],
  },
  {
    slug: "troubleshooting",
    group: "Reference",
    title: "Troubleshooting",
    intro:
      "Start with the first record you can verify and follow its public ID.",
    sections: [
      [
        "No matching deliveries",
        "Check your publisher key’s workspace, the application UUID, endpoint enablement and exact subscription spelling. A synthetic test ignores subscriptions.",
      ],
      [
        "Destination rejected",
        "Check the operator allowlist, encryption setup and public DNS. A local listener is unavailable to the regular sender. Run the repository’s isolated receiver integration test for loopback verification.",
      ],
      [
        "Signature rejected",
        "Confirm the current secret for this URL, the original raw bytes, all three headers and the receiver clock. URL changes and rotation retire the old key immediately.",
      ],
      [
        "Outcome unknown",
        "Check receiver storage by delivery ID. If no safe conclusion is possible, escalate with the request ID before publishing or replaying. A missing HTTP status does not establish that nothing happened.",
      ],
    ],
  },
];
export function docUrl(slug: string) {
  return slug ? "/docs/" + slug : "/docs";
}

export function operationId(method:string, path:string){
 return (method+path).toLowerCase().replace(/[{}]/g,"").replaceAll("/","-");
}
