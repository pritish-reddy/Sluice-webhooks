from importlib.metadata import version
from typing import Literal, Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Validated configuration for one application instance."""

    model_config = SettingsConfigDict(
        env_prefix="SLUICE_",
        env_file_encoding="utf-8",
        dotenv_filtering="match_prefix",
        frozen=True,
        str_strip_whitespace=True,
        hide_input_in_errors=True,
    )

    app_name: str = Field(default="Sluice", min_length=1)
    environment: Literal["development", "test", "production"] = "development"
    debug: bool = False
    app_version: str = Field(default_factory=lambda: version("sluice"), min_length=1)
    api_prefix: str = Field(default="/v1", pattern=r"^/v[1-9][0-9]*$")
    docs_enabled: bool = True

    @model_validator(mode="after")
    def validate_debug(self) -> Self:
        if self.environment == "production" and self.debug:
            raise ValueError("Debug mode is forbidden in production")
        return self
