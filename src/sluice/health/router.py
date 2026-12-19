from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from sluice.db.dependencies import get_database
from sluice.db.engine import Database

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: Literal["ok"]


class ReadyResponse(BaseModel):
    status: Literal["ready"]


class UnavailableProblem(BaseModel):
    type: Literal["about:blank"] = "about:blank"
    title: Literal["Service Unavailable"] = "Service Unavailable"
    status: Literal[503] = 503
    code: Literal["database_unavailable"] = "database_unavailable"


@router.get("/health", summary="Check process liveness")
async def health() -> HealthResponse:
    """Confirm the process can serve requests without checking external dependencies."""
    return HealthResponse(status="ok")


@router.get(
    "/ready",
    summary="Check PostgreSQL connectivity",
    response_model=ReadyResponse,
    responses={
        503: {
            "description": "Database unavailable or readiness deadline exceeded",
            "content": {
                "application/problem+json": {"schema": UnavailableProblem.model_json_schema()}
            },
        }
    },
)
async def ready(
    database: Annotated[Database, Depends(get_database)],
) -> ReadyResponse | JSONResponse:
    """Acquire a pooled connection and run SELECT 1 within one deadline."""
    if await database.is_ready():
        return ReadyResponse(status="ready")
    return JSONResponse(
        status_code=503,
        media_type="application/problem+json",
        content=UnavailableProblem().model_dump(),
    )
