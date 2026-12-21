"""Import every mapped feature here so Alembic sees the complete schema."""

from sluice.db.base import Base
from sluice.identity.models import AuthIdentity, User
from sluice.webhooks import models as webhook_models
from sluice.workspaces.models import Workspace, WorkspaceMember

__all__ = ["AuthIdentity", "User", "Workspace", "WorkspaceMember", "metadata", "webhook_models"]

metadata = Base.metadata
