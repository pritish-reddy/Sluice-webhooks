from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel

from sluice.core.errors import problem_responses
from sluice.identity.dependencies import CurrentUser

router = APIRouter(tags=["Identity"], responses=problem_responses(401, 503))


class Profile(BaseModel):
    id: UUID
    email: str | None
    full_name: str | None
    avatar_url: str | None


@router.get("/me")
async def me(user: CurrentUser) -> Profile:
    return Profile(
        id=user.public_id, email=user.email, full_name=user.full_name, avatar_url=user.avatar_url
    )
