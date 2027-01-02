"""A pretend MeshCore companion radio on a local TCP port, speaking the firmware's own frames.

The real ``meshcore`` library connects to it, so these tests cover what Sentinel
makes of a radio's answers rather than of a stand-in for the library.
"""

from __future__ import annotations

import asyncio
import struct
from collections.abc import Callable

OWN_KEY = "aa" * 32
CONTACT_KEY = "bb" * 32
CHANNEL_SECRET = bytes(range(16))

APP_START, GET_CONTACTS, GET_MESSAGE, DEVICE_QUERY, GET_CHANNEL = 0x01, 0x04, 0x0A, 0x16, 0x1F
SEND_DIRECT, SEND_CHANNEL, RESET_PATH = 0x02, 0x03, 0x0D
SEND_ADVERT, ADD_CONTACT, REMOVE_CONTACT, GET_CONTACT = 0x07, 0x09, 0x0F, 0x1E
SET_NAME, SET_LOCATION, SET_SCOPE, SET_DEFAULT_SCOPE, GET_DEFAULT_SCOPE = 0x08, 0x0E, 0x36, 0x3F, 0x40
GET_BATTERY, GET_STATS = 0x14, 0x38
OK = b"\x00"
ERROR = b"\x01\x02"
NO_MORE_MESSAGES = b"\x0a"
MESSAGES_WAITING = b"\x83"


def _text(value: str, size: int) -> bytes:
    return value.encode().ljust(size, b"\0")


def _coordinates(latitude: float, longitude: float) -> bytes:
    return struct.pack("<ii", round(latitude * 1e6), round(longitude * 1e6))


def contact_frame(
    key: str = CONTACT_KEY,
    name: str = "Hill",
    node_type: int = 2,
    last_advert: int = 1_000,
    position: tuple[float, float] = (56.0, -3.4),
    path_length: int = 255,
    path: bytes = b"",
) -> bytes:
    """One entry of the radio's contact list.

    ``path_length`` is the number of repeaters on the way to them, with one less than the bytes each
    takes in its top two bits, or 255 while no way is known.
    """
    return (
        b"\x03"
        + bytes.fromhex(key)
        + bytes([node_type, 0, path_length])
        + path.ljust(64, b"\0")
        + _text(name, 32)
        + struct.pack("<I", last_advert)
        + _coordinates(*position)
        + struct.pack("<I", 1_700_000_000)
    )


def direct_message_frame(
    text: str, text_type: int = 0, signature: bytes = b"", key: str = CONTACT_KEY, path_length: int = 255
) -> bytes:
    """A message sent to the radio itself, or posted in a room it is in (type 2), heard at SNR 6.25 dB.

    ``path_length`` is the packet's own path length byte, or 255 for one that came by a set route.
    """
    head = b"\x10" + bytes([25, 0, 0]) + bytes.fromhex(key)[:6] + bytes([path_length, text_type])
    return head + struct.pack("<I", 1_700_000_000) + signature + text.encode()


def channel_message_frame(text: str, channel_index: int = 1) -> bytes:
    """A message on one of the radio's channels."""
    return b"\x11" + bytes([20, 0, 0, channel_index, 1, 0]) + struct.pack("<I", 1_700_000_000) + text.encode()


def default_scope_frame(name: str = "") -> bytes:
    """The scope the radio falls back on; it answers with the bare code when it has none."""
    return b"\x1c" + (_text(name, 31) + bytes(16) if name else b"")


def taken_frame(confirmation: bytes = b"\x01\x02\x03\x04") -> bytes:
    """The radio took a direct message, and expects this code when it arrives."""
    return b"\x06\x00" + confirmation + struct.pack("<I", 4_000)


def delivered_frame(confirmation: bytes = b"\x01\x02\x03\x04") -> bytes:
    """The other node confirmed a direct message."""
    return b"\x82" + confirmation + struct.pack("<I", 900)


def battery_frame(millivolts: int, storage: tuple[int, int] | None = None) -> bytes:
    """The battery's voltage and, on boards that say, the storage used and in all, in kB."""
    return b"\x0c" + struct.pack("<H", millivolts) + (struct.pack("<II", *storage) if storage else b"")


def stats_frame(command: bytes, uptime_s: int, noise_floor_dbm: int) -> bytes:
    """The statistics asked for: of the board (0) or of its reception (1)."""
    if command[1] == 0:
        return b"\x18\x00" + struct.pack("<HIHB", 4_000, uptime_s, 0, 0)
    return b"\x18\x01" + struct.pack("<hbbII", noise_floor_dbm, -90, 20, 5, 6)


def advert_notice_frame(key: str) -> bytes:
    """The radio heard an advert from this node."""
    return b"\x80" + bytes.fromhex(key)


class PretendRadio:
    """Answers what it is asked, and pushes what a test tells it to."""

    def __init__(self) -> None:
        self.commands: list[bytes] = []
        self.connections = 0
        self.silent = False
        self.latitude = 55.95
        self.contacts: list[bytes] | None = [contact_frame()]
        # Index to (name, secret); None in place of the answer refuses it.
        self.channels: dict[int, tuple[str, bytes] | None] = {1: ("#test", CHANNEL_SECRET)}
        self.max_channels: int | None = 4
        self.waiting: list[bytes] = []
        # Commands answered in some other way, by code.
        self.answers: dict[int, Callable[[bytes], list[bytes]]] = {}
        self._writer: asyncio.StreamWriter | None = None
        self._server: asyncio.Server | None = None

    async def start(self) -> int:
        """Listen on a free local port, and return it."""
        self._server = await asyncio.start_server(self._serve, "127.0.0.1", 0)
        return self._server.sockets[0].getsockname()[1]

    async def stop(self) -> None:
        self.drop()
        if self._server is not None:
            self._server.close()

    def drop(self) -> None:
        """Close the connection, as a radio going out of range does."""
        if self._writer is not None:
            self._writer.close()

    def push(self, frame: bytes) -> None:
        """Send a frame now."""
        assert self._writer is not None
        self._writer.write(b"\x3e" + len(frame).to_bytes(2, "little") + frame)

    def hear(self, raw_packet: bytes) -> None:
        """Report a packet heard on the air, at SNR 6.25 dB and RSSI -91 dBm."""
        self.push(b"\x88" + struct.pack("bb", 25, -91) + raw_packet)

    async def _serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self._writer = writer
        self.connections += 1
        try:
            while True:
                head = await reader.readexactly(3)
                command = await reader.readexactly(int.from_bytes(head[1:], "little"))
                self.commands.append(command)
                if not self.silent:
                    for frame in self._answer(command):
                        self.push(frame)
        except (asyncio.IncompleteReadError, ConnectionError):
            writer.close()

    def _answer(self, command: bytes) -> list[bytes]:
        code = command[0]
        if code in self.answers:
            return self.answers[code](command)
        if code == APP_START:
            radio_settings = bytes(4) + struct.pack("<II", 869_525, 250_000) + bytes([11, 5])
            identity = bytes([1, 22, 22]) + bytes.fromhex(OWN_KEY) + _coordinates(self.latitude, -3.19)
            return [b"\x05" + identity + radio_settings + b"Base"]
        if code == DEVICE_QUERY:
            if self.max_channels is None:
                return [ERROR]
            build = _text("1 Jan 2026", 12) + _text("Heltec T096", 40) + _text("v1.12", 20)
            return [b"\x0d" + bytes([8, 175, self.max_channels]) + struct.pack("<I", 123456) + build]
        if code == GET_CONTACTS:
            if self.contacts is None:
                return [ERROR]
            count = struct.pack("<I", len(self.contacts))
            return [b"\x02" + count, *self.contacts, b"\x04" + struct.pack("<I", 1_700_000_000)]
        if code == GET_CHANNEL:
            channel = self.channels.get(command[1], ("", bytes(16)))
            if channel is None:
                return [ERROR]
            name, secret = channel
            return [b"\x12" + command[1:2] + _text(name, 32) + secret]
        if code == GET_MESSAGE:
            return [self.waiting.pop(0) if self.waiting else NO_MORE_MESSAGES]
        return [ERROR]
