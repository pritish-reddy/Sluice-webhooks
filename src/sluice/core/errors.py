from dataclasses import asdict, dataclass
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from sluice.core.middleware import get_request_id


@dataclass(frozen=True, slots=True)
class ProblemDetails:
    type: str
    title: str
    status: int
    detail: str
    code: str
    request_id: str | None = None
    instance: str | None = None

    def as_dict(self) -> dict[str, Any]:
        data = asdict(self)
        if data["request_id"] is None:
            data.pop("request_id")
        if data["instance"] is None:
            data.pop("instance")
        return data


class SluiceError(Exception):
    """Small foundation for application-specific HTTP errors."""

    def __init__(
        self,
        *,
        status: int,
        code: str,
        title: str,
        detail: str,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status = status
        self.code = code
        self.title = title
        self.detail = detail
        self.headers = headers or {}


def problem_response(
    *,
    status: int,
    code: str,
    title: str,
    detail: str,
    request: Request | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    request_id = get_request_id()
    instance = None
    if request is not None:
        instance = str(request.url.path)
    problem = ProblemDetails(
        type=f"urn:sluice:problem:{code}",
        title=title,
        status=status,
        detail=detail,
        code=code,
        request_id=request_id,
        instance=instance,
    )
    return JSONResponse(
        status_code=status,
        media_type="application/problem+json",
        content=problem.as_dict(),
        headers=headers,
    )


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(SluiceError)
    async def sluice_error_handler(request: Request, exc: SluiceError) -> JSONResponse:
        return problem_response(
            status=exc.status,
            code=exc.code,
            title=exc.title,
            detail=exc.detail,
            request=request,
            headers=exc.headers,
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        status = exc.status_code
        if status == 404:
            code = "route_not_found"
            title = "Route not found"
            detail = "The requested resource could not be found."
        elif status == 405:
            code = "method_not_allowed"
            title = "Method not allowed"
            detail = "The requested method is not allowed for this route."
        else:
            code = "http_error"
            title = (
                HTTPStatus(status).phrase
                if status in HTTPStatus._value2member_map_
                else "HTTP error"
            )
            detail = (
                str(exc.detail)
                if isinstance(exc.detail, str)
                else "The request could not be completed."
            )
        return problem_response(
            status=status,
            code=code,
            title=title,
            detail=detail,
            request=request,
            headers=dict(exc.headers or {}),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        del exc
        return problem_response(
            status=422,
            code="request_validation_error",
            title="Unprocessable Entity",
            detail="The request contains invalid or missing parameters.",
            request=request,
        )

    @app.exception_handler(Exception)
    async def unexpected_handler(request: Request, exc: Exception) -> JSONResponse:
        del exc
        return problem_response(
            status=500,
            code="internal_error",
            title="Internal Server Error",
            detail="An unexpected error occurred.",
            request=request,
        )
