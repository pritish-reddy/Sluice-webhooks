<p align="center">
  <img src="docs/assets/sluice-banner.png" width="100%" alt="Sluice. Signed webhooks. Every attempt in view.">
</p>

<p align="center">
  <a href="https://sluice.site">Live Website</a> ·
  <a href="https://sluice.site/docs">Documentation</a> ·
  <a href="#try-it-yourself">Quickstart</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/engineering-journey.md">Engineering Journey</a>
</p>

<p align="center">
  <a href="https://github.com/pritish-reddy/Sluice-webhooks/actions/workflows/verify.yml"><img src="https://github.com/pritish-reddy/Sluice-webhooks/actions/workflows/verify.yml/badge.svg?branch=main" alt="GitHub Actions verification status"></a>
  <a href="https://github.com/pritish-reddy/Sluice-webhooks/releases"><img src="https://img.shields.io/github/v/release/pritish-reddy/Sluice-webhooks?display_name=tag" alt="Latest GitHub release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/pritish-reddy/Sluice-webhooks?cacheSeconds=300" alt="MIT License"></a>
  <a href="docs/testing.md#production-cleanup"><img src="https://img.shields.io/badge/Backend%20tests%20(recorded)-235%20passed-4051b5" alt="235 backend tests passed in recorded verification"></a>
  <a href="docs/testing.md#production-cleanup"><img src="https://img.shields.io/badge/Coverage%20(recorded)-97.22%25%20to%2097.27%25-6c5ce7?logo=pytest&logoColor=white" alt="Recorded backend coverage: 97.22% to 97.27%"></a>
</p>

<p align="center">
  <a href="pyproject.toml"><img src="https://img.shields.io/badge/Python-3.15%2B-3776AB?logo=python&logoColor=white" alt="Python 3.15 or newer"></a>
  <a href="https://fastapi.tiangolo.com/"><img src="https://img.shields.io/badge/-FastAPI-009688?logo=fastapi&logoColor=white" alt="FastAPI"></a>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/-Next.js-000000?logo=next.js&logoColor=white" alt="Next.js"></a>
  <a href="https://www.postgresql.org/"><img src="https://img.shields.io/badge/-PostgreSQL-336791?logo=postgresql&logoColor=white" alt="PostgreSQL"></a>
  <a href="Dockerfile"><img src="https://img.shields.io/badge/-Docker-2496ED?logo=docker&logoColor=white" alt="Docker"></a>
</p>

<p align="center">
  <a href="https://hub.docker.com/r/pritishreddy/sluice-webhooks"><img src="https://img.shields.io/badge/Docker%20Hub-Sluice%20image-2496ED?logo=docker&logoColor=white" alt="Sluice Docker Hub image"></a>
  <a href="https://github.com/pritish-reddy/Sluice-webhooks/pkgs/container/sluice-webhooks"><img src="https://img.shields.io/badge/Container%20image-GHCR-2496ED?logo=docker&logoColor=white" alt="Sluice container image on GitHub Container Registry"></a>
</p>

<hr>

<h3 align="center">This is an MVP, not the final product. Bugs are expected, so please report any you find.</h3>

<hr>

<p align="center">
  <a href="mailto:support@sluice.site"><img src="https://img.shields.io/badge/Email-support%40sluice.site-5B4BDB?style=flat-square" alt="Email support@sluice.site"></a>
  <a href="https://github.com/pritish-reddy/Sluice-webhooks/issues/new?template=bug_report.yml"><img src="https://img.shields.io/badge/Report%20a%20bug-GitHub-181717?logo=github&logoColor=white&style=flat-square" alt="Report a bug on GitHub"></a>
</p>

<p align="center">
  Want to contribute? <a href="CONTRIBUTING.md">Read the contribution guide</a> ·
  <a href="docs/contributing.md#documentation-contributions">Suggest a documentation fix</a>
</p>

Sluice helps applications send updates to one another. When someone signs a document, a signing app can send an HTTP request to tell a hiring tool that the document is ready. That request is a **webhook**. Sluice sends it to the right address and saves a record of what happened.

![Sluice landing page with the product introduction and links to the dashboard and docs](docs/assets/screenshots/landing-page.webp)

## Demo

> **End-to-end webhook delivery in 35 seconds:** Creating a destination endpoint, firing a `payment.succeeded` event, and inspecting live HMAC-signed payloads and delivery logs in real time.

https://github.com/user-attachments/assets/bdc01810-0176-4bbd-b7f2-68c44e79368f

---

## About Me

I'm Pritish, a second-year B.Tech Computer Science student specializing in AI and ML.

I'm building Sluice to learn backend stuff beyond basic CRUD, like keeping each workspace's data separate and figuring out what happens when a webhook fails to deliver.

I started with direct delivery, so it was easier to follow an event and see each attempt. So far I've got hands-on practice with APIs, PostgreSQL, signed webhooks and deployment.

## A look inside Sluice

After signing in with Clerk, you can create a workspace, manage publisher keys, register applications and subscribe endpoints to event types. The Overview shows workspace activity, delivery outcomes and timing. Events and Deliveries let you open individual records and inspect what happened on each attempt.

![Sanitized dashboard showing event counts, delivery outcomes and a delivery trend chart](docs/assets/screenshots/dashboard.webp)

## How does it work?

Imagine my signing app needs to notify **HireStack** when an offer letter is signed.

1. **Create a workspace.** The workspace represents the company running the signing app. It keeps its keys, applications and delivery records together.
2. **Register HireStack as an application.** Each customer application has its own ID. The publisher uses that ID to choose which customer to notify.
3. **Add an endpoint.** This is the HTTPS address where HireStack receives updates. Subscribe it to `document.completed` so it receives that event type. An operator must approve the exact destination before sending.
4. **Publish an event.** Send the application ID, an event type and a JSON object with the business data. The dashboard’s publishing playground generates a request for your backend to run.

   ```json
   {
     "application_id": "99147655-a4ef-4c1f-8c22-5c47ef9be789",
     "type": "document.completed",
     "data": {"document_id": "offer-demo-42"}
   }
   ```

5. **Find the event.** Copy its ID from the response and open it in Events. An event can have zero deliveries if no enabled subscription matches.
6. **Inspect the delivery.** Follow the event to a destination, then open its attempts to see the HTTP status or error. The Overview trend chart summarizes results across deliveries.

<details>
<summary>See the setup screens and history views</summary>

**Applications** lists customers and their application IDs.

![Applications table with HireStack marked active](docs/assets/screenshots/applications.webp)

**Endpoints** lists the selected application’s addresses and subscriptions. The receiver address is masked.

![Enabled HireStack endpoint with one subscription and a redacted URL](docs/assets/screenshots/endpoints.webp)

**Publishing playground** builds a request you can run from your server. It leaves the publisher key in an environment variable.

![Publishing playground form and Python example with private values masked](docs/assets/screenshots/api-playground.webp)

**Events** lists past publications. The capture predates the responsive history update.

![Event history with event type, application, source and date](docs/assets/screenshots/events.webp)

**Delivery trends** shows the overview chart. Open an individual delivery to see the attempts beneath it.

![Overview chart breaking deliveries down by outcome](docs/assets/screenshots/delivery-history.webp)

</details>

## What if something goes wrong?

I configured Webhook.site to return **503**, like a temporarily unavailable customer server. Sluice recorded the failure. I restored the receiver to **200**, then used manual replay. The original failure and the successful attempt stayed together in history.

![Attempt timeline for one delivery showing HTTP 503 followed by HTTP 200](docs/assets/screenshots/delivery-replay.webp)

The signed offer is the **event**. Notifying HireStack’s address is one **delivery**. Each try is an **attempt**. Keeping all three records lets me see which addresses were selected and which attempts worked. Replay keeps the same delivery ID and adds a fresh signature. A timeout is different from a 503 because the receiver may have saved the request before the response was lost. Check its inbox before replaying. [Replay rules](docs/reliability.md#replay-rules)

## Did the webhook arrive?

I used Webhook.site to see a request from the deployed backend. This capture shows a synthetic `sluice.test` event. I also sent a `document.completed` event through the publisher API. The receiving app gets the event ID, event type and JSON data.

<img src="docs/assets/engineering/webhook-received.png" width="520" alt="Captured synthetic webhook JSON with the event identifier and data masked">

- `webhook-id` identifies the delivery. A receiver can store it and use it to recognize repeat sends.
- `webhook-timestamp` tells the receiver when this attempt was signed.
- `webhook-signature` lets the receiver check the timestamp, delivery ID and original request body using its own endpoint secret.

## How does the receiver check who sent it?

Sluice uses **HMAC**, which produces a short signature from the message and a secret shared with that endpoint. The receiver checks the signature against the exact bytes it received. My test accepted the original webhook and rejected it after I added one byte. This detects changes to a message. HTTPS protects the connection in transit. [Receiver verification guide](docs/webhooks.md#verification-sequence) · [Signing diagram](docs/assets/diagrams/hmac-signing.svg)

<img src="docs/assets/engineering/signature-verification.png" width="430" alt="Authentic webhook passed verification and the modified webhook was rejected">

## Other things I tested

<details>
<summary>Subscription filtering and workspace isolation</summary>

I published `document.deleted` to an application whose endpoint subscribed to `document.completed`. The event was saved and the console showed **No destinations matched**.

<img src="docs/assets/engineering/subscription-filtering.webp" width="660" alt="Document deleted event with no matching destinations">

I tried publishing to another workspace’s application using the wrong workspace key. The API returned **404**, the same status it uses for a missing application.

<img src="docs/assets/engineering/tenant-isolation.png" width="650" alt="Cross-workspace publication returned HTTP 404">

</details>

<details>
<summary>Key revocation, deployment health and automated checks</summary>

After revoking a publisher key, I tried it again and received **401**.

<img src="docs/assets/engineering/key-revocation.png" width="650" alt="Revoked publisher key returned HTTP 401">

Railway uses `/ready` to check whether FastAPI can query PostgreSQL. This capture shows a deployment that reached a healthy state.

<img src="docs/assets/engineering/deployment-health.png" width="600" alt="Railway shows deployment successful, one running replica and passing health">

The GitHub Actions workflow tests the backend against two PostgreSQL versions, runs the web browser checks and exercises the Docker image. Use the linked runs for results from a specific revision.

<img src="docs/assets/engineering/github-actions.png" width="250" alt="GitHub Actions screenshot showing four successful jobs">

[Evidence and capture notes](docs/evidence.md) · [Revision-specific results](docs/testing.md#production-cleanup)

</details>

## How I built it

The frontend is where people configure destinations and inspect results. FastAPI receives publisher events, checks workspace access, and saves the event and selected deliveries to PostgreSQL before sending anything. Clerk handles sign-in for the console. The receiving application verifies the signed HTTP request.

![System architecture showing Next.js, Clerk sessions, publishers, FastAPI, PostgreSQL and external receivers](docs/assets/diagrams/system-architecture.svg)

| Technology | What I used it for |
| --- | --- |
| FastAPI and Pydantic | Define request and response shapes and reject invalid publication input at the API. |
| SQLAlchemy, asyncpg and PostgreSQL | Store events and their destinations together and enforce relationships between tenant-owned records. |
| Alembic | Apply schema changes through explicit, reviewable migrations. |
| Clerk, Next.js, React and TypeScript | Sign in, manage a workspace and inspect history from a typed web client. |
| HTTPX and Standard Webhooks | Send bounded HTTPS requests and sign them using a format receivers can verify. |
| Docker and GitHub Actions | Package the API as a non-root image and test the code and image before release. |
| Vercel, Railway, Supabase and Cloudflare | Serve the web app, run the API, host PostgreSQL and resolve the public domain. |

<details>
<summary>Explore all nine architecture diagrams</summary>

| Diagram | What you’ll learn |
| --- | --- |
| [System architecture](docs/architecture.md#components) | Who calls FastAPI and where delivery state lives |
| [Database ERD](docs/database.md#relationships) | How the twelve tables connect |
| [Webhook lifecycle](docs/architecture.md#transaction-boundaries) | What commits before each HTTP request |
| [Authentication flow](docs/authentication.md#trust-and-rotation) | How Clerk sessions become local users |
| [Multi-tenancy](docs/security.md#human-and-machine-access) | How workspace checks reject foreign resources |
| [HMAC signing](docs/webhooks.md#verification-sequence) | What bytes the sender signs and the receiver verifies |
| [Failure and replay](docs/reliability.md#delivery-state) | How the 503 and 200 attempts belong to one delivery |
| [Deployment architecture](docs/deployment.md) | Which provider runs each part |
| [CI and release](docs/testing.md#continuous-integration) | Which checks run before a release decision |

</details>

## Try it yourself

**Explore online.** Visit [sluice.site](https://sluice.site) or read the [developer guides](https://sluice.site/docs).

**Pull the release image.** After the images are published and public, pull a pinned release or the latest stable image.

```bash
# Docker Hub
docker pull pritishreddy/sluice-webhooks:v0.1.0
docker pull pritishreddy/sluice-webhooks:latest

# GitHub Container Registry
docker pull ghcr.io/pritish-reddy/sluice-webhooks:v0.1.0
docker pull ghcr.io/pritish-reddy/sluice-webhooks:latest
```

**Run locally.** Use Linux or WSL with Git, Bash, OpenSSL, PostgreSQL tools, uv and Node.js. This project uses Python 3.15 and was verified on Node.js 26.15.1. Install the locked Python environment and start the two loopback databases.

```bash
uv sync --locked
bash scripts/postgres.sh dev start
bash scripts/postgres.sh test start
uv run --locked pytest -q
```

Follow the [setup guide](docs/contributing.md#local-postgresql) to confirm the development database, apply the forward migration to `0002` and configure [your Clerk development instance](docs/authentication.md#local-browser-smoke-test). Start the API with `uv run --locked uvicorn sluice.main:build_app --factory --host localhost --port 8000 --no-access-log`. In a second terminal run `cd web`, `npm ci` and `npm run dev`. Open [localhost:3000](http://localhost:3000).

Sign in, register HireStack and copy its application UUID. As the workspace owner, create a publisher key and save it when it is shown. Use a public HTTPS receiver you control or first try publishing with zero matching endpoints. In Bash, enter the local application ID and publisher key at the prompts. The key prompt hides input.

```bash
read -rp 'Local application UUID: ' SLUICE_APPLICATION_ID
read -rsp 'Publisher API key: ' SLUICE_API_KEY
printf '\n'
printf 'Authorization: Bearer %s\n' "$SLUICE_API_KEY" |
  curl --fail-with-body -sS http://localhost:8000/v1/events \
    -H @- -H 'Content-Type: application/json' \
    --data "{\"application_id\":\"$SLUICE_APPLICATION_ID\",\"type\":\"document.completed\",\"data\":{\"document_id\":\"offer-demo-42\"}}"
unset SLUICE_API_KEY
```

A **201** means Sluice saved the event. The response includes its ID and the number of matching destinations. Open Events to see the publication and its delivery results. [First webhook walkthrough](docs/workflow.md)

<details>
<summary>Preview the developer guides</summary>

![Searchable developer guides open to the introduction and webhook routing example](docs/assets/screenshots/api-documentation.webp)

</details>

<details>
<summary>See the mobile landing page</summary>

<img src="docs/assets/screenshots/mobile-view.webp" width="245" alt="Sluice landing page at phone width with sign-in and menu controls">

The public guides and console have responsive layouts. This capture shows the public landing page. [Frontend architecture and browser checks](docs/frontend.md#browser-review)

</details>

## Testing and verification

At cleanup revision `d49f5bd`, the verification ran the same **235 backend tests**, including 38 integration cases, against each disposable database. The suite checks behavior such as whether a failed insert rolls back an event, whether two workspaces stay separate, and whether replay keeps its delivery ID.

| PostgreSQL | Passed | Skipped | Coverage |
| --- | ---: | ---: | ---: |
| 17.12 | 235 | 0 | 97.22% |
| 18.7 | 235 | 0 | 97.27% |

The web build passed 13 tests and the console, public and marketing Chromium suites. The history controls were checked at eight widths. The Docker checks covered non-root execution, verified database TLS, migration reversal and reapplication, schema drift and shutdown. [Full verification record](docs/testing.md#production-cleanup) · [Four passing GitHub Actions jobs](https://github.com/pritish-reddy/Sluice-webhooks/actions/runs/50813701976)

## What I learned

Building Sluice taught me a lot more than just making API routes. I used FastAPI, Pydantic and Python's async features for the backend, with SQLAlchemy and PostgreSQL to store data. I learned how to keep each workspace's data separate, work with database migrations and transactions, and save delivery records before making network requests. I built the dashboard and public guides with TypeScript, React, Next.js and Clerk, and added automated and browser tests.

For webhooks, I learned how to match event subscriptions to endpoints, sign the exact request bytes with HMAC, and record errors and timeouts from the receiver. If a request times out, I may not know whether the receiver got it. Replaying it manually keeps the same delivery ID and adds a new attempt. I also used Docker and GitHub Actions, and put the project online at [sluice.site](https://sluice.site). I found out that passing a local build is only one part of getting a service to work. [Read my engineering journey](docs/engineering-journey.md)

## What I want to improve next

Right now, Sluice sends deliveries during the publishing request itself. This was simple to build, but it has problems. If a receiver is slow, the publisher has to wait, and if the process stops in the middle, some work can be left unfinished.

I want to learn system design and distributed systems by solving the same kind of problems that webhook platforms like Svix have to deal with. My first step is to add a transactional outbox, a message queue and workers, so that accepted deliveries can still be recovered if a process stops.

After that, I want to work on bounded retries, idempotency and handling deliveries where the outcome is unknown. As Sluice grows, I'd also like to try rate limiting, per-workspace quotas, load balancing and caching.

I don't want to add everything at once. I'll build and test these in stages, and take measurements to see where caching or extra infrastructure actually helps. [Roadmap](docs/roadmap.md) · [Benchmark plan](docs/benchmarks.md)

## Find what you need

| I want to… | Start here |
| --- | --- |
| Run Sluice locally | [Setup and contributor checks](docs/contributing.md) |
| Send my first webhook | [Customer walkthrough](docs/workflow.md) |
| Understand the system and database | [Architecture](docs/architecture.md) · [Schema](docs/database.md) |
| Learn about signing and workspace security | [Receiver guide](docs/webhooks.md) · [Security](docs/security.md) |
| Read about failures and recovery | [Reliability](docs/reliability.md) · [Engineering journey](docs/engineering-journey.md) |
| Understand how Sluice is deployed | [Deployment](docs/deployment.md) · [Operations](docs/operations.md) |
| Review the evidence | [Screenshots](docs/evidence.md) · [Automated verification](docs/testing.md) |

## Contributing and license

Start with the [contributor guide](CONTRIBUTING.md) and the [documentation index](docs/README.md). Sluice is available under the [MIT License](LICENSE). The bundled font has its own [license](web/src/app/fonts/OFL.txt).
