from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from sluice.core.middleware import REQUEST_ID_HEADER
from sluice.db.dependencies import get_database
from sluice.db.engine import Database

_request_id_header = {REQUEST_ID_HEADER: {"schema": {"type": "string"}}}
router = APIRouter(tags=["Health"], responses={200: {"headers": _request_id_header}})


class HealthResponse(BaseModel):
    status: Literal["ok"]


class ReadyResponse(BaseModel):
    status: Literal["ready"]


class UnavailableProblem(BaseModel):
    request_id: str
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
            "headers": _request_id_header,
            "description": "Database unavailable or readiness deadline exceeded",
            "content": {
                "application/problem+json": {"schema": UnavailableProblem.model_json_schema()}
            },
        }
    },
)
async def ready(
    request: Request,
    database: Annotated[Database, Depends(get_database)],
) -> ReadyResponse | JSONResponse:
    """Acquire a pooled connection and run SELECT 1 within one deadline."""
    if await database.is_ready():
        return ReadyResponse(status="ready")
    return JSONResponse(
        status_code=503,
        media_type="application/problem+json",
        content=UnavailableProblem(request_id=request.state.request_id).model_dump(),
    )
