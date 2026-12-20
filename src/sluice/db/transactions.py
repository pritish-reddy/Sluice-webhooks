from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.core.errors import SluiceError


@asynccontextmanager
async def transaction(session: AsyncSession) -> AsyncIterator[None]:
    """One service transaction. Translate availability failures after rollback."""
    try:
        async with session.begin():
            yield
    except OperationalError, InterfaceError, PoolTimeout, OSError:
        raise SluiceError(
            status=503,
            code="database_unavailable",
            title="Service Unavailable",
            detail="The database is temporarily unavailable.",
        ) from None
