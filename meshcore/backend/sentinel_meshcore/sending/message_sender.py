"""Sends a message the operator wrote: checks the browser may send and the limits, records it, and hands it to the radio.

Nothing here sends by itself. There are no retries either: a message that isn't
confirmed stays so until the operator sends it again.
"""

from __future__ import annotations

import asyncio
import logging
import math
import time
from collections.abc import Awaitable, Callable, Sequence
from typing import Protocol

from sentinel_meshcore.packet.channels import ChannelKey, split_sender
from sentinel_meshcore.packet.kinds import NodeRole
from sentinel_meshcore.packet.text import clean_text
from sentinel_meshcore.sending.airtime import HOUR_S, RadioSettings, hourly_allowance_s, message_airtime_s
from sentinel_meshcore.sending.login import SendingLogin
from sentinel_meshcore.sending.outgoing import (
    ChannelTarget,
    OutcomeUnknownError,
    OutgoingMessage,
    RadioContact,
    ReadyRadio,
    SendingError,
    SendingLimitedError,
    SendingRefusedError,
)
from sentinel_meshcore.sending.scopes import ChannelScopes, clean_default_scope
from sentinel_meshcore.store.known_radios import KnownRadios
from sentinel_meshcore.store.mesh_reader import MeshReader
from sentinel_meshcore.store.mesh_store import MeshStore, ReadableMessage
from sentinel_meshcore.store.radio_changes import DEFAULT_SCOPE, LOCATION, RadioChanges
from sentinel_meshcore.store.tables import MeshMessage, MeshRadio
from sentinel_meshcore.topology.directory import KnownNode

logger = logging.getLogger(__name__)

# What fits in one packet with room to spare: the firmware cuts a longer one short, or refuses it.
MAX_MESSAGE_BYTES = 150
# Every repeater in reach passes an advert on, so they are kept this far apart.
ADVERT_INTERVAL_S = 600
# The firmware keeps a name, its own or a contact's, in 32 bytes, the last of them a NUL.
MAX_NAME_BYTES = 31
_NO_RADIO = "The companion radio isn’t connected."


class SendingRadio(Protocol):
    """What sending needs of the companion radio's connection."""

    def ready_radio(self) -> ReadyRadio | None:
        """The radio as it is now, or None while it isn't connected."""

    async def send(self, message: OutgoingMessage) -> None:
        """Have the radio send a message; raises a SendingError when it doesn't."""

    async def set_name(self, name: str) -> None:
        """Have the radio keep this as its name; raises a SendingError when it doesn't."""

    async def set_location(self, latitude: float, longitude: float) -> None:
        """Have the radio keep this as its location; raises a SendingError when it doesn't."""

    async def set_default_scope(self, scope: str) -> None:
        """Have the radio fall back on this scope, or with "" on none; raises a SendingError when it doesn't."""

    async def add_contact(self, contact: RadioContact) -> None:
        """Have the radio keep someone in its contacts; raises a SendingError when it doesn't."""

    async def send_advert(self) -> None:
        """Have the radio tell everyone in reach who it is; raises a SendingError when it doesn't."""


def _name_prefix_bytes(radio: ReadyRadio) -> int:
    """On a channel the radio puts its own name and ": " before the text."""
    return len(radio.name.encode()) + 2


def text_limit_bytes(radio: ReadyRadio, *, on_channel: bool) -> int:
    """The most bytes of text one message takes."""
    return max(0, MAX_MESSAGE_BYTES - (_name_prefix_bytes(radio) if on_channel else 0))


def _clean_name(name: str) -> str:
    """The name on one line, without what can't be shown; raises a SendingError when it doesn't fit the radio."""
    cleaned = " ".join(clean_text(name.encode("utf-8", errors="ignore")).split())
    if len(cleaned.encode()) > MAX_NAME_BYTES:
        raise SendingRefusedError(f"The name is too long: it can be {MAX_NAME_BYTES} bytes.")
    return cleaned


class MessageSender:
    """Sends through whichever companion radio is connected."""

    def __init__(
        self,
        login: SendingLogin,
        scopes: ChannelScopes,
        known_radios: KnownRadios,
        radio_changes: RadioChanges,
        store: MeshStore,
        reader: MeshReader,
        current_radio: Callable[[], SendingRadio | None],
        channel_label: Callable[[ChannelKey], str],
        choices_changed: Callable[[], Awaitable[None]],
        transmitted: Callable[[ReadyRadio, OutgoingMessage], Awaitable[None]],
        advertised: Callable[[ReadyRadio], None],
        find_node: Callable[[str], KnownNode | None],
    ) -> None:
        self.login = login
        self._scopes = scopes
        self._known_radios = known_radios
        self._radio_changes = radio_changes
        self._store = store
        self._reader = reader
        self._current_radio = current_radio
        self._channel_label = channel_label
        self._choices_changed = choices_changed
        self._transmitted = transmitted
        self._advertised = advertised
        self._find_node = find_node
        # When the radio last sent an advert from here, for this hour's airtime (Unix ms).
        self._adverts_sent_at_ms: list[int] = []
        # One at a time, so that two sent together can't both fit in the last of the hour's airtime.
        self._sending = asyncio.Lock()

    def ready_radio(self) -> ReadyRadio | None:
        """The connected radio, or None."""
        radio = self._current_radio()
        return radio.ready_radio() if radio is not None else None

    def channel_label(self, target: ChannelTarget) -> str:
        """What the channel is called here."""
        return self._channel_label(target.channel)

    def _labelled(self, target: ChannelTarget) -> ChannelKey:
        """The channel under the name it has here."""
        return ChannelKey(self.channel_label(target), target.channel.key)

    async def channel_scopes(self, radio: ReadyRadio) -> list[str]:
        """The scope of each of the radio's channels, in their order; "" is the radio's own setting."""
        return await self._scopes.scopes_of([self._labelled(target) for target in radio.channels])

    async def scope_names(self) -> list[str]:
        """Every scope a channel can use."""
        return await self._scopes.names()

    async def add_scope(self, token: str, name: str) -> None:
        """Add a scope for channels to use; raises a SendingError when it can't be added."""
        await self.login.require(token)
        await self._scopes.add(name)
        await self._choices_changed()

    async def remove_scope(self, token: str, name: str) -> None:
        """Remove a scope; raises a SendingError when it can't be, as while a channel on the radio uses it."""
        await self.login.require(token)
        radio = self.ready_radio()
        channels = [self._labelled(target) for target in radio.channels] if radio else []
        await self._scopes.remove(name, channels)
        await self._choices_changed()

    async def choose_scope(self, token: str, channel_index: int, channel_name: str, scope: str) -> None:
        """Limit a channel's messages to a scope in the list, or with "" leave them to the radio's own setting.

        Raises:
            SendingError: when the browser isn't signed in, or the channel or the scope is gone.
        """
        await self.login.require(token)
        radio = self.ready_radio()
        if radio is None:
            raise SendingRefusedError(_NO_RADIO)
        await self._scopes.choose(self._labelled(self._find_channel(radio, channel_index, channel_name)), scope)
        await self._choices_changed()

    async def known_radios(self) -> Sequence[MeshRadio]:
        """Every radio that has been connected, the latest first."""
        return await self._known_radios.all()

    async def forget_radio(self, token: str, public_key: str) -> None:
        """Take a radio off the list; raises a SendingError while it is connected, as it would only come back."""
        await self.login.require(token)
        radio = self.ready_radio()
        if radio is not None and radio.public_key == public_key:
            raise SendingRefusedError("That radio is connected. Remove it under Companion Radio first.")
        await self._known_radios.forget(public_key)
        await self._radio_changes.drop(public_key)
        await self._choices_changed()

    def _connection_to(self, public_key: str) -> SendingRadio:
        """The connection to this radio; raises a SendingError while it isn't the one connected."""
        connection = self._current_radio()
        radio = connection.ready_radio() if connection is not None else None
        if connection is None or radio is None or radio.public_key != public_key:
            raise SendingRefusedError("That radio isn’t connected.")
        return connection

    async def set_name(self, token: str, public_key: str, name: str) -> None:
        """Set one radio's own name.

        Raises:
            SendingError: when it can't be, as while that radio isn't the one connected.
        """
        await self.login.require(token)
        cleaned = _clean_name(name)
        if not cleaned:
            raise SendingRefusedError("Enter a name.")
        await self._connection_to(public_key).set_name(cleaned)

    async def set_location(self, token: str, public_key: str, location: tuple[float, float] | None) -> None:
        """Set one radio's own location, or with None remove it.

        Raises:
            SendingError: when it can't be, as while that radio isn't the one connected.
        """
        await self.login.require(token)
        connection = self._connection_to(public_key)
        # This choice is the newer one.
        await self._radio_changes.drop(public_key, LOCATION)
        # The firmware has no "none": it keeps 0,0 until a location is set.
        await connection.set_location(*(location or (0.0, 0.0)))

    async def set_default_scope(self, token: str, scope: str) -> None:
        """Set the scope the radio falls back on, or with "" remove it; raises a SendingError when it can't be."""
        await self.login.require(token)
        name = clean_default_scope(scope)
        connection = self._current_radio()
        radio = connection.ready_radio() if connection is not None else None
        if connection is None or radio is None:
            raise SendingRefusedError(_NO_RADIO)
        await self._radio_changes.drop(radio.public_key, DEFAULT_SCOPE)
        await connection.set_default_scope(name)

    async def add_contact(self, token: str, public_key: str, name: str) -> None:
        """Add someone to the radio's contacts by their key, heard or not, so that it can read what they send.

        ``name`` may be "": their own next advert gives it. Someone already there is left as they are.

        Raises:
            SendingError: when they can't be added, as when the key is known to be a repeater's.
        """
        await self.login.require(token)
        cleaned = _clean_name(name)
        connection = self._current_radio()
        radio = connection.ready_radio() if connection is not None else None
        if connection is None or radio is None:
            raise SendingRefusedError(_NO_RADIO)
        if public_key == radio.public_key:
            raise SendingRefusedError("That is this radio’s own key.")
        if any(contact.public_key == public_key for contact in radio.contacts):
            return
        node = self._find_node(public_key)
        if node is not None and node.role != NodeRole.COMPANION.name.lower():
            raise SendingRefusedError("That key belongs to a node that can’t be written to, such as a repeater.")
        await connection.add_contact(RadioContact(public_key, cleaned or (node.name if node else None)))

    async def send_advert(self, token: str) -> None:
        """Have the radio tell everyone in reach who it is. Only those who have heard that can write to it.

        Raises:
            SendingError: when the advert isn't sent, or may not have been; its text says why.
        """
        await self.login.require(token)
        async with self._sending:
            connection = self._current_radio()
            radio = connection.ready_radio() if connection is not None else None
            if connection is None or radio is None:
                raise SendingRefusedError(_NO_RADIO)
            now_ms = int(time.time() * 1000)
            wait_s = math.ceil(max(self._adverts_sent_at_ms, default=0) / 1000 + ADVERT_INTERVAL_S - now_ms / 1000)
            if wait_s > 0:
                raise SendingLimitedError(f"An advert was just sent. {_try_again_in(wait_s)}", wait_s)
            await self._check_airtime(radio, MAX_MESSAGE_BYTES)
            try:
                await connection.send_advert()
            except OutcomeUnknownError:
                self._adverts_sent_at_ms.append(now_ms)
                raise
            self._adverts_sent_at_ms.append(now_ms)
            self._advertised(radio)

    async def send(
        self,
        token: str,
        text: str,
        *,
        channel_index: int | None = None,
        channel_name: str | None = None,
        contact_key: str | None = None,
    ) -> MeshMessage:
        """Send ``text`` on a channel (its index and name) or to a contact (its key), and return the record of it.

        ``token`` is the sending browser's, from :class:`SendingLogin`.

        Raises:
            SendingError: when it isn't sent, or may not have been; its text says why.
        """
        await self.login.require(token)
        async with self._sending:
            connection = self._current_radio()
            radio = connection.ready_radio() if connection is not None else None
            if connection is None or radio is None:
                raise SendingRefusedError(_NO_RADIO)
            target = self._find_target(radio, channel_index, channel_name, contact_key)
            text = self._checked_text(radio, target, text)
            name_bytes = _name_prefix_bytes(radio) if isinstance(target, ChannelTarget) else 0
            await self._check_airtime(radio, len(text.encode()) + name_bytes)
            scope = (
                (await self._scopes.scopes_of([self._labelled(target)]))[0] if isinstance(target, ChannelTarget) else ""
            )
            sent_at_ms = int(time.time() * 1000)
            record = await self._store.add_outgoing(self._readable(radio, target, text, sent_at_ms // 1000), sent_at_ms)
            message = OutgoingMessage(record.id, target, text, record.sender_timestamp, scope)
            try:
                await connection.send(message)
            except OutcomeUnknownError:
                await self._store.settle_outgoing(record.id, "unknown")
                raise
            except SendingError:
                await self._store.settle_outgoing(record.id, "failed")
                raise
            settled = await self._store.settle_outgoing(record.id, "sent") or record
            try:
                await self._transmitted(radio, message)
            except Exception:
                # It is on its way whether or not it can be shown.
                logger.exception("MeshCore: could not show a transmitted message")
            return settled

    def _find_target(
        self, radio: ReadyRadio, channel_index: int | None, channel_name: str | None, contact_key: str | None
    ) -> ChannelTarget | RadioContact:
        """Whom the message is for."""
        if contact_key is not None:
            contact = next((contact for contact in radio.contacts if contact.public_key == contact_key), None)
            return contact or self._find_person(radio, contact_key)
        return self._find_channel(radio, channel_index, channel_name)

    def _find_person(self, radio: ReadyRadio, public_key: str) -> RadioContact:
        """Someone who has announced themselves but isn't in the radio's contacts yet. The radio adds them to send."""
        node = self._find_node(public_key)
        if node is None or node.role != NodeRole.COMPANION.name.lower() or public_key == radio.public_key:
            raise SendingRefusedError("That node isn’t someone the companion radio can write to.")
        return RadioContact(public_key, node.name)

    def _find_channel(self, radio: ReadyRadio, channel_index: int | None, channel_name: str | None) -> ChannelTarget:
        """The channel in that place, which must still have the name the operator saw there."""
        for target in radio.channels:
            if target.index == channel_index and self.channel_label(target) == channel_name:
                return target
        raise SendingRefusedError("That channel isn’t on the companion radio any more.")

    @staticmethod
    def _checked_text(radio: ReadyRadio, target: ChannelTarget | RadioContact, text: str) -> str:
        cleaned = clean_text(text.encode("utf-8", errors="ignore"))
        if not cleaned:
            raise SendingRefusedError("Write a message first.")
        limit = text_limit_bytes(radio, on_channel=isinstance(target, ChannelTarget))
        if len(cleaned.encode()) > limit:
            raise SendingRefusedError(f"The message is too long: it can be {limit} bytes.")
        return cleaned

    async def _check_airtime(self, radio: ReadyRadio, text_bytes: int) -> None:
        """Refuse a message, or an advert, that would take this hour's over what the band allows."""
        now_ms = int(time.time() * 1000)
        sent = await self._reader.sent_since(now_ms - HOUR_S * 1000)
        self._adverts_sent_at_ms = [at_ms for at_ms in self._adverts_sent_at_ms if at_ms > now_ms - HOUR_S * 1000]
        # An advert is about as long as the longest message.
        used = sorted(
            [(message.recorded_at_ms, _airtime_of(message, radio.settings)) for message in sent]
            + [(at_ms, message_airtime_s(MAX_MESSAGE_BYTES, radio.settings)) for at_ms in self._adverts_sent_at_ms]
        )
        over_s = (
            sum(airtime_s for _, airtime_s in used)
            + message_airtime_s(text_bytes, radio.settings)
            - hourly_allowance_s(radio.settings)
        )
        if over_s <= 0:
            return
        # It fits once enough of the oldest are more than an hour old.
        wait_ms = HOUR_S * 1000
        for sent_at_ms, airtime_s in used:
            over_s -= airtime_s
            if over_s <= 0:
                wait_ms = sent_at_ms + HOUR_S * 1000 - now_ms
                break
        wait_s = max(1, math.ceil(wait_ms / 1000))
        raise SendingLimitedError(f"This hour’s transmitting time is used up. {_try_again_in(wait_s)}", wait_s)

    def _readable(
        self, radio: ReadyRadio, target: ChannelTarget | RadioContact, text: str, timestamp: int
    ) -> ReadableMessage:
        """The message as it is stored: a channel one exactly as it will read if a repeater passes it back to us."""
        name = clean_text(radio.name.encode())
        if isinstance(target, RadioContact):
            return ReadableMessage(text, timestamp, sender_name=name or None, peer_public_key=target.public_key)
        sender_name, channel_text = split_sender(f"{name}: {text}")
        return ReadableMessage(channel_text, timestamp, sender_name, channel_name=self.channel_label(target))


def _try_again_in(wait_s: int) -> str:
    minutes = math.ceil(wait_s / 60)
    return f"Try again in {minutes} minute{'' if minutes == 1 else 's'}."


def _airtime_of(message: MeshMessage, settings: RadioSettings) -> float:
    sender_bytes = len((message.sender_name or "").encode()) + 2 if message.channel_name is not None else 0
    return message_airtime_s(len(message.text.encode()) + sender_bytes, settings)
