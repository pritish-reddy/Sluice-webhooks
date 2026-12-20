import json
import time
from typing import Any

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

from sluice.core.config import Settings
from sluice.identity.verifier import ClerkVerifier


class SigningKey:
    """Synthetic session signer. Private material stays in memory."""

    def __init__(self, kid: str = "one") -> None:
        self.kid = kid
        self.private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.public = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(self.private.public_key()))
        self.public.update(kid=kid, alg="RS256", use="sig")

    def token(self, *, header: dict[str, str] | None = None, **overrides: Any) -> str:
        now = int(time.time())
        claims = dict(
            iss="https://clerk.example",
            sub="user_one",
            sid="sess_one",
            azp="https://dashboard.example",
            v=2,
            iat=now,
            nbf=now - 5,
            exp=now + 60,
        )
        claims.update(overrides)
        return jwt.encode(
            {k: v for k, v in claims.items() if v is not None},
            self.private,
            algorithm="RS256",
            headers={"kid": self.kid, **(header or {})},
        )

    def verifier(self, settings: Settings) -> ClerkVerifier:
        def respond(request: httpx.Request) -> httpx.Response:
            assert str(request.url) == f"{settings.clerk_issuer}/.well-known/jwks.json"
            assert "authorization" not in request.headers
            return httpx.Response(200, json={"keys": [self.public]})

        return ClerkVerifier(settings, transport=httpx.MockTransport(respond))
