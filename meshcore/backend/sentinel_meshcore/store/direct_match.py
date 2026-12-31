"""Tells which packet a direct message was in, from what can be seen of it without its key.

The packet names both nodes only by their key's first byte, which others share. But a companion
radio says how the packet a message was in reached it, and the length of an encrypted body
follows from that of its text.
"""

from __future__ import annotations

from dataclasses import dataclass

from sentinel_meshcore.packet.envelope import parse_envelope
from sentinel_meshcore.packet.kinds import RouteType

# Ahead of the encrypted body: a byte for each node, then a 2-byte checksum.
_CLEAR_BYTES = 4
_CIPHER_BLOCK_BYTES = 16
# Ahead of the text in the body: the time, and the kind of text with the attempt number.
_TEXT_HEADER_BYTES = 5
# A room's post has the start of its author's key there too.
_ROOM_AUTHOR_BYTES = 4
# After the text, from the fifth attempt on: a zero and the whole attempt number.
_LATE_ATTEMPT_BYTES = 2
# The companion radio cuts off a text that doesn't fit its answer: 172 bytes in older firmware,
# of which 16 aren't text. A character of up to 4 bytes can be lost with the cut.
_LONGEST_WHOLE_TEXT_BYTES = 172 - 16 - _ROOM_AUTHOR_BYTES - 4

_FLOODED = (RouteType.FLOOD, RouteType.TRANSPORT_FLOOD)


@dataclass(frozen=True)
class MessageArrival:
    """What a companion radio says of the packet it read a direct message from."""

    # The text as the radio gave it, in UTF-8.
    text_bytes: int
    # The hops a flooded packet had taken, or None for one sent along a set route.
    hop_count: int | None
    # Of the packet's last hop; older firmware doesn't tell.
    snr: float | None = None
    is_room_post: bool = False


def _body_sizes(text_bytes: int, is_room_post: bool) -> set[int]:
    """The sizes the encrypted body of such a text can have: whole cipher blocks."""
    plain_bytes = _TEXT_HEADER_BYTES + (_ROOM_AUTHOR_BYTES if is_room_post else 0) + text_bytes
    return {
        -(-size // _CIPHER_BLOCK_BYTES) * _CIPHER_BLOCK_BYTES
        for size in (plain_bytes, plain_bytes + _LATE_ATTEMPT_BYTES)
    }


def is_packet_of_arrival(raw: bytes, snr: float | None, arrival: MessageArrival) -> bool:
    """Whether a message that arrived so can have been in this packet, heard at this SNR."""
    envelope = parse_envelope(raw)
    hop_count = len(envelope.hops) if envelope.route_type in _FLOODED else None
    if hop_count != arrival.hop_count:
        return False
    if arrival.snr is not None and arrival.snr != snr:
        return False
    body_bytes = len(envelope.payload) - _CLEAR_BYTES
    sizes = _body_sizes(arrival.text_bytes, arrival.is_room_post)
    is_cut_off = arrival.text_bytes > _LONGEST_WHOLE_TEXT_BYTES
    return body_bytes in sizes or (is_cut_off and body_bytes > min(sizes))


def is_packet_passed_on(raw: bytes, text: str) -> bool:
    """Whether this packet, heard by the radio that sent ``text``, can be a repeater passing it on."""
    envelope = parse_envelope(raw)
    if envelope.route_type in _FLOODED and not envelope.hops:
        # Straight from its sender, so that is another node with the same first byte.
        return False
    return len(envelope.payload) - _CLEAR_BYTES in _body_sizes(len(text.encode()), is_room_post=False)
