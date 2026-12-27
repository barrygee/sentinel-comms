"""The packet the radio makes of a channel message it is given.

A radio never reports the packets it transmits, only those it hears. A channel
message's packet follows from its text, time and key alone, so it is made here
again, to be shown as soon as it is sent and recognised when a repeater passes
it on. A direct message is encrypted with the radio's private key, which never
leaves the radio, so its packet can't be known.
"""

from __future__ import annotations

import hashlib
import hmac

from sentinel_meshcore.packet.channels import ChannelKey, seal_channel_message
from sentinel_meshcore.packet.kinds import PayloadType, RouteType
from sentinel_meshcore.sending.outgoing import OutgoingMessage, ReadyRadio
from sentinel_meshcore.sending.scopes import scope_key

# The transport codes no scope may have; the firmware moves one that comes out so by one.
_RESERVED_LOW_CODE = 0x0000
_RESERVED_HIGH_CODE = 0xFFFF


def _transport_code(scope: str, payload: bytes) -> int:
    """How a packet shows repeaters its scope."""
    signed = bytes([PayloadType.GRP_TXT]) + payload
    code = int.from_bytes(hmac.new(scope_key(scope), signed, hashlib.sha256).digest()[:2], "little")
    if code == _RESERVED_LOW_CODE:
        return code + 1
    return code - 1 if code == _RESERVED_HIGH_CODE else code


def channel_packet(radio: ReadyRadio, channel: ChannelKey, message: OutgoingMessage) -> bytes:
    """The packet as it leaves ``radio``, before any repeater has added itself to its path."""
    payload = seal_channel_message(channel, message.timestamp, f"{radio.name}: {message.text}")
    scope = message.scope or radio.default_scope or ""
    route_type = RouteType.TRANSPORT_FLOOD if scope else RouteType.FLOOD
    header = bytes([PayloadType.GRP_TXT << 2 | route_type])
    # The second code is for a sender's home region, which the firmware doesn't use yet.
    transport_codes = _transport_code(scope, payload).to_bytes(2, "little") + bytes(2) if scope else b""
    empty_path = bytes(1)
    return header + transport_codes + empty_path + payload
