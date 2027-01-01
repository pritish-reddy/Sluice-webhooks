import asyncio
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from standardwebhooks.webhooks import Webhook
from structlog.testing import capture_logs

from tests.integration.portal import Portal

pytestmark = pytest.mark.integration
URL = "http://127.0.0.1:19876/"
ROOT = "/v1"
EVENTS = ROOT + "/events"
APPS = ROOT + "/applications"
DEL = ROOT + "/deliveries"
type Headers = dict[str, str]


async def setup(p: Portal, name: str = "one") -> tuple[Headers, Headers, str]:
    h = p.headers("user_" + name)
    ws = await p.client.post("/v1/workspaces", headers=h, json={"name": name, "slug": name})
    wid = ws.json()["id"]
    h["X-Workspace-Id"] = wid
    path = f"/v1/workspaces/{wid}/api-keys"
    key = await p.client.post(path, headers=h, json={"name": "Publisher"})
    assert key.status_code == 201 and key.headers["cache-control"] == "no-store"
    machine = {"Authorization": "Bearer " + key.json()["key"]}
    app = await p.client.post(APPS, headers=h, json={"name": "App", "external_id": "shared"})
    assert app.status_code == 201
    return h, machine, app.json()["id"]


async def register(p: Portal, h: Headers, aid: str, index: int) -> dict[str, Any]:
    result = await p.client.post(
        f"{APPS}/{aid}/endpoints",
        headers=h,
        json={"url": URL + str(index), "subscriptions": ["doc.done"]},
    )
    assert result.status_code == 201
    data: dict[str, Any] = result.json()
    return data


def payload(aid: str) -> dict[str, Any]:
    return {
        "application_id": aid,
        "type": "doc.done",
        "data": {"doc": "É"},
        "metadata": {"private": True},
    }


async def test_keys_and_applications(portal: Portal) -> None:
    h, m, aid = await setup(portal)
    client = portal.client
    other, foreign, second = await setup(portal, "two")
    path = f"/v1/workspaces/{h['X-Workspace-Id']}/api-keys"
    with capture_logs() as logs:
        listed = await client.get(path, headers=h)
        assert m["Authorization"][7:] not in listed.text and "key_hash" not in listed.text
        key = listed.json()["items"][0]
        assert key["key_prefix"] == m["Authorization"][7:19]
        assert (await client.get(path, headers=m)).status_code == 401
        assert (await client.get(path, headers=other)).status_code == 404
        for bad in (h, {}, {"Authorization": "Bearer slk_invalid"}):
            assert (await client.post(EVENTS, headers=bad, json=payload(aid))).status_code == 401
        for header in ("X-Workspace-Id", "Idempotency-Key"):
            assert (
                await client.post(EVENTS, headers={**m, header: "ignored"}, json=payload(aid))
            ).status_code == 422
        assert (await client.post(EVENTS, headers=foreign, json=payload(aid))).status_code == 404
        assert (await client.get(APPS + "/" + second, headers=h)).status_code == 404
        assert (await client.get(APPS, headers=h)).json()["items"][0]["id"] == aid
        assert (
            await client.post(APPS, headers=h, json={"name": "Dup", "external_id": "shared"})
        ).status_code == 409
        empty = await client.post(EVENTS, headers=m, json=payload(aid))
        assert empty.status_code == 201 and empty.json()["delivery_count"] == 0
        assert (await client.get(empty.headers["location"], headers=other)).status_code == 404
        assert (
            await client.patch(APPS + "/" + aid, headers=h, json={"is_active": False})
        ).status_code == 200
        assert (await client.post(EVENTS, headers=m, json=payload(aid))).status_code == 409
        assert (await client.delete(path + "/" + key["id"], headers=h)).status_code == 204
        assert (await client.post(EVENTS, headers=m, json=payload(aid))).status_code == 401
        assert (
            await client.post(
                path, headers=h, json={"name": "Past", "expires_at": "2001-01-01T00:00:00Z"}
            )
        ).status_code == 422
        async with portal.db.engine.begin() as conn:
            await conn.execute(text("UPDATE api_keys SET expires_at=now()-interval '1 hour'"))
        assert (await client.post(EVENTS, headers=foreign, json=payload(second))).status_code == 401
    assert m["Authorization"][7:] not in str(logs)


class Stream(httpx.AsyncByteStream):
    def __init__(self, large: bool = False):
        self.large = large

    async def __aiter__(self) -> AsyncIterator[bytes]:
        yield b"x" * 9000 if self.large else b"private-response"
        if self.large:
            raise AssertionError("stream exceeded cap")


@pytest.mark.parametrize("portal", [1], indirect=True)
async def test_publication_and_replay(portal: Portal, monkeypatch: pytest.MonkeyPatch) -> None:
    h, m, aid = await setup(portal)
    other, _, _ = await setup(portal, "two")
    c = portal.client
    app2 = (await c.post(APPS, headers=h, json={"name": "Other"})).json()["id"]
    await register(portal, h, app2, 6)
    eps = [await register(portal, h, aid, i) for i in range(6)]
    for i, update in [(4, {"is_enabled": False}), (5, {"subscriptions": ["other"]})]:
        changed = await c.patch("/v1/endpoints/" + eps[i]["id"], headers=h, json=update)
        assert changed.status_code == 200 and "signing_secret" not in changed.text
    seen: list[httpx.Request] = []
    committed = []

    async def handle(self: object, request: httpx.Request) -> httpx.Response:
        seen.append(request)
        async with portal.db.engine.connect() as conn:
            committed.append(await conn.scalar(text("SELECT count(*) FROM deliveries")))
        if request.url.path == "/2":
            raise httpx.ReadTimeout("private-timeout")
        return httpx.Response(
            503 if request.url.path in ("/1", "/3") and len(seen) <= 4 else 204,
            stream=Stream(request.url.path == "/3"),
        )

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle)
    result = await asyncio.wait_for(c.post(EVENTS, headers=m, json=payload(aid)), 10)
    assert result.status_code == 201 and result.json()["delivery_count"] == 4
    assert committed == [4] * 4
    assert {r.url.path for r in seen} == {"/0", "/1", "/2", "/3"}
    for req in seen:
        assert "cookie" not in req.headers and "authorization" not in req.headers
        parsed = Webhook(eps[int(req.url.path[1:])]["signing_secret"]).verify(
            req.content, dict(req.headers)
        )
        assert parsed == {"id": result.json()["id"], "data": {"doc": "É"}, "type": "doc.done"}
    deliveries = (await c.get(result.headers["location"] + "/deliveries", headers=h)).json()[
        "items"
    ]
    assert sorted(d["status"] for d in deliveries) == ["delivered", "failed", "failed", "unknown"]
    assert (await c.get(DEL, headers=other)).json()["items"] == []
    for d in deliveries:
        path = DEL + "/" + d["id"]
        assert (await c.get(path + "/attempts", headers=other)).status_code == 404
        attempts = await c.get(path + "/attempts", headers=h)
        assert "private" not in attempts.text
        a = attempts.json()["items"][0]
        if d["status"] == "unknown":
            assert a["error_type"] == "timeout" and a["response_status_code"] is None
        if d["endpoint_id"] == eps[3]["id"]:
            assert a["error_type"] == "response_too_large"
    overview = (await c.get("/v1/overview", headers=h)).json()
    assert [
        overview[k]
        for k in (
            "total_events",
            "total_deliveries",
            "successful",
            "failed",
            "incomplete",
            "success_rate",
        )
    ] == [1, 4, 1, 2, 1, 0.25]
    assert (await c.get("/v1/overview", headers=other)).json()["total_events"] == 0
    first = (await c.get(DEL + "?limit=1&status=failed", headers=h)).json()
    cursor = first["next_cursor"]
    assert (await c.get(DEL, headers=h, params={"cursor": cursor})).status_code == 422
    last = (await c.get(DEL, headers=h, params={"cursor": cursor, "status": "failed"})).json()
    assert len(last["items"]) == 1 and not last["has_more"]
    failed = next(d for d in deliveries if d["endpoint_id"] == eps[1]["id"])
    path = DEL + "/" + failed["id"]
    assert (await c.post(path + "/replay", headers=other)).status_code == 404
    async with portal.db.engine.begin() as conn:
        await conn.execute(
            text("""INSERT INTO workspace_members (workspace_id,user_id)
        SELECT w.id,a.user_id FROM workspaces w CROSS JOIN auth_identities a WHERE w.slug='one' AND a.provider_user_id='user_two'""")
        )
    member = {**other, "X-Workspace-Id": h["X-Workspace-Id"]}
    assert (await c.post(path + "/replay", headers=member)).status_code == 403
    assert (
        await c.get(f"/v1/workspaces/{h['X-Workspace-Id']}/api-keys", headers=member)
    ).status_code == 403
    responses = await asyncio.gather(*(c.post(path + "/replay", headers=h) for _ in range(2)))
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert len(seen) == 5
    one, two = [req for req in seen if req.url.path == "/1"]
    assert one.content == two.content
    assert one.headers["webhook-id"] == two.headers["webhook-id"] == failed["id"]
    assert one.headers["webhook-signature"] != two.headers["webhook-signature"]
    history = (await c.get(path + "/attempts", headers=h)).json()["items"]
    first_page = (await c.get(path + "/attempts?limit=1", headers=h)).json()
    second_page = await c.get(
        path + "/attempts", headers=h, params={"cursor": first_page["next_cursor"]}
    )
    assert first_page["items"] + second_page.json()["items"] == history
    assert [(a["attempt_number"], a["response_status_code"]) for a in history] == [
        (1, 503),
        (2, 204),
    ]
    assert (await c.post(path + "/replay", headers=h)).status_code == 409


async def test_publication_rollback(portal: Portal, monkeypatch: pytest.MonkeyPatch) -> None:
    h, m, aid = await setup(portal)
    await register(portal, h, aid, 0)
    await register(portal, h, aid, 1)
    called = []

    async def unexpected(*args: Any) -> None:
        called.append(True)

    monkeypatch.setattr(portal.app.state.outbound, "send", unexpected)
    async with portal.db.engine.begin() as conn:
        await conn.execute(
            text("ALTER TABLE deliveries ADD CONSTRAINT reject_second CHECK (endpoint_id<>2)")
        )
    assert (await portal.client.post(EVENTS, headers=m, json=payload(aid))).status_code == 500
    async with portal.db.engine.connect() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM events")) == 0
        assert await conn.scalar(text("SELECT count(*) FROM deliveries")) == 0
    assert not called


@pytest.mark.parametrize("secret_state", ["missing", "corrupt"])
async def test_publication_without_usable_secret_is_not_sent(
    portal: Portal,
    monkeypatch: pytest.MonkeyPatch,
    secret_state: str,
) -> None:
    h, m, aid = await setup(portal)
    endpoint = await register(portal, h, aid, 0)
    called: list[bool] = []

    async def forbidden(*args: Any, **kwargs: Any) -> None:
        called.append(True)
        raise AssertionError("delivery must not send without a usable secret")

    monkeypatch.setattr(portal.app.state.outbound, "send", forbidden)
    async with portal.db.engine.begin() as conn:
        if secret_state == "missing":
            await conn.execute(
                text(
                    "DELETE FROM endpoint_secrets WHERE endpoint_id = "
                    "(SELECT id FROM endpoints WHERE public_id = :id)"
                ),
                {"id": endpoint["id"]},
            )
        else:
            await conn.execute(
                text(
                    "UPDATE endpoint_secrets SET encrypted_secret = :invalid WHERE endpoint_id = "
                    "(SELECT id FROM endpoints WHERE public_id = :id)"
                ),
                {"invalid": b"not-a-fernet-token", "id": endpoint["id"]},
            )

    result = await portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert result.status_code == 201
    async with portal.db.engine.connect() as conn:
        assert (await conn.execute(text("SELECT status, attempt_count FROM deliveries"))).one() == (
            "failed",
            0,
        )
        assert await conn.scalar(text("SELECT count(*) FROM delivery_attempts")) == 0
    assert not called


@pytest.mark.parametrize("failure_point", ["claim", "send"])
async def test_committed_publication_survives_dispatch_errors(
    portal: Portal,
    monkeypatch: pytest.MonkeyPatch,
    failure_point: str,
) -> None:
    from sluice.webhooks import delivery

    h, m, aid = await setup(portal)
    await register(portal, h, aid, 0)

    async def fail(*args: Any, **kwargs: Any) -> None:
        raise RuntimeError(failure_point)

    if failure_point == "claim":
        monkeypatch.setattr(delivery, "claim", fail)
    else:
        monkeypatch.setattr(portal.app.state.outbound, "send", fail)

    result = await portal.client.post(EVENTS, headers=m, json=payload(aid))
    assert result.status_code == 201
    async with portal.db.engine.connect() as conn:
        assert (await conn.execute(text("SELECT status, attempt_count FROM deliveries"))).one() == (
            ("pending", 0) if failure_point == "claim" else ("unknown", 1)
        )


async def test_bounds_and_destination_changes(
    portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(portal)
    c = portal.client
    assert (
        await c.post(EVENTS, headers=m, json={**payload(aid), "data": {"large": "x" * 66000}})
    ).status_code == 413
    assert (
        await c.post(EVENTS, headers=m, json={**payload(aid), "data": {"value": chr(0)}})
    ).status_code == 422
    assert (
        await c.post(
            f"{APPS}/{aid}/endpoints",
            headers=h,
            json={"url": URL + "unapproved", "subscriptions": []},
        )
    ).status_code == 422
    endpoints = [await register(portal, h, aid, i) for i in range(10)]
    assert (
        await c.post(
            f"{APPS}/{aid}/endpoints", headers=h, json={"url": URL + "10", "subscriptions": []}
        )
    ).status_code == 409
    active = peak = 0
    full = asyncio.Event()

    async def handle(self: object, request: httpx.Request) -> httpx.Response:
        nonlocal active, peak
        active += 1
        peak = max(active, peak)
        try:
            if active == 4:
                full.set()
            await asyncio.wait_for(full.wait(), 2)
            return httpx.Response(503, stream=Stream())
        finally:
            active -= 1

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle)
    event = await c.post(EVENTS, headers=m, json=payload(aid))
    assert event.json()["delivery_count"] == 10
    assert peak == 4 and active == 0
    eid = endpoints[0]["id"]
    listing = await c.get(EVENTS, headers=h, params={"endpoint_id": eid, "status": "failed"})
    assert listing.json()["items"][0]["id"] == event.json()["id"]
    ds = await c.get(DEL, headers=h, params={"endpoint_id": eid})
    did = ds.json()["items"][0]["id"]
    changed = await c.patch("/v1/endpoints/" + eid, headers=h, json={"url": URL + "10"})
    assert changed.json()["signing_secret"] != endpoints[0]["signing_secret"]
    assert (await c.post(f"{DEL}/{did}/replay", headers=h)).status_code == 409
    assert (await c.get(f"{DEL}/{did}", headers=h)).json()["attempt_count"] == 1
    assert portal.app.state.database.engine.pool.checkedout() == 0


async def test_endpoint_creation_rejects_nonpublic_destinations(
    portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers, _, aid = await setup(portal)
    out = portal.app.state.outbound
    monkeypatch.setattr(
        out, "settings", out.settings.model_copy(update={"webhook_destinations": ()})
    )

    for url in (
        "http://example.com/hook",
        "https://localhost/hook",
        "https://127.0.0.1/hook",
        "https://10.0.0.1/hook",
        "https://192.168.1.1/hook",
        "https://169.254.169.254/latest/meta-data",
        "https://receiver.local/hook",
    ):
        response = await portal.client.post(
            f"{APPS}/{aid}/endpoints",
            headers=headers,
            json={"url": url, "subscriptions": []},
        )
        assert response.status_code == 422
        assert response.json()["code"] == "destination_unavailable"

    endpoints = await portal.client.get(f"{APPS}/{aid}/endpoints", headers=headers)
    assert endpoints.json()["items"] == []


async def test_cancel_after_commit_and_isolation(
    portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(portal)
    ep = await register(portal, h, aid, 0)
    c = portal.client
    other, _, second = await setup(portal, "two")
    await register(portal, other, second, 1)
    started = asyncio.Event()

    async def stalled(*args: Any) -> None:
        started.set()
        await asyncio.Event().wait()

    monkeypatch.setattr(portal.app.state.outbound, "send", stalled)
    request = asyncio.create_task(c.post(EVENTS, headers=m, json=payload(aid)))
    try:
        await asyncio.wait_for(started.wait(), 5)
    finally:
        request.cancel()
        with pytest.raises(asyncio.CancelledError):
            await request
    d = (await c.get(DEL, headers=h)).json()["items"][0]
    assert d["status"] == "delivering" and d["attempt_count"] == 1
    assert (await c.post(f"{DEL}/{d['id']}/replay", headers=h)).status_code == 409
    assert (await c.get(f"/v1/endpoints/{ep['id']}", headers=other)).status_code == 404
    async with portal.db.engine.connect() as conn:
        with pytest.raises(IntegrityError) as exc:
            await conn.execute(
                text("UPDATE deliveries SET endpoint_id=(SELECT max(id) FROM endpoints)")
            )
        assert getattr(exc.value.orig, "sqlstate", None) == "23503"
        await conn.rollback()
        assert (
            await conn.scalar(
                text(
                    "SELECT count(*) FROM delivery_attempts WHERE status='processing' AND finished_at IS NULL"
                )
            )
            == 1
        )
    detail = (await c.get(f"{EVENTS}/{d['event_id']}", headers=h)).json()
    assert detail["metadata"] == {"private": True} and detail["data"] == payload(aid)["data"]
    assert portal.app.state.database.engine.pool.checkedout() == 0


async def test_disabled_destination_and_filtered_pages(
    portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    h, m, aid = await setup(portal)
    ep = await register(portal, h, aid, 0)
    path = "/v1/endpoints/" + ep["id"]
    c = portal.client

    async def reject(self: object, req: httpx.Request) -> httpx.Response:
        return httpx.Response(400, stream=Stream())

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", reject)
    await c.post(EVENTS, headers=m, json=payload(aid))
    params = {
        "application_id": aid,
        "type": "doc.done",
        "since": "2000-01-01T00:00:00Z",
        "until": "2099-01-01T00:00:00Z",
    }
    assert len((await c.get(EVENTS, headers=h, params=params)).json()["items"]) == 1
    d = (await c.get(DEL, headers=h, params=params)).json()["items"][0]
    await c.patch(path, headers=h, json={"is_enabled": False})
    assert (await c.post(path + "/test", headers=h)).status_code == 409
    assert (await c.post(f"{DEL}/{d['id']}/replay", headers=h)).status_code == 409
    assert (
        await c.patch(path, headers=h, json={"subscriptions": ["dup", "dup"]})
    ).status_code == 422
    assert (await c.patch(path, headers=h, json={"is_enabled": None})).status_code == 422
    assert (
        await c.get(DEL, headers=h, params={**params, "until": params["since"]})
    ).status_code == 422


async def test_shared_send_limit_precedes_acceptance(
    portal: Portal, monkeypatch: pytest.MonkeyPatch
) -> None:
    from sluice.webhooks import transport

    headers, machine, aid = await setup(portal)
    endpoint = await register(portal, headers, aid, 0)
    client = portal.client
    out = portal.app.state.outbound
    monkeypatch.setattr(
        out, "settings", out.settings.model_copy(update={"webhook_requests_per_minute": 1})
    )
    now = 100.0
    monkeypatch.setattr(transport, "monotonic", lambda: now)
    body = {**payload(aid), "type": "unmatched"}
    assert (await client.post(EVENTS, json=body)).status_code == 401
    assert (await client.post(EVENTS, headers=machine, json=body)).status_code == 201
    now += 12
    for path, auth in [(EVENTS, machine), (f"/v1/endpoints/{endpoint['id']}/test", headers)]:
        response = await client.post(path, headers=auth, json=body)
        assert response.status_code == 429
        assert response.headers["retry-after"] == "48"
        assert response.json()["request_id"] == response.headers["x-request-id"]
    assert len((await client.get(EVENTS, headers=headers)).json()["items"]) == 1
    now += 48
    assert (await client.post(EVENTS, headers=machine, json=body)).status_code == 201
