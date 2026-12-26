"""The choices made while the live map runs, as one document the host can keep with its settings.

They are the scopes, the scope each channel uses, and what each companion radio keeps itself:
its location and default scope. The mesh tables stay the working copy. A host saves
:meth:`OperatorSettings.document` whenever ``on_change`` says so, and hands an edited one to
:meth:`OperatorSettings.apply`.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable, Mapping
from typing import Any

from sentinel_meshcore.sending.message_sender import SendingRadio
from sentinel_meshcore.sending.outgoing import RadioRefusedError, SendingError
from sentinel_meshcore.sending.scopes import ChannelScopes
from sentinel_meshcore.store.known_radios import KnownRadios
from sentinel_meshcore.store.radio_changes import DEFAULT_SCOPE, LOCATION, RadioChanges
from sentinel_meshcore.store.tables import MeshRadio

logger = logging.getLogger(__name__)


def _location_of(radio: MeshRadio) -> list[float] | None:
    return None if radio.latitude is None or radio.longitude is None else [radio.latitude, radio.longitude]


class OperatorSettings:
    """Reads the choices out as a document, and carries out an edited one."""

    def __init__(
        self,
        scopes: ChannelScopes,
        known_radios: KnownRadios,
        radio_changes: RadioChanges,
        current_radio: Callable[[], SendingRadio | None],
    ) -> None:
        self._scopes = scopes
        self._known_radios = known_radios
        self._radio_changes = radio_changes
        self._current_radio = current_radio
        # One at a time, so that a change is never given to the radio twice.
        self._giving = asyncio.Lock()
        self._tasks: set[asyncio.Task[None]] = set()
        # Set by a host that keeps the document: called after any of it changed.
        self.on_change: Callable[[], Awaitable[None]] | None = None

    async def document(self) -> dict[str, Any]:
        """The choices as they are, with what a radio is still to be given in place of what it has."""
        waiting = await self._radio_changes.waiting()
        radios = []
        for radio in sorted(await self._known_radios.all(), key=lambda radio: radio.public_key):
            location = waiting.get((radio.public_key, LOCATION), _location_of(radio))
            radios.append(
                {
                    "publicKey": radio.public_key,
                    "name": radio.name,
                    "latitude": location[0] if location else None,
                    "longitude": location[1] if location else None,
                    "defaultScope": waiting.get((radio.public_key, DEFAULT_SCOPE), radio.default_scope),
                }
            )
        return {
            "scopes": await self._scopes.names(),
            "channelScopes": await self._scopes.choices(),
            "radios": radios,
        }

    async def apply(self, edited: Mapping[str, Any]) -> None:
        """Take over an edited document, already checked by the host. A part left out stays as it is.

        A radio taken out of it is forgotten, and one that never connected is left out: its
        settings are read from the radio itself when it does.
        """
        if "scopes" in edited or "channelScopes" in edited:
            await self._scopes.replace(
                edited["scopes"] if "scopes" in edited else await self._scopes.names(),
                edited["channelScopes"] if "channelScopes" in edited else await self._scopes.choices(),
            )
        if "radios" in edited:
            await self._apply_radios({radio["publicKey"]: radio for radio in edited["radios"]})
            self.give_waiting_changes()

    async def _apply_radios(self, edited: Mapping[str, Mapping[str, Any]]) -> None:
        connected_key = self._connected_key()
        for radio in await self._known_radios.all():
            key = radio.public_key
            wanted = edited.get(key)
            if wanted is None:
                if key != connected_key:
                    await self._known_radios.forget(key)
                    await self._radio_changes.drop(key)
                continue
            location = None if wanted["latitude"] is None else [wanted["latitude"], wanted["longitude"]]
            await self._want(key, LOCATION, location, _location_of(radio))
            # None says that the radio has no such setting, or that it isn't known: nothing to change.
            if wanted["defaultScope"] is not None:
                await self._want(key, DEFAULT_SCOPE, wanted["defaultScope"], radio.default_scope)

    async def _want(self, public_key: str, setting: str, wanted: Any, present: Any) -> None:
        if wanted == present:
            await self._radio_changes.drop(public_key, setting)
        else:
            await self._radio_changes.put(public_key, setting, wanted)

    def _connected_key(self) -> str | None:
        connection = self._current_radio()
        radio = connection.ready_radio() if connection is not None else None
        return radio.public_key if radio is not None else None

    def give_waiting_changes(self) -> None:
        """Give the connected radio what waits for it, in the background: the radio's own task may be the caller."""
        task = asyncio.create_task(self._give_waiting_changes(), name="meshcore-radio-changes")
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _give_waiting_changes(self) -> None:
        async with self._giving:
            connection, key = self._current_radio(), self._connected_key()
            if connection is None or key is None:
                return
            for (public_key, setting), value in (await self._radio_changes.waiting()).items():
                if public_key != key:
                    continue
                try:
                    if setting == LOCATION:
                        # The firmware has no "none": it keeps 0,0 until a location is set.
                        await connection.set_location(*(value or (0.0, 0.0)))
                    else:
                        await connection.set_default_scope(value)
                except SendingError as exc:
                    logger.warning("MeshCore: the radio's %s from the settings was not set: %s", setting, exc)
                    if not isinstance(exc, RadioRefusedError) or self._connected_key() != key:
                        # It may not have been asked: try again when it next connects.
                        return
                await self._radio_changes.drop(key, setting)
        await self.notify()

    async def notify(self) -> None:
        """Tell the host that the document may have changed."""
        if self.on_change is not None:
            await self.on_change()

    async def stop(self) -> None:
        """Stop giving changes; what is left waits for the next start."""
        for task in list(self._tasks):
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
