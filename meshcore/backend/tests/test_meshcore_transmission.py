"""Showing what the operator's own radio sends (``sending.transmission``, the container's announcement of it).

What matters: the packet made here is the one the radio sends, so a repeater's
echo is recognised as the same packet; its sender is certain; and sending never
fails because showing it did.
"""

from __future__ import annotations

import dataclasses
import hashlib
import hmac
import json
import time

import httpx
import meshcore_packets as build
import pytest
from fastapi import FastAPI

from sentinel_meshcore.api.router import create_meshcore_router
from sentinel_meshcore.config import MeshcoreConfig
from sentinel_meshcore.container import MeshcoreContainer
from sentinel_meshcore.observation import PacketObservation
from sentinel_meshcore.packet.channels import ChannelKey
from sentinel_meshcore.packet.envelope import parse_envelope
from sentinel_meshcore.packet.kinds import RouteType
from sentinel_meshcore.reported_node import ReportedNode
from sentinel_meshcore.sending.airtime import RadioSettings
from sentinel_meshcore.sending.outgoing import (
    ChannelTarget,
    OutcomeUnknownError,
    OutgoingMessage,
    RadioContact,
    RadioRefusedError,
    ReadyRadio,
)
from sentinel_meshcore.sending.scopes import scope_key
from sentinel_meshcore.sending.transmission import channel_packet
from sentinel_meshcore.sources.supervisor import SourceSupervisor
from sentinel_meshcore.store.engine import create_mesh_engine

RADIO_KEY, REPEATER_KEY = "ab" * 32, "98bed7" + "11" * 29
ALICE = RadioContact("cc" * 32, "Alice")
CHANNEL = ChannelTarget(1, ChannelKey("#test", build.OPERATOR_KEY))
RADIO = ReadyRadio(RADIO_KEY, "Base", RadioSettings(869.618, 62.5, 8, 8), (CHANNEL,), (ALICE,))
SENT_AT = 1_700_000_000


def message(text: str = "hello", scope: str = "", timestamp: int = SENT_AT) -> OutgoingMessage:
    return OutgoingMessage(1, CHANNEL, text, timestamp, scope)


def code_for(scope: str, payload: bytes) -> int:
    """The transport code by the protocol's rule: an HMAC of the packet's type and payload."""
    digest = hmac.new(scope_key(scope), bytes([build.GRP_TXT]) + payload, hashlib.sha256).digest()
    return int.from_bytes(digest[:2], "little")


class TestChannelPacket:
    # Around the edges of the cipher's 16-byte blocks: 5 bytes of header and "Base: " come first.
    @pytest.mark.parametrize("text", ["h", "12345", "123456", "Grüße 👋"])
    def test_is_the_packet_the_radio_sends(self, text):
        payload = build.channel_text(f"Base: {text}", SENT_AT, key=build.OPERATOR_KEY)
        expected = build.packet(build.GRP_TXT, payload)
        assert channel_packet(RADIO, CHANNEL.channel, message(text)) == expected

    @pytest.mark.parametrize(
        ("chosen", "default", "used"), [("north", None, "north"), ("", "home", "home"), ("north", "home", "north")]
    )
    def test_carries_its_scope_or_else_the_radios_own(self, chosen, default, used):
        radio = dataclasses.replace(RADIO, default_scope=default)
        envelope = parse_envelope(channel_packet(radio, CHANNEL.channel, message(scope=chosen)))
        assert envelope.route_type is RouteType.TRANSPORT_FLOOD
        assert envelope.transport_codes == (code_for(used, envelope.payload), 0)
        assert envelope.hops == ()

    @pytest.mark.parametrize(("reserved", "used"), [(0x0000, 0x0001), (0xFFFF, 0xFFFE)])
    def test_never_uses_a_reserved_code(self, reserved, used):
        def packet_at(timestamp: int):
            return parse_envelope(channel_packet(RADIO, CHANNEL.channel, message(scope="north", timestamp=timestamp)))

        # About one packet in 65,536 comes out so; the search is the same every time.
        envelope = next(
            envelope for envelope in map(packet_at, range(1_000_000)) if code_for("north", envelope.payload) == reserved
        )
        assert envelope.transport_codes == (used, 0)


class PretendConnection:
    """A companion connection that agrees to everything, unless told to fail."""

    failure: Exception | None = None
    adverts_asked_for = 0

    def ready_radio(self) -> ReadyRadio:
        return RADIO

    async def send(self, _message) -> None:
        if self.failure is not None:
            raise self.failure

    async def send_advert(self) -> None:
        self.adverts_asked_for += 1
        if self.failure is not None:
            raise self.failure


@pytest.fixture()
def connection():
    return PretendConnection()


@pytest.fixture()
async def container(tmp_path, connection, monkeypatch):
    engine = create_mesh_engine(tmp_path / "mesh.db")
    config = MeshcoreConfig.model_validate({"companion": {"transport": "tcp", "tcpHost": "radio.lan"}})
    container = MeshcoreContainer(engine, config)
    await container.create_tables()
    monkeypatch.setattr(container.sender, "_current_radio", lambda: connection)
    monkeypatch.setattr(SourceSupervisor, "source_for", lambda _self, _config: None)
    container.learn_channels([CHANNEL.channel])
    now_ms = int(time.time() * 1000)
    await container.learn_nodes(
        [
            ReportedNode(key, name, role, latitude, -1.0, 0, now_ms)
            for key, name, role, latitude in (
                (RADIO_KEY, "Base", "companion", 54.0),
                (REPEATER_KEY, "Hill", "repeater", 54.2),
            )
        ]
    )
    yield container
    await engine.dispose()


@pytest.fixture()
async def client(container):
    app = FastAPI()
    app.include_router(create_meshcore_router(container))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://sentinel") as client:
        login = {"username": "barney", "newPassword": "long enough"}
        assert (await client.put("/sending/login", json=login)).status_code == 204
        yield client


async def send_on_channel(client) -> httpx.Response:
    return await client.post("/messages", json={"text": "hello", "channelIndex": 1, "channelName": "#test"})


async def packets(client, **filters) -> list[dict]:
    return (await client.get("/packets", params=filters)).json()["packets"]


def stops_of(packet: dict) -> list[tuple]:
    return [(stop["kind"], stop["name"], stop["ambiguous"]) for stop in packet["hearing"]["route"]["stops"]]


async def echo(container, packet: dict) -> None:
    """The repeater passes the packet on, and the radio hears it."""
    payload = parse_envelope(bytes.fromhex(packet["hearing"]["rawHex"])).payload
    raw = build.packet(build.GRP_TXT, payload, path=bytes.fromhex("98bed7"), hash_size=3)
    heard_at_ms = packet["hearing"]["receivedAt"] + 2_000
    await container.ingest(PacketObservation("companion", RADIO_KEY, heard_at_ms, raw, 5.0, -80))


class TestShowingATransmission:
    async def test_a_channel_message_is_logged_as_sent_and_heard_by_nobody_yet(self, client):
        answer = await send_on_channel(client)
        assert answer.status_code == 200
        assert answer.json()["passedOn"] is False
        [packet] = await packets(client)
        assert stops_of(packet) == [("sender", "Base", False)]
        assert packet["observationCount"] == 0
        assert packet["message"]["text"] == "hello"
        [stored] = (await client.get("/messages")).json()["messages"]
        assert (stored["direction"], stored["status"], stored["packetHash"]) == ("out", "sent", packet["hash"])
        assert stored["passedOn"] is False

    async def test_a_repeaters_echo_is_the_same_packet_with_a_certain_path(self, client, container):
        await send_on_channel(client)
        [sent] = await packets(client)
        await echo(container, sent)
        [heard] = await packets(client)
        assert heard["hash"] == sent["hash"]
        assert heard["observationCount"] == 1
        # The hearing with a path is listed, though the sending came first.
        assert stops_of(heard) == [("sender", "Base", False), ("hop", "Hill", False), ("observer", "Base", False)]
        [stored] = (await client.get("/messages")).json()["messages"]
        assert stored["passedOn"] is True
        links = (await client.get("/links")).json()["links"]
        assert {(link["fromPublicKey"], link["toPublicKey"]) for link in links} == {
            (RADIO_KEY, REPEATER_KEY),
            (REPEATER_KEY, RADIO_KEY),
        }

    async def test_is_found_by_its_senders_key(self, client):
        await send_on_channel(client)
        assert len(await packets(client, sender=RADIO_KEY)) == 1
        assert await packets(client, sender=REPEATER_KEY) == []

    @pytest.mark.parametrize(
        ("target", "expected"),
        [
            ({"channelIndex": 1, "channelName": "#test"}, ["transmission", "packet"]),
            # The packet of a direct message can't be known.
            ({"contactKey": ALICE.public_key}, ["transmission"]),
        ],
    )
    async def test_open_maps_are_told_at_once(self, client, container, monkeypatch, target, expected):
        told = []
        monkeypatch.setattr(type(container.live), "has_listeners", True)
        monkeypatch.setattr(container.live, "send", lambda name, text: told.append((name, json.loads(text))))
        assert (await client.post("/messages", json={"text": "hello", **target})).status_code == 200
        assert [name for name, _ in told] == expected
        packet_type = "grp_txt" if "channelIndex" in target else "txt_msg"
        assert told[0][1] == {"publicKey": RADIO_KEY, "type": packet_type}

    async def test_a_message_the_radio_refused_is_not_shown(self, client, connection):
        connection.failure = RadioRefusedError("no")
        assert (await send_on_channel(client)).status_code >= 400
        assert await packets(client) == []

    async def test_a_message_that_cannot_be_shown_was_still_sent(self, client, container, monkeypatch, caplog):
        async def fail(_observation):
            raise RuntimeError("database is locked")

        monkeypatch.setattr(container, "ingest", fail)
        answer = await send_on_channel(client)
        assert (answer.status_code, answer.json()["status"]) == (200, "sent")
        assert "could not show a transmitted message" in caplog.text


class TestShowingAnAdvert:
    @pytest.fixture()
    def told(self, container, monkeypatch) -> list[tuple[str, dict]]:
        """What the one open map is told."""
        told: list[tuple[str, dict]] = []
        monkeypatch.setattr(type(container.live), "has_listeners", True)
        monkeypatch.setattr(container.live, "send", lambda name, text: told.append((name, json.loads(text))))
        return told

    async def test_open_maps_are_told_once_that_the_radio_sent_it(self, client, connection, told):
        assert (await client.post("/sending/announcement")).status_code == 204
        assert connection.adverts_asked_for == 1
        assert told == [("transmission", {"publicKey": RADIO_KEY, "type": "advert"})]
        # The radio makes the packet, so what was in it isn't known here.
        assert await packets(client) == []

    @pytest.mark.parametrize(
        ("failure", "status"), [(RadioRefusedError("no"), 502), (OutcomeUnknownError("no answer"), 504)]
    )
    async def test_one_that_may_not_have_been_sent_is_not_shown(self, client, connection, told, failure, status):
        connection.failure = failure
        assert (await client.post("/sending/announcement")).status_code == status
        assert connection.adverts_asked_for == 1
        assert told == []

    async def test_one_too_soon_after_the_last_is_not_shown(self, client, connection, told):
        assert (await client.post("/sending/announcement")).status_code == 204
        assert (await client.post("/sending/announcement")).status_code == 429
        assert connection.adverts_asked_for == 1
        assert len(told) == 1

    async def test_is_sent_with_no_map_open_to_show_it(self, client, container, connection, monkeypatch):
        prepared = []
        monkeypatch.setattr(container.live, "send", lambda *event: prepared.append(event))
        assert not container.live.has_listeners
        assert (await client.post("/sending/announcement")).status_code == 204
        assert connection.adverts_asked_for == 1
        assert prepared == []
