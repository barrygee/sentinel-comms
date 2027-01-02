"""A message on its way out, and the ways it can fail to go."""

from __future__ import annotations

from dataclasses import dataclass, field

from sentinel_meshcore.packet.channels import ChannelKey
from sentinel_meshcore.sending.airtime import RadioSettings


@dataclass(frozen=True)
class ChannelTarget:
    """One of the radio's channels, by its place on the radio and its key, so a changed slot is noticed."""

    index: int
    channel: ChannelKey


@dataclass(frozen=True)
class RadioContact:
    """Someone who can be written to: in the radio's contact list, or to be added to it on sending."""

    public_key: str
    name: str | None
    # What else the radio knows of them. It changes as they are heard, and they stay the same contact.
    # Their last advert, in Unix seconds by their own clock, or None before the first.
    last_advert_s: int | None = field(default=None, compare=False)
    # Latitude and longitude, or None when they don't say.
    position: tuple[float, float] | None = field(default=None, compare=False)
    # The start of each repeater's key on the way to them, or None while the radio knows no way.
    route: tuple[str, ...] | None = field(default=None, compare=False)


@dataclass(frozen=True)
class OutgoingMessage:
    """What the radio is asked to send."""

    # The stored message's id, for reporting its delivery.
    message_id: int
    target: ChannelTarget | RadioContact
    text: str
    # Unix seconds.
    timestamp: int
    # The scope that may pass it on, or "" for the radio's own setting.
    scope: str = ""


@dataclass(frozen=True)
class ReadyRadio:
    """A connected radio: who it is, how it transmits, and whom it can write to."""

    public_key: str
    name: str
    settings: RadioSettings
    channels: tuple[ChannelTarget, ...]
    contacts: tuple[RadioContact, ...]
    # The scope it limits its own sending to, "" for none, or None when it can't say: older firmware has no such setting.
    default_scope: str | None = None


class SendingError(Exception):
    """The message wasn't sent; the text says why, for the operator."""


class SendingRefusedError(SendingError):
    """Sending isn't possible as things are: it is off, there is no radio, or the target is gone."""


class WrongLoginError(SendingError):
    """The username or password is wrong, or this browser hasn't signed in."""


class SendingLimitedError(SendingError):
    """Too many wrong logins, or the hour's airtime is used up."""

    def __init__(self, message: str, retry_after_s: int) -> None:
        super().__init__(message)
        self.retry_after_s = retry_after_s


class RadioRefusedError(SendingError):
    """The radio said no, or was gone before it was asked."""


class OutcomeUnknownError(SendingError):
    """The radio was asked and never answered, so it may have sent the message."""
