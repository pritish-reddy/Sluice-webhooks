"""Explicit public contracts. Only issuance responses can carry credentials."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from sluice.webhooks.common import Record


class Resource(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    created_at: datetime


class KeyInfo(Resource):
    name: str
    key_prefix: str
    expires_at: datetime | None
    revoked_at: datetime | None
    last_used_at: datetime | None


class IssuedKey(KeyInfo):
    key: str


class Recipient(Resource):
    name: str
    metadata: Record
    external_id: str | None
    is_active: bool
    updated_at: datetime


class Destination(Resource):
    application_id: UUID
    url: str
    description: str | None
    subscriptions: list[str]
    is_enabled: bool
    updated_at: datetime


class IssuedEndpoint(Destination):
    signing_secret: str


class Rotation(BaseModel):
    id: UUID
    signing_secret: str


class EventSummary(Resource):
    application_id: UUID
    type: str
    synthetic: bool


class EventDetail(EventSummary):
    data: Record
    metadata: Record


class Accepted(Resource):
    application_id: UUID
    type: str
    status: Literal["accepted"]
    delivery_count: int


type State = Literal["pending", "delivering", "delivered", "failed", "unknown"]


class DeliveryInfo(Resource):
    application_id: UUID
    event_id: UUID
    endpoint_id: UUID
    type: str
    status: State
    attempt_count: int
    last_attempt_at: datetime | None
    delivered_at: datetime | None
    updated_at: datetime


class ReplayResult(BaseModel):
    id: UUID
    status: State
    attempt_number: int


class AttemptInfo(BaseModel):
    id: UUID
    status: Literal["processing", "delivered", "failed", "unknown"]
    attempt_number: int
    started_at: datetime
    finished_at: datetime | None
    signed_at: datetime | None
    duration_ms: int | None
    response_status_code: int | None
    error_type: str | None
    reason: str | None


class Bucket(BaseModel):
    date: date
    deliveries: int
    successful: int
    failed: int


class Overview(BaseModel):
    since: datetime
    total_events: int
    total_deliveries: int
    successful: int
    failed: int
    incomplete: int
    success_rate: float | None
    average_duration_ms: float | None
    max_duration_ms: int | None
    recent_events: list[EventSummary]
    recent_failures: list[DeliveryInfo]
    series: list[Bucket]
