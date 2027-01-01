"""Independent durable webhook delivery worker process.

Runs outside FastAPI using the shared Settings, Database and pinned Outbound transport.
Invoke with: ``python -m sluice.webhooks.worker run``
"""

import argparse
import asyncio
import os
import random
import signal
import socket
import time
from datetime import UTC, datetime
from uuid import UUID, uuid4

import structlog

from sluice.core.config import Settings
from sluice.core.logging import configure_structlog
from sluice.db.engine import Database
from sluice.webhooks.queue import (
    ClaimedJob,
    FinalizeDecision,
    RedriveError,
    claim_due_jobs,
    finalize_job,
    recover_expired_leases,
    redrive_job,
)
from sluice.webhooks.retry import RetryPolicy, classify_outcome
from sluice.webhooks.transport import Outbound, Outcome

logger = structlog.get_logger("sluice.worker")


def default_worker_id() -> str:
    host = socket.gethostname()[:48]
    return f"{host}:{os.getpid()}:{uuid4().hex[:8]}"


class DeliveryWorker:
    """Bounded async consumer for PostgreSQL-backed delivery_jobs."""

    def __init__(
        self,
        settings: Settings,
        database: Database,
        outbound: Outbound,
        *,
        worker_id: str | None = None,
        retry_policy: RetryPolicy | None = None,
        rng: random.Random | None = None,
    ) -> None:
        self.settings = settings
        self.database = database
        self.outbound = outbound
        self.worker_id = worker_id or default_worker_id()
        self.retry_policy = retry_policy or RetryPolicy.from_settings(settings)
        self._rng = rng
        self._stop_event = asyncio.Event()
        self._sem = asyncio.Semaphore(settings.webhook_worker_concurrency)
        self._inflight: set[asyncio.Task[None]] = set()
        self._last_recovery = 0.0
        self.processed_count = 0
        self.failed_count = 0
        self.recovered_count = 0
        self.stale_count = 0

    def request_stop(self) -> None:
        """Signal the loop to stop claiming new jobs and drain in-flight work."""
        self._stop_event.set()

    def _decide(self, claimed: ClaimedJob, outcome: Outcome) -> FinalizeDecision | None:
        return classify_outcome(
            outcome,
            attempt_number=claimed.attempt_number,
            attempt_limit=claimed.attempt_limit,
            now=datetime.now(UTC),
            expires_at=claimed.expires_at,
            policy=self.retry_policy,
            rng=self._rng,
        )

    async def _execute(self, claimed: ClaimedJob) -> None:
        try:
            # Standard Webhooks timestamps have second precision; wait outside any transaction.
            if claimed.previous_signed_at is not None:
                delay = claimed.previous_signed_at.timestamp() + 1 - time.time()
                if 0 < delay <= 1.5:
                    await asyncio.sleep(delay)

            start = time.monotonic()
            stamp = datetime.now(UTC).replace(microsecond=0)
            try:
                async with self.outbound.slots:
                    outcome = await self.outbound.send(
                        claimed.destination,
                        claimed.delivery_public_id,
                        claimed.body,
                        claimed.signing_key,
                        stamp,
                    )
            except Exception:
                outcome = Outcome("unknown", failure="transport_error")
            duration_ms = int(1000 * (time.monotonic() - start))
            decision = self._decide(claimed, outcome)
            committed = await finalize_job(
                self.database,
                claimed,
                outcome,
                signed_at=stamp,
                duration_ms=duration_ms,
                decision=decision,
            )
            if not committed:
                self.stale_count += 1
            elif outcome.status == "delivered":
                self.processed_count += 1
            else:
                self.failed_count += 1
            logger.info(
                "worker.attempt.completed",
                worker_id=self.worker_id,
                delivery_id=str(claimed.delivery_public_id),
                attempt_number=claimed.attempt_number,
                outcome=outcome.status,
                response_status_code=outcome.code,
                error_type=outcome.failure,
                duration_ms=duration_ms,
                committed=committed,
            )
        except Exception as exc:
            logger.error(
                "worker.attempt.error",
                worker_id=self.worker_id,
                delivery_id=str(claimed.delivery_public_id),
                exception_type=type(exc).__name__,
            )
        finally:
            self._sem.release()

    async def run_once(self) -> int:
        """Run one recovery check (if due) and claim/execute up to one batch.

        Returns the number of jobs claimed in this iteration.
        """
        now_mono = time.monotonic()
        if now_mono - self._last_recovery >= self.settings.webhook_worker_recovery_interval:
            self.recovered_count += await recover_expired_leases(self.database)
            self._last_recovery = now_mono

        available = max(0, self.settings.webhook_worker_concurrency - len(self._inflight))
        if available == 0:
            return 0
        batch_size = min(self.settings.webhook_worker_batch_size, available)
        claimed = await claim_due_jobs(
            self.database,
            self.outbound,
            worker_id=self.worker_id,
            batch_size=batch_size,
            lease_seconds=self.settings.webhook_worker_lease_seconds,
        )
        for job in claimed:
            await self._sem.acquire()
            task = asyncio.create_task(self._execute(job))
            self._inflight.add(task)
            task.add_done_callback(self._inflight.discard)
        return len(claimed)

    async def drain(self) -> None:
        """Wait up to shutdown_timeout for in-flight jobs to finish cleanly."""
        if not self._inflight:
            return
        pending = list(self._inflight)
        try:
            async with asyncio.timeout(self.settings.webhook_worker_shutdown_timeout):
                await asyncio.gather(*pending, return_exceptions=True)
        except TimeoutError:
            logger.warning(
                "worker.shutdown.timeout",
                worker_id=self.worker_id,
                remaining=len(self._inflight),
            )
            for task in list(self._inflight):
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)

    async def run(self) -> None:
        """Run the polling loop until request_stop() is called, then drain gracefully."""
        backoff = self.settings.webhook_worker_poll_interval
        logger.info("worker.started", worker_id=self.worker_id)
        try:
            while not self._stop_event.is_set():
                try:
                    count = await self.run_once()
                    if count > 0:
                        backoff = self.settings.webhook_worker_poll_interval
                        continue
                    backoff = min(self.settings.webhook_worker_poll_max_interval, backoff * 1.5)
                except Exception as exc:
                    logger.error(
                        "worker.loop.error",
                        worker_id=self.worker_id,
                        exception_type=type(exc).__name__,
                    )
                    backoff = self.settings.webhook_worker_poll_max_interval
                try:
                    await asyncio.wait_for(self._stop_event.wait(), timeout=backoff)
                except TimeoutError:
                    pass
        finally:
            await self.drain()
            logger.info(
                "worker.stopped",
                worker_id=self.worker_id,
                processed=self.processed_count,
                failed=self.failed_count,
                recovered=self.recovered_count,
                stale=self.stale_count,
            )


async def _run_cli(settings: Settings) -> None:
    configure_structlog(settings)
    database = await asyncio.to_thread(Database, settings)
    outbound = await asyncio.to_thread(Outbound, settings)
    worker = DeliveryWorker(settings, database, outbound)
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, worker.request_stop)
    try:
        await worker.run()
    finally:
        await database.engine.dispose()


async def _redrive_cli(
    settings: Settings,
    *,
    workspace_id: UUID,
    delivery_id: UUID,
    reason: str,
    extra_attempts: int,
) -> int:
    configure_structlog(settings)
    database = await asyncio.to_thread(Database, settings)
    outbound = await asyncio.to_thread(Outbound, settings)
    try:
        uid = await redrive_job(
            database,
            outbound,
            workspace_public_id=workspace_id,
            delivery_public_id=delivery_id,
            reason=reason,
            extra_attempts=extra_attempts,
            max_age_seconds=settings.webhook_max_age_seconds,
        )
        print(f"Redriven delivery {uid}")
        return 0
    except RedriveError as exc:
        print(f"Redrive refused: {exc}")
        return 1
    finally:
        await database.engine.dispose()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="sluice-worker", description="Sluice delivery worker")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("run", help="Start the independent delivery worker loop")
    redrive = sub.add_parser("redrive", help="Re-queue a quarantined delivery job")
    redrive.add_argument("--workspace-id", type=UUID, required=True)
    redrive.add_argument("--delivery-id", type=UUID, required=True)
    redrive.add_argument("--reason", required=True)
    redrive.add_argument("--extra-attempts", type=int, default=1)
    args = parser.parse_args(argv)
    settings = Settings()
    if args.command == "run":
        asyncio.run(_run_cli(settings))
        return 0
    if args.command == "redrive":
        return asyncio.run(
            _redrive_cli(
                settings,
                workspace_id=args.workspace_id,
                delivery_id=args.delivery_id,
                reason=args.reason,
                extra_attempts=args.extra_attempts,
            )
        )
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
