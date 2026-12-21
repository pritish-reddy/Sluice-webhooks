from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from sluice.core.config import Settings
from sluice.core.errors import problem_responses
from sluice.core.lifespan import get_settings
from sluice.core.requests import BoundedRoute
from sluice.identity.dependencies import CurrentUser, Session
from sluice.workspaces import service
from sluice.workspaces.pagination import Pagination
from sluice.workspaces.schemas import MemberView, Page, WorkspaceCreate, WorkspaceView

router = APIRouter(
    prefix="/workspaces",
    route_class=BoundedRoute,
    tags=["Workspaces"],
    responses=problem_responses(401, 422, 503),
)


def pagination(
    settings: Annotated[Settings, Depends(get_settings)],
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    cursor: Annotated[str | None, Query(min_length=1, max_length=256)] = None,
) -> Pagination:
    return Pagination(limit, cursor, settings.cursor_signing_key)


Paging = Annotated[Pagination, Depends(pagination)]


@router.post("", status_code=201, responses=problem_responses(409, 413))
async def create_workspace(
    body: WorkspaceCreate, user: CurrentUser, session: Session
) -> WorkspaceView:
    return await service.create_workspace(session, user, body)


@router.get("")
async def list_workspaces(user: CurrentUser, session: Session, page: Paging) -> Page[WorkspaceView]:
    return await service.list_workspaces(session, user, page)


@router.get("/{id}", responses=problem_responses(404))
async def workspace_detail(id: UUID, user: CurrentUser, session: Session) -> WorkspaceView:
    return await service.workspace_detail(session, user, id)


@router.get("/{id}/members", responses=problem_responses(404))
async def list_members(
    id: UUID, user: CurrentUser, session: Session, page: Paging
) -> Page[MemberView]:
    return await service.list_members(session, user, id, page)
