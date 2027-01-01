import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import cast
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest

from sluice.core.config import Settings
from sluice.db.engine import Database
from sluice.webhooks import worker as worker_module
from sluice.webhooks.queue import (
    ClaimedJob,
    FinalizeDecision,
    RedriveError,
    _default_decision,
    redrive_job,
)
from sluice.webhooks.transport import Outbound, Outcome
from sluice.webhooks.worker import DeliveryWorker, default_worker_id


def make_job(*, previous_signed_at: datetime | None = None) -> ClaimedJob:
    return ClaimedJob(
        job_id=1,
        workspace_id=1,
        application_id=1,
        delivery_id=1,
        delivery_public_id=uuid4(),
        endpoint_id=1,
        destination="https://receiver.example/hook",
        body=b"{}",
        signing_key=b"key",
        attempt_id=1,
        attempt_number=1,
        attempt_limit=3,
        generation=1,
        lease_token=uuid4(),
        expires_at=datetime.now(UTC) + timedelta(hours=1),
        previous_signed_at=previous_signed_at,
    )


def make_worker(outbound: object | None = None) -> DeliveryWorker:
    if outbound is None:
        outbound = SimpleNamespace(
            slots=asyncio.Semaphore(1),
            send=AsyncMock(return_value=Outcome("delivered", 204)),
        )
    return DeliveryWorker(
        Settings(),
        cast(Database, object()),
        cast(Outbound, outbound),
        worker_id="worker-test",
    )


def test_default_worker_id_is_bounded_and_unique() -> None:
    first = default_worker_id()
    second = default_worker_id()

    assert first != second
    assert len(first.split(":")[0]) <= 48
    assert first.split(":")[1].isdigit()


@pytest.mark.parametrize(
    ("outcome", "reason", "error_code"),
    [
        (Outcome("failed", 503), "delivery_failed", "http_503"),
        (Outcome("unknown", failure="transport_error"), "transport_error", "transport_error"),
    ],
)
def test_default_finalize_decision_preserves_safe_error_details(
    outcome: Outcome, reason: str, error_code: str
) -> None:
    assert _default_decision(outcome) == FinalizeDecision(
        action="quarantine", reason=reason, error_code=error_code
    )


async def test_run_once_recovers_claims_and_drains(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    job = make_job()
    recover = AsyncMock(return_value=2)
    claim = AsyncMock(side_effect=[[job], []])
    finalize = AsyncMock(return_value=True)
    monkeypatch.setattr(worker_module, "recover_expired_leases", recover)
    monkeypatch.setattr(worker_module, "claim_due_jobs", claim)
    monkeypatch.setattr(worker_module, "finalize_job", finalize)

    worker = make_worker()
    assert await worker.run_once() == 1
    await worker.drain()
    assert worker.processed_count == 1
    assert worker.recovered_count == 2
    assert (
        claim.await_args_list[0].kwargs["batch_size"] == worker.settings.webhook_worker_concurrency
    )

    assert await worker.run_once() == 0
    assert recover.await_count == 1


async def test_execute_handles_transport_and_finalization_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    outbound = SimpleNamespace(
        slots=asyncio.Semaphore(1),
        send=AsyncMock(side_effect=RuntimeError("transport")),
    )
    worker = make_worker(outbound)
    await worker._sem.acquire()
    monkeypatch.setattr(worker_module, "finalize_job", AsyncMock(return_value=False))

    await worker._execute(make_job())
    assert worker.stale_count == 1
    assert worker.failed_count == 0
    assert worker._sem._value == worker.settings.webhook_worker_concurrency

    await worker._sem.acquire()
    monkeypatch.setattr(worker_module, "finalize_job", AsyncMock(side_effect=RuntimeError))
    await worker._execute(make_job())
    assert worker._sem._value == worker.settings.webhook_worker_concurrency


async def test_execute_waits_for_previous_signature_timestamp(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    signed_at = datetime.now(UTC)
    slept: list[float] = []

    async def record_sleep(delay: float) -> None:
        slept.append(delay)

    outbound = SimpleNamespace(
        slots=asyncio.Semaphore(1),
        send=AsyncMock(return_value=Outcome("failed", 503)),
    )
    worker = make_worker(outbound)
    monkeypatch.setattr(worker_module.time, "time", lambda: signed_at.timestamp() + 0.5)
    monkeypatch.setattr(worker_module.asyncio, "sleep", record_sleep)
    monkeypatch.setattr(worker_module, "finalize_job", AsyncMock(return_value=True))

    await worker._sem.acquire()
    await worker._execute(make_job(previous_signed_at=signed_at))

    assert slept == pytest.approx([0.5])
    assert worker.failed_count == 1


async def test_execute_skips_wait_after_previous_signature_window(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    signed_at = datetime.now(UTC) - timedelta(seconds=5)
    outbound = SimpleNamespace(
        slots=asyncio.Semaphore(1),
        send=AsyncMock(return_value=Outcome("delivered", 204)),
    )
    worker = make_worker(outbound)
    sleep = AsyncMock()
    monkeypatch.setattr(worker_module.time, "time", lambda: signed_at.timestamp() + 5)
    monkeypatch.setattr(worker_module.asyncio, "sleep", sleep)
    monkeypatch.setattr(worker_module, "finalize_job", AsyncMock(return_value=True))

    await worker._sem.acquire()
    await worker._execute(make_job(previous_signed_at=signed_at))

    sleep.assert_not_awaited()
    assert worker.processed_count == 1


async def test_run_loop_backs_off_and_stops(monkeypatch: pytest.MonkeyPatch) -> None:
    worker = make_worker()
    worker.settings = worker.settings.model_copy(
        update={
            "webhook_worker_poll_interval": 0.001,
            "webhook_worker_poll_max_interval": 0.002,
        }
    )
    calls = 0

    async def empty_once() -> int:
        nonlocal calls
        calls += 1
        if calls == 2:
            worker.request_stop()
        return 0

    monkeypatch.setattr(worker, "run_once", empty_once)
    await worker.run()

    assert calls == 2
    assert worker._stop_event.is_set()


async def test_run_loop_logs_errors_and_stops(monkeypatch: pytest.MonkeyPatch) -> None:
    worker = make_worker()

    async def fail_once() -> int:
        worker.request_stop()
        raise RuntimeError("queue unavailable")

    monkeypatch.setattr(worker, "run_once", fail_once)
    await worker.run()

    assert worker._stop_event.is_set()


async def test_drain_cancels_work_after_timeout() -> None:
    worker = make_worker()
    worker.settings = worker.settings.model_copy(update={"webhook_worker_shutdown_timeout": 0.001})
    pending = asyncio.create_task(asyncio.Event().wait())
    worker._inflight.add(pending)

    await worker.drain()

    assert pending.cancelled()


@pytest.mark.parametrize(
    ("reason", "extra_attempts"),
    [("", 1), ("x" * 256, 1), ("operator retry", 0), ("operator retry", 11)],
)
async def test_redrive_rejects_invalid_input_without_database_access(
    reason: str, extra_attempts: int
) -> None:
    with pytest.raises(RedriveError):
        await redrive_job(
            cast(Database, object()),
            cast(Outbound, object()),
            workspace_public_id=uuid4(),
            delivery_public_id=uuid4(),
            reason=reason,
            extra_attempts=extra_attempts,
        )


async def test_worker_cli_starts_and_disposes_resources(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings()
    database = SimpleNamespace(engine=SimpleNamespace(dispose=AsyncMock()))
    outbound = object()
    worker = SimpleNamespace(run=AsyncMock(), request_stop=lambda: None)
    loop = SimpleNamespace(add_signal_handler=Mock())

    async def to_thread(func: object, *args: object) -> object:
        return func(*args)  # type: ignore[operator]

    monkeypatch.setattr(worker_module, "configure_structlog", lambda _: None)
    monkeypatch.setattr(worker_module, "Database", lambda _: database)
    monkeypatch.setattr(worker_module, "Outbound", lambda _: outbound)
    monkeypatch.setattr(worker_module, "DeliveryWorker", lambda *_: worker)
    monkeypatch.setattr(worker_module.asyncio, "to_thread", to_thread)
    monkeypatch.setattr(worker_module.asyncio, "get_running_loop", lambda: loop)

    await worker_module._run_cli(settings)

    assert worker.run.await_count == 1
    assert loop.add_signal_handler.call_count == 2
    assert database.engine.dispose.await_count == 1


@pytest.mark.parametrize(("failure", "exit_code"), [(False, 0), (True, 1)])
async def test_redrive_cli_reports_result_and_disposes_resources(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    failure: bool,
    exit_code: int,
) -> None:
    settings = Settings()
    database = SimpleNamespace(engine=SimpleNamespace(dispose=AsyncMock()))
    outbound = object()
    delivery_id = uuid4()
    workspace_id = uuid4()
    redrive = AsyncMock(
        return_value=delivery_id,
        side_effect=RedriveError("job_not_quarantined") if failure else None,
    )

    async def to_thread(func: object, *args: object) -> object:
        return func(*args)  # type: ignore[operator]

    monkeypatch.setattr(worker_module, "configure_structlog", lambda _: None)
    monkeypatch.setattr(worker_module, "Database", lambda _: database)
    monkeypatch.setattr(worker_module, "Outbound", lambda _: outbound)
    monkeypatch.setattr(worker_module, "redrive_job", redrive)
    monkeypatch.setattr(worker_module.asyncio, "to_thread", to_thread)

    result = await worker_module._redrive_cli(
        settings,
        workspace_id=workspace_id,
        delivery_id=delivery_id,
        reason="operator retry",
        extra_attempts=1,
    )

    assert result == exit_code
    assert capsys.readouterr().out.startswith(
        "Redrive refused:" if failure else "Redriven delivery"
    )
    assert database.engine.dispose.await_count == 1


def test_worker_main_dispatches_cli_commands(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[object] = []

    def run(coro: object) -> int:
        calls.append(coro)
        coro.close()  # type: ignore[attr-defined]
        return 0

    monkeypatch.setattr(worker_module.asyncio, "run", run)
    monkeypatch.setattr(worker_module, "Settings", Settings)

    assert worker_module.main(["run"]) == 0
    assert (
        worker_module.main(
            [
                "redrive",
                "--workspace-id",
                str(uuid4()),
                "--delivery-id",
                str(uuid4()),
                "--reason",
                "operator retry",
            ]
        )
        == 0
    )
    assert len(calls) == 2
