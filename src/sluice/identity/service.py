from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from sluice.db.transactions import transaction
from sluice.identity.models import AuthIdentity, User
from sluice.identity.verifier import Identity


class _IdentityConflict(Exception):
    """Roll back the speculative profile before resolving the winning transaction."""


async def resolve_user(session: AsyncSession, identity: Identity) -> User:
    lookup = (
        select(User)
        .join(AuthIdentity)
        .where(
            AuthIdentity.provider == identity.provider,
            AuthIdentity.provider_user_id == identity.subject,
        )
    )
    try:
        async with transaction(session):
            user = await session.scalar(lookup)
            if user is not None:
                return user

            user = User()
            session.add(user)
            await session.flush()
            linked = await session.scalar(
                insert(AuthIdentity)
                .values(
                    user_id=user.id, provider=identity.provider, provider_user_id=identity.subject
                )
                .on_conflict_do_nothing(constraint="uq_auth_identity_provider")
                .returning(AuthIdentity.id)
            )
            if linked is None:
                raise _IdentityConflict
            return user
    except _IdentityConflict:
        async with transaction(session):
            return (await session.scalars(lookup)).one()
