# ADR 001 · Start with direct delivery

[Decisions](README.md) · Accepted in the direct backend

## Context

A team needs to publish an event, see its attempts and diagnose failure. Putting a network hop between the event writer and delivery executor immediately adds a second system that can fail. We also need a baseline for measuring the benefit of moving work off the request path.

## Decision

Keep one Python deployment and one database initially. Commit the event and selected deliveries, release the connection, then invoke the delivery executor with a bounded number of concurrent sends. Each attempt has its own short start and finish transactions.

| Alternative | Benefit | Cost |
| --- | --- | --- |
| In-process background task | Shorter response path | Process termination can strand work after the response |
| Queue from the first release | Independent execution capacity | Requires atomic handoff, duplicate handling and worker recovery immediately |
| Direct execution | Smallest observable path | Publisher latency includes receiver waits |

## Consequence and test

A crash after acceptance can leave a delivery pending indefinitely. Run the [slow receiver and interruption experiments](../benchmarks.md) under a fixed workload. The later outbox design must demonstrate recovery and lower publication latency while measuring delivery latency separately.
