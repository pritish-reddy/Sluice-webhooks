from typing import cast
from uuid import UUID

from sqlalchemy import select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from sluice.core.errors import SluiceError
from sluice.db.transactions import transaction
from sluice.identity.models import User
from sluice.workspaces.authorization import require_membership
from sluice.workspaces.models import Workspace, WorkspaceMember
from sluice.workspaces.pagination import Pagination
from sluice.workspaces.schemas import MemberView, Page, Role, WorkspaceCreate, WorkspaceView


def _view(workspace: Workspace, role: str) -> WorkspaceView:
    return WorkspaceView(
        id=workspace.public_id,
        name=workspace.name,
        slug=workspace.slug,
        created_at=workspace.created_at,
        updated_at=workspace.updated_at,
        role=cast(Role, role),
    )


async def create_workspace(
    session: AsyncSession, user: User, body: WorkspaceCreate
) -> WorkspaceView:
    async with transaction(session):
        workspace = await session.scalar(
            insert(Workspace)
            .values(name=body.name, slug=body.slug)
            .on_conflict_do_nothing(constraint="uq_workspaces_slug")
            .returning(Workspace)
        )
        if workspace is None:
            raise SluiceError(
                status=409,
                code="slug_conflict",
                title="Conflict",
                detail="The workspace slug is unavailable.",
            )
        session.add(WorkspaceMember(workspace_id=workspace.id, user_id=user.id, role="owner"))
        return _view(workspace, "owner")


async def workspace_detail(session: AsyncSession, user: User, workspace_id: UUID) -> WorkspaceView:
    async with transaction(session):
        workspace, role = await require_membership(session, user, workspace_id)
        return _view(workspace, role)


async def list_workspaces(
    session: AsyncSession, user: User, page: Pagination
) -> Page[WorkspaceView]:
    scope = f"workspaces/{user.public_id}"
    query = (
        select(Workspace, WorkspaceMember.role)
        .join(WorkspaceMember)
        .where(WorkspaceMember.user_id == user.id)
        .order_by(Workspace.created_at.desc(), Workspace.public_id.desc())
        .limit(page.limit + 1)
    )
    if position := page.after(scope):
        query = query.where(tuple_(Workspace.created_at, Workspace.public_id) < position)
    async with transaction(session):
        rows = (await session.execute(query)).all()
        items = [_view(workspace, role) for workspace, role in rows[: page.limit]]
    more = len(rows) > page.limit
    cursor = page.encode(scope, items[-1].created_at, items[-1].id) if more else None
    return Page[WorkspaceView](items=items, has_more=more, next_cursor=cursor)


async def list_members(
    session: AsyncSession, user: User, workspace_id: UUID, page: Pagination
) -> Page[MemberView]:
    scope = f"members/{workspace_id}/{user.public_id}"
    async with transaction(session):
        workspace, _ = await require_membership(session, user, workspace_id)
        # Check the caller again in the data query, including after a concurrent revocation.
        caller = aliased(WorkspaceMember)
        query = (
            select(
                User.public_id,
                User.full_name,
                User.avatar_url,
                WorkspaceMember.role,
                WorkspaceMember.joined_at,
            )
            .join(WorkspaceMember, WorkspaceMember.user_id == User.id)
            .join(caller, caller.workspace_id == WorkspaceMember.workspace_id)
            .where(WorkspaceMember.workspace_id == workspace.id, caller.user_id == user.id)
            .order_by(WorkspaceMember.joined_at.desc(), User.public_id.desc())
            .limit(page.limit + 1)
        )
        if position := page.after(scope):
            query = query.where(tuple_(WorkspaceMember.joined_at, User.public_id) < position)
        rows = (await session.execute(query)).all()
        items = [
            MemberView(
                id=row.public_id,
                full_name=row.full_name,
                avatar_url=row.avatar_url,
                role=row.role,
                joined_at=row.joined_at,
            )
            for row in rows[: page.limit]
        ]
    more = len(rows) > page.limit
    cursor = page.encode(scope, items[-1].joined_at, items[-1].id) if more else None
    return Page[MemberView](items=items, has_more=more, next_cursor=cursor)
