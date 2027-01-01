"""B3 unit tests: deterministic full jitter, classification, Retry-After, and settings bounds."""

import random
from datetime import UTC, datetime, timedelta
from email.utils import format_datetime

import pytest
from pydantic import ValidationError

from sluice.core.config import Settings
from sluice.webhooks.retry import RetryPolicy, classify_outcome, parse_retry_after
from sluice.webhooks.transport import Outcome

pytestmark = pytest.mark.unit

NOW = datetime(2026, 12, 31, 12, 0, 0, tzinfo=UTC)
EXPIRES = NOW + timedelta(hours=24)


def test_parse_retry_after_seconds_and_http_date() -> None:
    assert parse_retry_after(None, NOW) is None
    assert parse_retry_after("", NOW) is None
    assert parse_retry_after("invalid", NOW) is None
    assert parse_retry_after("120", NOW) == 120.0
    assert parse_retry_after("0", NOW) == 0.0
    future = NOW + timedelta(seconds=45)
    assert parse_retry_after(format_datetime(future, usegmt=True), NOW) == 45.0
    past = NOW - timedelta(seconds=10)
    assert parse_retry_after(format_datetime(past, usegmt=True), NOW) == 0.0


def test_2xx_succeeds() -> None:
    policy = RetryPolicy()
    for code in (200, 201, 202, 204):
        decision = classify_outcome(
            Outcome("delivered", code),
            attempt_number=1,
            attempt_limit=6,
            now=NOW,
            expires_at=EXPIRES,
            policy=policy,
        )
        assert decision.action == "succeed"


@pytest.mark.parametrize("code", [408, 429, 500, 502, 503, 504])
def test_transient_status_retries_with_deterministic_full_jitter(code: int) -> None:
    policy = RetryPolicy(max_attempts=6, base_delay_seconds=2.0, max_delay_seconds=3600.0)
    rng1 = random.Random(42)
    rng2 = random.Random(42)
    expected = rng2.uniform(0.0, 8.0)  # attempt 3 => cap = 2 * 2^(3-1) = 8

    decision = classify_outcome(
        Outcome("failed", code, "http_error"),
        attempt_number=3,
        attempt_limit=6,
        now=NOW,
        expires_at=EXPIRES,
        policy=policy,
        rng=rng1,
    )
    assert decision.action == "retry"
    assert decision.next_run_at == NOW + timedelta(seconds=expected)
    assert decision.error_code == f"http_{code}"


def test_exponential_backoff_capped_at_max_delay() -> None:
    policy = RetryPolicy(base_delay_seconds=10.0, max_delay_seconds=60.0)
    rng = random.Random(7)
    for _ in range(20):
        decision = classify_outcome(
            Outcome("failed", 503, "http_error"),
            attempt_number=10,
            attempt_limit=20,
            now=NOW,
            expires_at=EXPIRES,
            policy=policy,
            rng=rng,
        )
        assert decision.action == "retry"
        assert decision.next_run_at is not None
        assert 0.0 <= (decision.next_run_at - NOW).total_seconds() <= 60.0


def test_retry_after_respected_or_quarantined_if_outside_bounds() -> None:
    policy = RetryPolicy(max_delay_seconds=300.0)
    ok = classify_outcome(
        Outcome("failed", 429, "http_error", retry_after="90"),
        attempt_number=1,
        attempt_limit=6,
        now=NOW,
        expires_at=EXPIRES,
        policy=policy,
    )
    assert ok.action == "retry"
    assert ok.next_run_at == NOW + timedelta(seconds=90)

    too_long = classify_outcome(
        Outcome("failed", 429, "http_error", retry_after="600"),
        attempt_number=1,
        attempt_limit=6,
        now=NOW,
        expires_at=EXPIRES,
        policy=policy,
    )
    assert too_long.action == "quarantine"
    assert too_long.reason == "retry_after_exceeded"

    past_deadline = classify_outcome(
        Outcome("failed", 429, "http_error", retry_after="120"),
        attempt_number=1,
        attempt_limit=6,
        now=NOW,
        expires_at=NOW + timedelta(seconds=60),
        policy=policy,
    )
    assert past_deadline.action == "quarantine"
    assert past_deadline.reason == "retry_after_exceeds_deadline"


@pytest.mark.parametrize("code", [301, 302, 307, 400, 401, 403, 404, 410, 422])
def test_permanent_and_redirect_quarantine_immediately(code: int) -> None:
    decision = classify_outcome(
        Outcome("failed", code, "http_error"),
        attempt_number=1,
        attempt_limit=6,
        now=NOW,
        expires_at=EXPIRES,
        policy=RetryPolicy(),
    )
    assert decision.action == "quarantine"
    expected_reason = "redirect_refused" if 300 <= code < 400 else "permanent_http_error"
    assert decision.reason == expected_reason


def test_unknown_outcome_quarantines_by_default_and_retries_if_opted_in() -> None:
    conservative = classify_outcome(
        Outcome("unknown", failure="timeout"),
        attempt_number=1,
        attempt_limit=6,
        now=NOW,
        expires_at=EXPIRES,
        policy=RetryPolicy(retry_unknown_outcomes=False),
    )
    assert conservative.action == "quarantine"
    assert conservative.reason == "timeout"

    opted_in = classify_outcome(
        Outcome("unknown", failure="timeout"),
        attempt_number=1,
        attempt_limit=6,
        now=NOW,
        expires_at=EXPIRES,
        policy=RetryPolicy(retry_unknown_outcomes=True),
        rng=random.Random(1),
    )
    assert opted_in.action == "retry"
    assert opted_in.error_code == "timeout"


def test_exhausted_attempt_budget_quarantines() -> None:
    decision = classify_outcome(
        Outcome("failed", 503, "http_error"),
        attempt_number=6,
        attempt_limit=6,
        now=NOW,
        expires_at=EXPIRES,
        policy=RetryPolicy(max_attempts=6),
    )
    assert decision.action == "quarantine"
    assert decision.reason == "retry_budget_exhausted"


def test_worker_and_retry_settings_validation() -> None:
    with pytest.raises(ValidationError, match="lease_seconds"):
        Settings(webhook_timeout=10, webhook_worker_lease_seconds=12)
    with pytest.raises(ValidationError, match="poll_max_interval"):
        Settings(webhook_worker_poll_interval=5, webhook_worker_poll_max_interval=1)
    with pytest.raises(ValidationError, match="retry_max_seconds"):
        Settings(webhook_retry_base_seconds=60, webhook_retry_max_seconds=10)
