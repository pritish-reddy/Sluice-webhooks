from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from sluice.identity.service import resolve_user
from sluice.identity.verifier import Identity
from tests.integration.portal import Portal, competing_inserts

pytestmark = pytest.mark.integration


async def test_first_and_repeat_without_profile_claims(portal: Portal) -> None:
    headers = portal.headers()
    first = await portal.client.get("/v1/me", headers=headers)
    assert first.status_code == 200
    profile = first.json()
    assert UUID(profile["id"])
    assert profile == {"id": profile["id"], "email": None, "full_name": None, "avatar_url": None}
    second = await portal.client.get("/v1/me", headers=headers)
    assert second.json() == profile
    assert await portal.count("users") == await portal.count("auth_identities") == 1
    async with portal.db.engine.connect() as conn:
        assert (
            await conn.execute(text("SELECT last_login_at FROM auth_identities"))
        ).scalar_one() is None


async def test_namespace_and_shared_contact_are_independent(portal: Portal) -> None:
    first = await portal.client.get("/v1/me", headers=portal.headers())
    async with portal.db.engine.begin() as conn:
        await conn.execute(text("UPDATE users SET email='shared@example.test'"))
    token = portal.signer.token(sub="user_two", email="shared@example.test")
    other = await portal.client.get("/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert other.json()["email"] is None
    async with portal.db.engine.begin() as conn:
        await conn.execute(text("UPDATE users SET email='shared@example.test'"))
    assert (await portal.client.get("/v1/me", headers=portal.headers("user_two"))).json()[
        "id"
    ] == other.json()["id"]
    issuer = "https://another.example"
    settings = portal.app.state.settings.model_copy(update={"clerk_issuer": issuer})
    portal.app.state.verifier = portal.signer.verifier(settings)
    token = portal.signer.token(iss=issuer)
    third = await portal.client.get("/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert len({p.json()["id"] for p in (first, other, third)}) == 3
    assert await portal.count("users") == await portal.count("auth_identities") == 3


async def test_concurrent_first_requests_p01(portal: Portal) -> None:
    headers = portal.headers()
    async with competing_inserts(portal.db, "auth_identities") as tasks:
        requests = [
            tasks.create_task(portal.client.get("/v1/me", headers=headers)) for _ in range(2)
        ]
    first, second = [task.result() for task in requests]
    assert first.status_code == second.status_code == 200
    assert UUID(first.json()["id"]) == UUID(second.json()["id"])
    assert await portal.count("users") == await portal.count("auth_identities") == 1


async def test_unrelated_failure_rolls_back_profile(portal: Portal) -> None:
    async with portal.db.engine.begin() as conn:
        await conn.execute(
            text(
                "ALTER TABLE auth_identities ADD CONSTRAINT reject_test CHECK (provider != 'blocked')"
            )
        )
    async with portal.db.sessions() as session:
        with pytest.raises(IntegrityError, match="reject_test"):
            await resolve_user(session, Identity("blocked", "user_test"))
        assert not session.in_transaction()
        assert await portal.count("users") == await portal.count("auth_identities") == 0
        assert (await resolve_user(session, Identity("allowed", "user_test"))).public_id
