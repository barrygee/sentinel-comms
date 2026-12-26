"""Changes to a companion radio's own settings that wait until it can be given them.

A radio keeps its location and default scope itself, so an edit made in the host's settings
file while the radio is away is kept here, and carried out when it next connects.
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from sentinel_meshcore.store.tables import MeshRadioChange

# The settings a radio keeps that can wait. A location's value is [latitude, longitude] or None.
LOCATION = "location"
DEFAULT_SCOPE = "default_scope"


class RadioChanges:
    """What each radio is still to be given."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def waiting(self) -> Mapping[tuple[str, str], Any]:
        """Every change, by the radio's public key and the setting."""
        async with self._sessions() as session:
            rows = await session.scalars(select(MeshRadioChange))
            return {(row.public_key, row.setting): json.loads(row.value) for row in rows}

    async def put(self, public_key: str, setting: str, value: Any) -> None:
        """Have a radio given this value, in place of any that was waiting."""
        async with self._sessions.begin() as session:
            await session.merge(MeshRadioChange(public_key=public_key, setting=setting, value=json.dumps(value)))

    async def drop(self, public_key: str, setting: str | None = None) -> None:
        """Forget one waiting change of a radio, or without ``setting`` all of them."""
        statement = delete(MeshRadioChange).where(MeshRadioChange.public_key == public_key)
        if setting is not None:
            statement = statement.where(MeshRadioChange.setting == setting)
        async with self._sessions.begin() as session:
            await session.execute(statement)
