"""Authenticated keyset positions. Every page still requires a scoped database query."""

import base64
import hmac
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from pydantic import SecretStr

from sluice.core.errors import SluiceError


@dataclass(frozen=True)
class Pagination:
    limit: int
    cursor: str | None
    key: SecretStr

    def _signature(self, scope: str, payload: bytes) -> bytes:
        return hmac.digest(
            self.key.get_secret_value().encode(), scope.encode() + b":" + payload, "sha256"
        )

    def encode(self, scope: str, timestamp: datetime, public_id: UUID) -> str:
        payload = f"{timestamp.isoformat()}|{public_id}".encode()
        return base64.urlsafe_b64encode(self._signature(scope, payload) + payload).decode()

    def after(self, scope: str) -> tuple[datetime, UUID] | None:
        if self.cursor is None:
            return None
        try:
            raw = base64.b64decode(self.cursor, altchars=b"-_", validate=True)
            signature, payload = raw[:32], raw[32:]
            if not hmac.compare_digest(signature, self._signature(scope, payload)):
                raise ValueError
            if base64.urlsafe_b64encode(raw).decode() != self.cursor:
                raise ValueError
            timestamp, public_id = payload.decode().split("|")
            return datetime.fromisoformat(timestamp), UUID(public_id)
        except ValueError:
            raise SluiceError(
                status=422,
                code="invalid_cursor",
                title="Unprocessable Entity",
                detail="The cursor is invalid for this list.",
            ) from None
