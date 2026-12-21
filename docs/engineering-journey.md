# My engineering journey with Sluice

I'm Pritish Reddy, a second-year B.Tech Computer Science student specializing in AI and Machine Learning. I built Sluice because I wanted to know what goes into the infrastructure that applications rely on. I could understand a typical API that creates and lists records. I wanted to follow a request that also had to reach another application, even when that application was having a bad day.

[Repository](../README.md) · [Engineering evidence](evidence.md) · [Architecture](architecture.md)

## Starting with a POST request

Imagine someone finishes signing an offer letter. The signing app needs to tell HireStack, which tracks the hiring process. A webhook is the HTTP request that carries that update. Sending one is the easy part. I wanted to understand what to save when the receiver rejects it, what to show the person debugging it, and when a second request might repeat an action the receiver already performed.

I chose direct delivery for the first version so I could trace the request from the API to the receiver without also having to debug a queue and a worker. The trade-off is that the publisher can wait while Sluice sends the requests. If the process exits after saving the work, it can leave deliveries unfinished.

I used three records to make that path easier to follow. The **event** is the signed offer. A **delivery** represents the obligation to notify one address. An **attempt** records one try. If I send to three addresses and try one again, the event still has three deliveries and the replay adds a fourth attempt.

## Giving the database clear boundaries

I used separate local PostgreSQL databases for development and tests. My everyday data can stay where it is while a disposable test database is upgraded or rolled back. Alembic records the migrations so I can reproduce the schema from an empty database. The first migration sets up users, workspaces and memberships. The second adds the tables that track publication and delivery.

For production, I used a migration login to make schema changes and a separate runtime login for the API. The API needs to read and write application rows. Giving it permission to alter or drop tables would make an application mistake more costly. I applied the migrations on Supabase, reached revision `0002` and verified the runtime role’s permissions. PostgreSQL TLS also required the client to trust the certificate and check the server name. [Database schema](database.md) · [Deployment and roles](deployment.md#database-and-schema)

## An image that built and a server that wouldn't start

Railway built the Docker image, but the application failed to start. The log said `Cannot load database CA certificates`. That was a configuration problem the image build could never detect. FastAPI needs to load its database trust settings when it starts.

I now think of build, startup and readiness as separate checks. The image build assembles the files. Startup loads the application and its settings. The liveness endpoint tells me the process can answer HTTP. Readiness goes one step further and asks whether PostgreSQL answers a query. Fixing the startup configuration and seeing Railway pass readiness told me much more than seeing the image build succeed.

I ran into another configuration boundary when Vercel tried to build the frontend without the production Clerk keys. The production app needs the right key pair, and FastAPI needs the issuer for that same Clerk instance. I verified Google and GitHub sign-in after configuring production. I also connected `sluice.site` through Vercel and Cloudflare. The initial SSL handshake problem made me look at domain verification, DNS changes and cached results separately. I tried both the apex and `www` addresses over mobile data as another check. [Deployment runbook](deployment.md) · [Authentication](authentication.md)

## Watching the request arrive

I used Webhook.site as a controlled receiver and sent a synthetic test from Sluice. Seeing the request body at the other end confirmed that the deployed backend could actually send it. I then published a `document.completed` event through the publisher API. To check whether subscriptions mattered, I sent `document.deleted` to the application whose endpoint only subscribed to `document.completed`. Sluice saved the second event and showed zero matches.

![Synthetic webhook request body with private fields masked](assets/engineering/webhook-received.png)

Then I made the receiver return **503**. I could see the failed attempt in Sluice. After I restored **200**, I replayed the delivery as an owner. Both attempts appeared under the same delivery, which made the distinction between the records much more concrete. A timeout needs more care because the receiver may have done the work without getting a response back to Sluice. [Attempt history and replay evidence](evidence.md#delivery-replay)

## Testing the boundaries

I verified a genuine signed request, then added one byte to its body and tried again. The modified request failed. HMAC uses a shared secret to calculate a signature over the body and delivery headers. The receiver has to keep the raw bytes for verification because even a harmless JSON formatting change can produce a different signature. [Signing guide](webhooks.md#verification-sequence)

I also created another workspace and used its publisher key to target the first workspace’s application. The API returned **404**. A valid key still has a limited scope. When I revoked a publisher key and used it again, I got **401**. These experiments helped me distinguish authentication, which tells me who is calling, from authorization, which determines what that caller can do. [Sanitized results](evidence.md#authorization-and-revocation)

## Where I want to take it

Direct delivery taught me where the failures can occur. My next step is to persist a record for a background worker in the same transaction as the event. A queue can then carry the work to a worker while the publisher gets its response sooner. That brings its own questions about duplicate work, retries and how to reconcile a worker crash.

I want to test those cases before making stronger promises about recovery. The current version gives me a record of each attempt and gives an owner a way to replay an eligible delivery. The larger recovery experiments and performance comparisons are planned for the worker phase. [Roadmap](roadmap.md) · [Benchmark protocol](benchmarks.md)
