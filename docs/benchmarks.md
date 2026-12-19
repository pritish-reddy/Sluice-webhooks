# Benchmark protocol

[Documentation](README.md) / **Performance** · No results recorded

The first comparison asks whether separating publication from delivery reduces the time a publisher waits while preserving the time users wait for a webhook. A fast acceptance response can hide a growing backlog.

## Workloads

Use synthetic data and owned receivers. These are proposed starting conditions. Scale down if resource limits require it and disclose the change.

| Run | Conditions | Question |
| --- | --- | --- |
| A · Control | 1 KiB body, one healthy endpoint, fixed 50 ms receiver delay | What does the baseline cost? |
| B · Fan-out | Same payload, three healthy endpoints | How does delivery volume affect latency? |
| C · Slow tenant | Two equally active workspaces, one receiver delayed by 2 s | Does a slow tenant degrade healthy traffic? |
| D · Recovery | Pause workers for 30 s, then resume | How long until the backlog drains? |

Run A–C against direct and worker versions. D applies to the worker version. Keep machine size, database settings, sender location and receiver behavior fixed. Warm up for 30 seconds, measure for three minutes and repeat three times per load level. Begin with a low offered rate and impose a strict request budget. Stop on sustained saturation, cost limits or unexpected outbound traffic.

## Measurements

| Metric | Definition |
| --- | --- |
| Publication latency | Client send to creation response, reported as p50, p95 and p99 |
| Delivery latency | Event acceptance to receiver acknowledgement, separately per tenant |
| Throughput | Accepted events per second and acknowledged deliveries per second, reported separately |
| Failures | Rejections, server errors, receiver errors and timeouts by category |
| Outstanding work | Pending count, age of oldest item and change over time |
| Resources | CPU, peak memory, database pool waits and connection utilization |

For 100 events with three matching endpoints each, expect 300 logical deliveries. If 20 each need one retry, expect 320 attempts. Reconcile the ledger before interpreting latency. Report unresolved work and timeouts beside success-only percentiles.

## Publishing results

Capture the commit SHA, runtime versions, instance size, replica count, connection limits, test command, offered load, duration, raw output location and observed costs. Report each run and the variation across runs. Identify environment changes. Never substitute target numbers for measurements.

[Release evidence](operations.md#release-evidence) · [Verification matrix](testing.md)
