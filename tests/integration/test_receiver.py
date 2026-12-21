import asyncio
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Thread
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text
from standardwebhooks.webhooks import Webhook

from sluice.webhooks.receiver import Receiver
from sluice.webhooks.transport import Outbound
from tests.integration.portal import Portal
from tests.integration.test_direct import APPS, setup

pytestmark = pytest.mark.integration


async def test_real_receiver(portal: Portal, tmp_path: Path) -> None:
    h, _, aid = await setup(portal)
    inbox = tmp_path / "inbox.db"
    # Reserve an ephemeral loopback port before registration. No request until rotation.
    with Receiver(0, inbox, b"x" * 32) as server:
        url = f"http://127.0.0.1:{server.server_port}/inbox"
        cfg = portal.app.state.settings.model_copy(update={"webhook_destinations": (url,)})
        portal.app.state.outbound = Outbound(cfg)
        client = portal.client
        ep = (
            await client.post(
                f"{APPS}/{aid}/endpoints", headers=h, json={"url": url, "subscriptions": []}
            )
        ).json()
        path = "/v1/endpoints/" + ep["id"]
        first = ep["signing_secret"]
        assert first not in (await client.get(path, headers=h)).text
        assert first not in (await client.get(f"{APPS}/{aid}/endpoints", headers=h)).text
        key = (await client.post(path + "/rotate-secret", headers=h)).json()["signing_secret"]
        assert key != first
        async with portal.db.engine.connect() as conn:
            rows = (
                await conn.execute(
                    text("SELECT encrypted_secret,revoked_at FROM endpoint_secrets ORDER BY id")
                )
            ).all()
            assert len(rows) == 2 and rows[0][1] and rows[1][1] is None
            assert all(key.encode() not in row[0] and first.encode() not in row[0] for row in rows)
        server.webhook = Webhook(key)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            event = await client.post(path + "/test", headers=h)
            assert event.status_code == 201
            ds = await client.get(event.headers["location"] + "/deliveries", headers=h)
            delivery = ds.json()["items"][0]
            assert delivery["status"] == "delivered"
            with closing(sqlite3.connect(inbox)) as db:
                did, body = db.execute("SELECT id,body FROM inbox").fetchone()
                assert did == delivery["id"]
                async with httpx.AsyncClient(trust_env=False) as sender:
                    for kind in ["duplicate", "body", "id", "stale", "old-key"]:
                        now = datetime.now(UTC) - timedelta(seconds=600 if kind == "stale" else 0)
                        sig = Webhook(first if kind == "old-key" else key).sign(did, now, body)
                        result = await sender.post(
                            url,
                            content=body + b" " if kind == "body" else body,
                            headers={
                                "webhook-id": str(uuid4()) if kind == "id" else did,
                                "webhook-signature": sig,
                                "webhook-timestamp": str(int(now.timestamp())),
                            },
                        )
                        assert result.status_code == (204 if kind == "duplicate" else 400)
                assert db.execute("SELECT count(*) FROM inbox").fetchone() == (1,)
        finally:
            await asyncio.to_thread(server.shutdown)
            thread.join()
