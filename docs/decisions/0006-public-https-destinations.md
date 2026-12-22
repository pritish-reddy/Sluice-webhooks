# 006 · Allow public HTTPS destinations with DNS pinning

[Decision log](README.md) · Accepted for direct delivery

## Context

Requiring an operator to preconfigure every full receiver URL made ordinary webhook.site URLs with per-inbox paths fail endpoint registration. The service still needs to prevent destinations from reaching loopback, private, reserved, link-local or other internal addresses, including after DNS changes.

## Decision

An empty `SLUICE_WEBHOOK_DESTINATIONS` permits any HTTPS hostname that resolves only to public IP addresses. Operators can instead configure exact URLs or hostnames. A hostname entry matches only that hostname, across paths and ports; it does not match subdomains. The allowlist is shared across workspaces.

Registration and every send resolve the hostname again, reject the complete answer set if any IP is not public, and connect to a validated numeric address while keeping the original hostname for TLS. Production requires HTTPS, and redirects are not followed. The isolated test environment retains its exact loopback HTTP exception.

## Trade-off and verification

The empty default broadens outbound access to public HTTPS services, so receiver selection remains an application-level trust decision. A shared service such as webhook.site can receive payloads from any workspace that registers a path there; demonstrations must use synthetic data. Operators can restrict egress with hostname or exact-URL entries.

Destination tests cover public URLs, exact URL and hostname matching, lookalike and subdomain rejection, private and reserved literals, mixed public/private DNS answers, revalidation before send, and non-followed redirects. Revisit this decision if abuse, provider egress rules or deployment policy require a default host allowlist.
