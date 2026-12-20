from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.core.errors import SluiceError
from sluice.db.dependencies import get_session
from sluice.identity.models import User
from sluice.identity.service import resolve_user
from sluice.identity.verifier import (
    ClerkVerifier,
    Identity,
    InvalidSession,
    VerificationUnavailable,
)

_bearer = HTTPBearer(auto_error=False, bearerFormat="JWT", scheme_name="ClerkSession")
Session = Annotated[AsyncSession, Depends(get_session)]


async def verified_identity(
    request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]
) -> Identity:
    verifier: ClerkVerifier | None = request.app.state.verifier
    try:
        if credentials is None or len(request.headers.getlist("authorization")) != 1:
            raise InvalidSession
        if verifier is None:
            raise VerificationUnavailable
        return await verifier.verify(credentials.credentials)
    except InvalidSession:
        raise SluiceError(
            status=401,
            code="invalid_session",
            title="Unauthorized",
            detail="A valid dashboard session is required.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None
    except VerificationUnavailable:
        raise SluiceError(
            status=503,
            code="verification_unavailable",
            title="Service Unavailable",
            detail="Session verification is temporarily unavailable.",
        ) from None


async def current_user(
    identity: Annotated[Identity, Depends(verified_identity)], session: Session
) -> User:
    return await resolve_user(session, identity)


CurrentUser = Annotated[User, Depends(current_user)]
