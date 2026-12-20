import asyncio
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select, text

from sluice.core.errors import SluiceError
from sluice.identity.models import User
from sluice.workspaces.authorization import require_membership
from tests.integration.portal import Portal, competing_inserts

pytestmark = pytest.mark.integration
ROOT = "/v1/workspaces"


async def create(portal: Portal, headers: dict[str, str], slug: str) -> dict[str, Any]:
    result = await portal.client.post(
        ROOT, headers=headers, json={"name": " SignFlow ", "slug": slug}
    )
    assert result.status_code == 201
    workspace: dict[str, Any] = result.json()
    assert UUID(workspace["id"])
    assert workspace["role"] == "owner"
    assert set(workspace) == {"id", "name", "slug", "role", "created_at", "updated_at"}
    return workspace


async def test_owner_and_duplicate(portal: Portal) -> None:
    headers = portal.headers()
    workspace = await create(portal, headers, " Sign-FLOW-2 ")
    assert workspace["slug"] == "sign-flow-2" and workspace["name"] == "SignFlow"
    path = f"{ROOT}/{workspace['id']}"
    assert (await portal.client.get(path, headers=headers)).json() == workspace
    owner = (await portal.client.get("/v1/me", headers=headers)).json()
    members = (await portal.client.get(path + "/members", headers=headers)).json()
    (member,) = members["items"]
    assert set(member) == {"id", "full_name", "avatar_url", "role", "joined_at"}
    assert member["id"] == owner["id"] and member["role"] == "owner"
    duplicate = await portal.client.post(
        ROOT, headers=portal.headers("user_two"), json={"name": "Other", "slug": "sign-flow-2"}
    )
    assert duplicate.status_code == 409 and duplicate.json()["code"] == "slug_conflict"
    assert workspace["id"] not in duplicate.text and "uq_workspaces" not in duplicate.text
    assert await portal.count("workspaces") == await portal.count("workspace_members") == 1


async def test_concurrent_duplicate_slug(portal: Portal) -> None:
    headers = [portal.headers(), portal.headers("user_two")]
    async with competing_inserts(portal.db, "workspaces") as tasks:
        requests = [
            tasks.create_task(
                portal.client.post(ROOT, headers=h, json={"name": "Race", "slug": "race"})
            )
            for h in headers
        ]
    assert sorted(task.result().status_code for task in requests) == [201, 409]
    for h, task in zip(headers, requests, strict=True):
        items = (await portal.client.get(ROOT, headers=h)).json()["items"]
        assert items == ([task.result().json()] if task.result().status_code == 201 else [])
    assert await portal.count("workspaces") == await portal.count("workspace_members") == 1


async def test_owner_failure_rollback_and_recovery(portal: Portal) -> None:
    headers = portal.headers()
    async with portal.db.engine.begin() as conn:
        await conn.execute(
            text("ALTER TABLE workspace_members ADD CONSTRAINT reject_test CHECK (role != 'owner')")
        )
    result = await portal.client.post(ROOT, headers=headers, json={"name": "Fail", "slug": "fail"})
    assert result.status_code == 500 and result.json()["code"] == "internal_error"
    assert "reject_test" not in result.text
    assert await portal.count("workspaces") == await portal.count("workspace_members") == 0
    assert await portal.count("users") == 1
    async with portal.db.engine.begin() as conn:
        await conn.execute(text("ALTER TABLE workspace_members DROP CONSTRAINT reject_test"))
    await create(portal, headers, "fail")


async def test_validation(portal: Portal) -> None:
    headers = portal.headers()
    invalid: list[dict[str, object]] = [
        {"slug": slug}
        for slug in ("", "-slug", "slug-", "a--b", "a b", "foo_bar", "\N{KELVIN SIGN}", "a" * 101)
    ]
    invalid.extend(
        [
            {"name": " "},
            {"name": "x\x00"},
            {"name": "a" * 151},
            {"owner_id": 1},
            {"members": []},
            {"role": "owner"},
            {"unknown": True},
        ]
    )
    for fields in invalid:
        result = await portal.client.post(
            ROOT, headers=headers, json={"name": "Test", "slug": "test", **fields}
        )
        assert result.status_code == 422
    assert await portal.count("workspaces") == 0
    for params in ("limit=0", "limit=101", "cursor=", "cursor=not-valid", "cursor=" + "a" * 257):
        assert (await portal.client.get(f"{ROOT}?{params}", headers=headers)).status_code == 422
    assert (await portal.client.get(ROOT + "/1", headers=headers)).status_code == 422


@pytest.mark.parametrize("portal", [1, 3], indirect=True)
async def test_tenant_isolation_and_connection_reuse(portal: Portal) -> None:
    a, b = portal.headers(), portal.headers("user_two")
    first, second = await create(portal, a, "alpha"), await create(portal, b, "beta")

    async def check(headers: dict[str, str], own: dict[str, Any], foreign: dict[str, Any]) -> None:
        spoofed = {**headers, "X-Workspace-Id": foreign["id"], "X-User-Id": "user_two"}
        result = await portal.client.get(ROOT + "?limit=1", headers=spoofed)
        assert result.json() == {"items": [own], "has_more": False, "next_cursor": None}
        assert (await portal.client.get(ROOT + "/" + own["id"], headers=spoofed)).json() == own
        for suffix in ("", "/members"):
            for public_id in (foreign["id"], str(uuid4())):
                denied = await portal.client.get(f"{ROOT}/{public_id}{suffix}", headers=headers)
                assert denied.status_code == 404 and denied.json()["code"] == "workspace_not_found"
                assert foreign["slug"] not in denied.text

    for _ in range(2):
        await check(a, first, second)
        await check(b, second, first)
    async with asyncio.timeout(10):
        await asyncio.gather(check(a, first, second), check(b, second, first))
    assert portal.app.state.database.engine.pool.checkedout() == 0


async def test_roles_and_revocation(portal: Portal) -> None:
    a, b = portal.headers(), portal.headers("user_two")
    first, second = await create(portal, a, "alpha"), await create(portal, b, "beta")
    user_id = (await portal.client.get("/v1/me", headers=b)).json()["id"]
    async with portal.db.engine.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO workspace_members (workspace_id,user_id)
            SELECT w.id,u.id FROM workspaces w CROSS JOIN users u WHERE w.slug='alpha' AND u.public_id=:id
        """),
            {"id": UUID(user_id)},
        )
    path = ROOT + "/" + first["id"]
    assert (await portal.client.get(path, headers=b)).json()["role"] == "member"
    listed = (await portal.client.get(ROOT, headers=b)).json()["items"]
    assert {w["slug"]: w["role"] for w in listed} == {"alpha": "member", "beta": "owner"}
    members = (await portal.client.get(path + "/members", headers=b)).json()["items"]
    assert {item["role"] for item in members} == {"owner", "member"}
    assert len(members) == 2 and any(m["id"] == user_id for m in members)
    cursor = (await portal.client.get(path + "/members?limit=1", headers=b)).json()["next_cursor"]
    async with portal.db.sessions.begin() as session:
        user = (await session.scalars(select(User).where(User.public_id == UUID(user_id)))).one()
        with pytest.raises(SluiceError) as exc:
            await require_membership(session, user, UUID(first["id"]), required_role="owner")
        assert exc.value.status == 403
        await require_membership(session, user, UUID(second["id"]), required_role="owner")
        await session.execute(
            text("DELETE FROM workspace_members WHERE role='member' AND user_id=:id"),
            {"id": user.id},
        )
    assert (
        await portal.client.get(path + "/members", headers=b, params={"cursor": cursor})
    ).status_code == 404
    assert (await portal.client.get(path, headers=b)).status_code == 404
    assert (await portal.client.get(ROOT, headers=b)).json()["items"] == [second]
    assert (await portal.client.get(path, headers=a)).status_code == 200


async def test_pagination_and_scope(portal: Portal) -> None:
    a, b = portal.headers(), portal.headers("user_two")
    ws = await create(portal, a, "first")
    other = await create(portal, a, "other")
    await create(portal, b, "foreign")
    # Deliberately tie timestamps and include a foreign row outside each page.
    async with portal.db.engine.begin() as conn:
        await conn.execute(
            text("""
            WITH extra AS (
                INSERT INTO workspaces (name,slug)
                SELECT 'Page', 'page-' || i FROM generate_series(1,25) i RETURNING id
            )
            INSERT INTO workspace_members (workspace_id,user_id,role)
            SELECT extra.id, a.user_id, 'owner' FROM extra CROSS JOIN auth_identities a WHERE a.provider_user_id='user_one'
        """)
        )
        await conn.execute(
            text("""
            WITH extra AS (INSERT INTO users (full_name) SELECT 'Member' FROM generate_series(1,26) RETURNING id)
            INSERT INTO workspace_members (workspace_id,user_id)
            SELECT w.id,extra.id FROM extra CROSS JOIN workspaces w WHERE w.slug='first'
        """)
        )
    member_path = ROOT + "/" + ws["id"] + "/members"
    for path in (ROOT, member_path):
        first = (await portal.client.get(path, headers=a)).json()
        assert first["has_more"] and len(first["items"]) == 25
        cursor = first["next_cursor"]
        last = (await portal.client.get(path, headers=a, params={"cursor": cursor})).json()
        assert not last["has_more"] and last["next_cursor"] is None
        assert len(last["items"]) == 2
        all_items = (await portal.client.get(path + "?limit=100", headers=a)).json()["items"]
        assert first["items"] + last["items"] == all_items
        assert len({item["id"] for item in all_items}) == 27
        timestamp = "created_at" if path == ROOT else "joined_at"
        assert all_items == sorted(all_items, key=lambda x: (x[timestamp], x["id"]), reverse=True)
        changed = ("a" if cursor[0] != "a" else "b") + cursor[1:]
        for target, who, value in (
            (path, a, changed),
            (ROOT, b, cursor),
            (member_path if path == ROOT else ROOT, a, cursor),
            (ROOT + "/" + other["id"] + "/members", a, cursor),
        ):
            response = await portal.client.get(target, headers=who, params={"cursor": value})
            assert response.status_code == 422 and response.json()["code"] == "invalid_cursor"
