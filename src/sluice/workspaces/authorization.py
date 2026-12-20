from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.core.errors import SluiceError
from sluice.identity.models import User
from sluice.workspaces.models import Workspace, WorkspaceMember
from sluice.workspaces.schemas import Role


async def require_membership(
    session: AsyncSession, user: User, workspace_id: UUID, *, required_role: Role | None = None
) -> tuple[Workspace, str]:
    """Resolve access inside the caller's transaction. Never fetch a foreign workspace."""
    result = await session.execute(
        select(Workspace, WorkspaceMember.role)
        .join(WorkspaceMember)
        .where(Workspace.public_id == workspace_id, WorkspaceMember.user_id == user.id)
    )
    row = result.one_or_none()
    if row is None:
        raise SluiceError(
            status=404,
            code="workspace_not_found",
            title="Not Found",
            detail="The workspace could not be found.",
        )
    workspace, role = row
    if required_role is not None and role != required_role:
        raise SluiceError(
            status=403,
            code="insufficient_role",
            title="Forbidden",
            detail="This action requires a different workspace role.",
        )
    return workspace, role
