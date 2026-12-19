import tomllib
from importlib.metadata import version
from pathlib import Path

import pytest

import sluice


@pytest.mark.unit
def test_installed_package_matches_project_version() -> None:
    pyproject = Path(__file__).parents[2] / "pyproject.toml"
    with pyproject.open("rb") as file:
        project = tomllib.load(file)["project"]

    assert version(sluice.__name__) == project["version"]
