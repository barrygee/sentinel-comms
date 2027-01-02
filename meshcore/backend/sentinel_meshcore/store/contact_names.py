"""What the operator calls people, in place of the names they give themselves.

Kept here because the radio can't keep one: it takes a contact's name from each of their adverts.
"""

from __future__ import annotations

from collections.abc import Mapping

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from sentinel_meshcore.store.tables import MeshContactName


class ContactNames:
    """The operator's own names for people."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def all(self) -> Mapping[str, str]:
        """Every name, by public key."""
        async with self._sessions() as session:
            return {row.public_key: row.name for row in await session.scalars(select(MeshContactName))}

    async def put(self, public_key: str, name: str) -> None:
        """Call someone this, in place of any earlier name."""
        async with self._sessions.begin() as session:
            await session.merge(MeshContactName(public_key=public_key, name=name))

    async def drop(self, public_key: str) -> None:
        """Go back to the name they give themselves."""
        async with self._sessions.begin() as session:
            await session.execute(delete(MeshContactName).where(MeshContactName.public_key == public_key))
