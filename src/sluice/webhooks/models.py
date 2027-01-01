from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from sluice.db.base import Base


class ApiKey(Base):
    __tablename__ = "api_keys"
    __table_args__ = (Index(None, "workspace_id", "created_at", "public_id"),)
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    workspace_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("workspaces.id"))
    created_by: Mapped[int] = mapped_column(BigInteger, ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(150))
    key_prefix: Mapped[str] = mapped_column(String(32))
    key_hash: Mapped[str] = mapped_column(String(255), unique=True)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Application(Base):
    __tablename__ = "applications"
    __table_args__ = (
        Index(None, "workspace_id", "created_at", "public_id"),
        UniqueConstraint("workspace_id", "external_id", name="uq_application_external_id"),
        UniqueConstraint("workspace_id", "id", name="uq_application_workspace"),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    workspace_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("workspaces.id"))
    name: Mapped[str] = mapped_column(String(150))
    external_id: Mapped[str | None] = mapped_column(String(255))
    extra: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSONB, server_default=text("'{}'::jsonb")
    )
    is_active: Mapped[bool] = mapped_column(Boolean, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Endpoint(Base):
    __tablename__ = "endpoints"
    __table_args__ = (
        ForeignKeyConstraint(
            ["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]
        ),
        Index(None, "workspace_id", "created_at", "public_id"),
        UniqueConstraint("workspace_id", "application_id", "id", name="uq_endpoint_application"),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    workspace_id: Mapped[int] = mapped_column(BigInteger)
    application_id: Mapped[int] = mapped_column(BigInteger)
    url: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    is_enabled: Mapped[bool] = mapped_column(Boolean, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Subscription(Base):
    __tablename__ = "endpoint_subscriptions"
    __table_args__ = (
        UniqueConstraint("endpoint_id", "event_type", name="uq_endpoint_subscription"),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    endpoint_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("endpoints.id"))
    event_type: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EndpointSecret(Base):
    __tablename__ = "endpoint_secrets"
    __table_args__ = (
        Index(
            "uq_current_endpoint_key",
            "endpoint_id",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    endpoint_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("endpoints.id"))
    encrypted_secret: Mapped[bytes] = mapped_column(LargeBinary)
    key_version: Mapped[int] = mapped_column(Integer, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        ForeignKeyConstraint(
            ["workspace_id", "application_id"], ["applications.workspace_id", "applications.id"]
        ),
        Index(None, "workspace_id", "application_id", "created_at", "public_id"),
        Index(None, "workspace_id", "created_at", "public_id"),
        UniqueConstraint(
            "workspace_id", "application_id", "idempotency_key", name="uq_event_idempotency"
        ),
        UniqueConstraint("workspace_id", "application_id", "id", name="uq_event_application"),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    workspace_id: Mapped[int] = mapped_column(BigInteger)
    application_id: Mapped[int] = mapped_column(BigInteger)
    event_type: Mapped[str] = mapped_column(String(255))
    idempotency_key: Mapped[str | None] = mapped_column(String(255))
    request_hash: Mapped[str | None] = mapped_column(String(64))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB)
    extra: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSONB, server_default=text("'{}'::jsonb")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    body: Mapped[bytes] = mapped_column(LargeBinary)
    synthetic: Mapped[bool] = mapped_column(default=False, server_default="false")


class Delivery(Base):
    __tablename__ = "deliveries"
    __table_args__ = (
        ForeignKeyConstraint(
            ["workspace_id", "application_id", "event_id"],
            ["events.workspace_id", "events.application_id", "events.id"],
        ),
        ForeignKeyConstraint(
            ["workspace_id", "application_id", "endpoint_id"],
            ["endpoints.workspace_id", "endpoints.application_id", "endpoints.id"],
        ),
        CheckConstraint(
            "status IN ('pending','delivering','failed','delivered','unknown') AND attempt_count >= 0",
            name="state",
        ),
        Index(None, "workspace_id", "status", "created_at", "public_id"),
        Index(None, "workspace_id", "application_id", "endpoint_id"),
        Index(None, "workspace_id", "created_at", "public_id"),
        UniqueConstraint("event_id", "endpoint_id", name="uq_event_endpoint_delivery"),
        UniqueConstraint("workspace_id", "application_id", "id", name="uq_delivery_application"),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    workspace_id: Mapped[int] = mapped_column(BigInteger)
    application_id: Mapped[int] = mapped_column(BigInteger)
    event_id: Mapped[int] = mapped_column(BigInteger)
    endpoint_id: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(30), server_default="pending")
    attempt_count: Mapped[int] = mapped_column(Integer, server_default="0")
    next_retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    destination: Mapped[str] = mapped_column(Text)


class Attempt(Base):
    __tablename__ = "delivery_attempts"
    __table_args__ = (
        UniqueConstraint("delivery_id", "attempt_number", name="uq_delivery_attempt_number"),
        CheckConstraint(
            "attempt_number > 0 AND duration_ms >= 0 AND response_status_code BETWEEN 100 AND 599",
            name="ranges",
        ),
        CheckConstraint("status IN ('processing','failed','delivered','unknown')", name="state"),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    delivery_id: Mapped[int] = mapped_column(BigInteger, ForeignKey("deliveries.id"))
    attempt_number: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(30), server_default="processing")
    response_status_code: Mapped[int | None] = mapped_column(Integer)
    response_body: Mapped[str | None] = mapped_column(Text)
    error_type: Mapped[str | None] = mapped_column(String(100))
    error_message: Mapped[str | None] = mapped_column(Text)
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    replayed_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
    reason: Mapped[str | None] = mapped_column(String(255))
    signed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DeliveryJob(Base):
    __tablename__ = "delivery_jobs"
    __table_args__ = (
        ForeignKeyConstraint(
            ["workspace_id", "application_id", "delivery_id"],
            ["deliveries.workspace_id", "deliveries.application_id", "deliveries.id"],
        ),
        ForeignKeyConstraint(
            ["workspace_id", "application_id", "endpoint_id"],
            ["endpoints.workspace_id", "endpoints.application_id", "endpoints.id"],
        ),
        CheckConstraint(
            "status IN ('queued','leased','succeeded','quarantined','cancelled')",
            name="state",
        ),
        CheckConstraint(
            "attempt_limit >= 1 AND attempts_used >= 0 AND generation >= 0 AND redrive_count >= 0",
            name="counts",
        ),
        CheckConstraint(
            "(status = 'leased' AND lease_owner IS NOT NULL AND lease_token IS NOT NULL "
            "AND lease_expires_at IS NOT NULL) OR "
            "(status <> 'leased' AND lease_owner IS NULL AND lease_token IS NULL "
            "AND lease_expires_at IS NULL)",
            name="lease",
        ),
        Index(
            "ix_delivery_jobs_due",
            "next_run_at",
            "workspace_id",
            "endpoint_id",
            "id",
            postgresql_where=text("status = 'queued'"),
        ),
        Index(
            "ix_delivery_jobs_lease_expiry",
            "lease_expires_at",
            "id",
            postgresql_where=text("status = 'leased'"),
        ),
        Index("ix_delivery_jobs_workspace_status", "workspace_id", "status", "next_run_at"),
        Index("ix_delivery_jobs_endpoint_status", "endpoint_id", "status"),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[UUID] = mapped_column(unique=True, server_default=func.gen_random_uuid())
    workspace_id: Mapped[int] = mapped_column(BigInteger)
    application_id: Mapped[int] = mapped_column(BigInteger)
    delivery_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    endpoint_id: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(30), server_default="queued")
    attempt_limit: Mapped[int] = mapped_column(Integer, server_default="6")
    attempts_used: Mapped[int] = mapped_column(Integer, server_default="0")
    generation: Mapped[int] = mapped_column(Integer, server_default="0")
    next_run_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    lease_owner: Mapped[str | None] = mapped_column(String(128))
    lease_token: Mapped[UUID | None] = mapped_column()
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error_code: Mapped[str | None] = mapped_column(String(100))
    quarantined_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    quarantine_reason: Mapped[str | None] = mapped_column(String(100))
    redrive_count: Mapped[int] = mapped_column(Integer, server_default="0")
    last_redriven_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_redriven_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id"))
    last_redrive_reason: Mapped[str | None] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
