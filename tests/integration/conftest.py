from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from sqlalchemy.engine import make_url

from sluice.core.config import Settings
from sluice.db.engine import Database


@pytest.fixture
def postgres_settings(monkeypatch: pytest.MonkeyPatch) -> Settings:
    """Opt in only through the isolated test file, never the developer's .env."""
    test_file = Path(".env.test")
    if not test_file.is_file():
        pytest.skip("Start the disposable cluster with bash scripts/postgres.sh test start")
    monkeypatch.delenv("DATABASE_URL")
    settings = Settings(_env_file=test_file, database_pool_size=1, database_max_overflow=0)
    url = make_url(settings.database_url.get_secret_value())
    if (
        settings.environment != "test"
        or url.host != "127.0.0.1"
        or url.port != 55433
        or url.database != "sluice_test"
        or url.username != "sluice_test"
    ):
        pytest.fail("Refusing integration tests outside the isolated Sluice test cluster")
    return settings


@pytest.fixture
async def database(postgres_settings: Settings) -> AsyncIterator[Database]:
    db = Database(postgres_settings)
    try:
        yield db
    finally:
        await db.engine.dispose()
