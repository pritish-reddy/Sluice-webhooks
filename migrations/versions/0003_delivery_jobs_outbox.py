"""delivery jobs transactional outbox

Revision ID: 0003
Revises: 0002
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | Sequence[str] | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_unique_constraint(
        "uq_delivery_application", "deliveries", ["workspace_id", "application_id", "id"]
    )
    op.create_table(
        "delivery_jobs",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column(
            "public_id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False
        ),
        sa.Column("workspace_id", sa.BigInteger(), nullable=False),
        sa.Column("application_id", sa.BigInteger(), nullable=False),
        sa.Column("delivery_id", sa.BigInteger(), nullable=False),
        sa.Column("endpoint_id", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="queued", nullable=False),
        sa.Column("attempt_limit", sa.Integer(), server_default="6", nullable=False),
        sa.Column("attempts_used", sa.Integer(), server_default="0", nullable=False),
        sa.Column("generation", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "next_run_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("lease_owner", sa.String(length=128), nullable=True),
        sa.Column("lease_token", sa.Uuid(), nullable=True),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error_code", sa.String(length=100), nullable=True),
        sa.Column("quarantined_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("quarantine_reason", sa.String(length=100), nullable=True),
        sa.Column("redrive_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("last_redriven_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_redriven_by", sa.BigInteger(), nullable=True),
        sa.Column("last_redrive_reason", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('queued','leased','succeeded','quarantined','cancelled')",
            name=op.f("ck_delivery_jobs_state"),
        ),
        sa.CheckConstraint(
            "attempt_limit >= 1 AND attempts_used >= 0 AND generation >= 0 AND redrive_count >= 0",
            name=op.f("ck_delivery_jobs_counts"),
        ),
        sa.CheckConstraint(
            "(status = 'leased' AND lease_owner IS NOT NULL AND lease_token IS NOT NULL "
            "AND lease_expires_at IS NOT NULL) OR "
            "(status <> 'leased' AND lease_owner IS NULL AND lease_token IS NULL "
            "AND lease_expires_at IS NULL)",
            name=op.f("ck_delivery_jobs_lease"),
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "application_id", "delivery_id"],
            ["deliveries.workspace_id", "deliveries.application_id", "deliveries.id"],
            name=op.f("fk_delivery_jobs_workspace_id_deliveries"),
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id", "application_id", "endpoint_id"],
            ["endpoints.workspace_id", "endpoints.application_id", "endpoints.id"],
            name=op.f("fk_delivery_jobs_workspace_id_endpoints"),
        ),
        sa.ForeignKeyConstraint(
            ["last_redriven_by"],
            ["users.id"],
            name=op.f("fk_delivery_jobs_last_redriven_by_users"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_delivery_jobs")),
        sa.UniqueConstraint("delivery_id", name=op.f("uq_delivery_jobs_delivery_id")),
        sa.UniqueConstraint("public_id", name=op.f("uq_delivery_jobs_public_id")),
    )
    op.create_index(
        "ix_delivery_jobs_due",
        "delivery_jobs",
        ["next_run_at", "workspace_id", "endpoint_id", "id"],
        unique=False,
        postgresql_where=sa.text("status = 'queued'"),
    )
    op.create_index(
        "ix_delivery_jobs_lease_expiry",
        "delivery_jobs",
        ["lease_expires_at", "id"],
        unique=False,
        postgresql_where=sa.text("status = 'leased'"),
    )
    op.create_index(
        "ix_delivery_jobs_workspace_status",
        "delivery_jobs",
        ["workspace_id", "status", "next_run_at"],
        unique=False,
    )
    op.create_index(
        "ix_delivery_jobs_endpoint_status",
        "delivery_jobs",
        ["endpoint_id", "status"],
        unique=False,
    )


def downgrade() -> None:
    """Drop durable delivery jobs outbox table.

    Warning: reversing this migration deletes queued/leased/quarantined job
    scheduling metadata while preserving events, deliveries and attempts.
    """
    op.drop_index("ix_delivery_jobs_endpoint_status", table_name="delivery_jobs")
    op.drop_index("ix_delivery_jobs_workspace_status", table_name="delivery_jobs")
    op.drop_index(
        "ix_delivery_jobs_lease_expiry",
        table_name="delivery_jobs",
        postgresql_where=sa.text("status = 'leased'"),
    )
    op.drop_index(
        "ix_delivery_jobs_due",
        table_name="delivery_jobs",
        postgresql_where=sa.text("status = 'queued'"),
    )
    op.drop_table("delivery_jobs")
    op.drop_constraint("uq_delivery_application", "deliveries", type_="unique")
