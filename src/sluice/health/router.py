from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: Literal["ok"]


@router.get("/health", summary="Check process liveness")
async def health() -> HealthResponse:
    """Confirm the process can serve requests without checking external dependencies."""
    return HealthResponse(status="ok")
