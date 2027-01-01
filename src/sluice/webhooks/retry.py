"""Finite retry policy, HTTP classification, full jitter, and Retry-After parsing.

Pure functions with injectable clock and RNG so scheduling behavior is deterministically testable.
Default policy conservatively quarantines ambiguous transport/timeout outcomes instead of
auto-retrying potentially executed receiver side effects.
"""

import random
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime

from sluice.core.config import Settings
from sluice.webhooks.queue import FinalizeDecision
from sluice.webhooks.transport import Outcome

RETRYABLE_STATUS_CODES = frozenset({408, 429})


@dataclass(frozen=True)
class RetryPolicy:
    max_attempts: int = 6
    base_delay_seconds: float = 2.0
    max_delay_seconds: float = 3600.0
    max_age_seconds: int = 86400
    retry_unknown_outcomes: bool = False

    @classmethod
    def from_settings(cls, settings: Settings) -> RetryPolicy:
        return cls(
            max_attempts=settings.webhook_max_attempts,
            base_delay_seconds=settings.webhook_retry_base_seconds,
            max_delay_seconds=settings.webhook_retry_max_seconds,
            max_age_seconds=settings.webhook_max_age_seconds,
            retry_unknown_outcomes=settings.webhook_retry_unknown_outcomes,
        )


def parse_retry_after(value: str | None, now: datetime) -> float | None:
    """Parse RFC 9110 Retry-After as seconds or HTTP-date relative to ``now``."""
    if not value:
        return None
    stripped = value.strip()
    if not stripped or len(stripped) > 128:
        return None
    if stripped.isdigit():
        return float(int(stripped))
    try:
        target = parsedate_to_datetime(stripped)
    except ValueError, TypeError, OverflowError:
        return None
    if target.tzinfo is None:
        target = target.replace(tzinfo=UTC)
    return max(0.0, (target - now).total_seconds())


def is_retryable_status(code: int | None) -> bool:
    return code is not None and (code in RETRYABLE_STATUS_CODES or 500 <= code <= 599)


def _error_code(outcome: Outcome) -> str:
    if outcome.code is not None:
        return f"http_{outcome.code}"
    return outcome.failure or "delivery_failed"


def classify_outcome(
    outcome: Outcome,
    *,
    attempt_number: int,
    attempt_limit: int,
    now: datetime,
    expires_at: datetime,
    policy: RetryPolicy,
    rng: random.Random | None = None,
) -> FinalizeDecision:
    """Determine succeed, retry (with persisted next_run_at), or quarantine."""
    if outcome.status == "delivered":
        return FinalizeDecision(action="succeed")

    code_label = _error_code(outcome)

    # Ambiguous remote effect: default conservative quarantine unless explicitly opted in.
    if outcome.status == "unknown":
        if not policy.retry_unknown_outcomes:
            return FinalizeDecision(
                action="quarantine",
                reason=outcome.failure or "ambiguous_outcome",
                error_code=code_label,
            )
        retryable = True
    elif outcome.code is not None and 300 <= outcome.code < 400:
        return FinalizeDecision(
            action="quarantine",
            reason="redirect_refused",
            error_code=code_label,
        )
    elif outcome.failure in {"destination_blocked", "response_too_large"}:
        return FinalizeDecision(
            action="quarantine",
            reason=outcome.failure,
            error_code=code_label,
        )
    else:
        retryable = is_retryable_status(outcome.code)

    if not retryable:
        return FinalizeDecision(
            action="quarantine",
            reason="permanent_http_error"
            if outcome.code
            else (outcome.failure or "permanent_error"),
            error_code=code_label,
        )

    if attempt_number >= attempt_limit:
        return FinalizeDecision(
            action="quarantine",
            reason="retry_budget_exhausted",
            error_code=code_label,
        )

    retry_after = parse_retry_after(outcome.retry_after, now)
    if retry_after is not None:
        # Never retry earlier than a valid Retry-After advises; quarantine if it exceeds bounds.
        if retry_after > policy.max_delay_seconds:
            return FinalizeDecision(
                action="quarantine",
                reason="retry_after_exceeded",
                error_code=code_label,
            )
        delay = retry_after
        if now + timedelta(seconds=delay) >= expires_at:
            return FinalizeDecision(
                action="quarantine",
                reason="retry_after_exceeds_deadline",
                error_code=code_label,
            )
    else:
        cap = min(
            policy.max_delay_seconds,
            policy.base_delay_seconds * (2 ** max(0, attempt_number - 1)),
        )
        generator = rng if rng is not None else random.SystemRandom()
        delay = generator.uniform(0.0, cap)
        if now + timedelta(seconds=delay) >= expires_at:
            return FinalizeDecision(
                action="quarantine",
                reason="max_age_exceeded",
                error_code=code_label,
            )

    return FinalizeDecision(
        action="retry",
        next_run_at=now + timedelta(seconds=delay),
        error_code=code_label,
    )
