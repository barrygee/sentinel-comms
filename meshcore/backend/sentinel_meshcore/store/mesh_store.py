"""Files what the sources hear: packets, who heard them, nodes, channels and messages."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Iterable, Sequence
from dataclasses import asdict, dataclass, field

from sqlalchemy import Connection, delete, func, inspect, or_, select, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from sentinel_meshcore.config import COMPANION_SOURCE_ID
from sentinel_meshcore.observation import PacketObservation
from sentinel_meshcore.packet.advert import AdvertPayload
from sentinel_meshcore.packet.channels import ChannelMessage, ChannelPayload
from sentinel_meshcore.packet.decoder import DecodedPacket, Payload
from sentinel_meshcore.packet.kinds import PayloadType
from sentinel_meshcore.packet.payloads import AnonymousRequestPayload, DirectPayload
from sentinel_meshcore.reported_node import ReportedNode
from sentinel_meshcore.sending.airtime import HOUR_S
from sentinel_meshcore.store.direct_match import MessageArrival, is_packet_of_arrival, is_packet_passed_on
from sentinel_meshcore.store.tables import (
    MeshBase,
    MeshChannel,
    MeshLink,
    MeshMessage,
    MeshNode,
    MeshObservation,
    MeshPacket,
)

# Far above a busy regional mesh, so these only guard the disk against a flood.
MAX_PACKETS = 200_000
MAX_NODES = 20_000
MAX_LINKS = 100_000
# Repeaters advert only every several hours, some once a day or less. Forgetting them
# with the packets would empty the map and leave paths without names.
NODE_RETENTION_MS = 14 * 24 * 60 * 60 * 1000
_PUBLIC_KEY_DIGITS = 64
# How much of the sender's key the radio gives with a direct message.
RADIO_KEY_PREFIX_DIGITS = 12
# A direct message and the packet it came or went in are recorded this close together: the
# radio hands one over right after hearing it, and a repeater passes one on within seconds.
_DIRECT_PACKET_WINDOW_MS = 30_000


@dataclass(frozen=True)
class ReadableMessage:
    """A message to store that came decoded, without its packet."""

    text: str
    sender_timestamp: int
    sender_name: str | None
    channel_name: str | None = None
    peer_public_key: str | None = None


@dataclass(frozen=True)
class RecordedPacket:
    """What recording one observation changed."""

    packet_hash: str
    is_new_packet: bool
    # False when this very hearing was already stored, e.g. it came through a second broker.
    is_new_observation: bool
    # The rows as stored, for whoever passes the hearing on. The observation is None when it
    # isn't new, and the node is set only when the packet is an advert that added or changed one.
    packet: MeshPacket | None = field(default=None, compare=False, repr=False)
    observation: MeshObservation | None = field(default=None, compare=False, repr=False)
    node: MeshNode | None = field(default=None, compare=False, repr=False)


def _packet_ends(payload: Payload) -> tuple[str | None, str | None]:
    """The sender and destination a payload names, as whole keys or their first byte."""
    match payload:
        case AdvertPayload():
            return payload.public_key, None
        case AnonymousRequestPayload():
            return payload.source_public_key, payload.destination_hash
        case DirectPayload():
            return payload.source_hash, payload.destination_hash
        case _:
            return None, None


def _tie_direct(message: MeshMessage, packet: MeshPacket, own_key: str) -> None:
    """Note which packet a direct message was in, and the nodes at its ends, which it names only in part."""
    message.packet_hash = packet.packet_hash
    peer_key = message.peer_public_key or ""
    if len(peer_key) != _PUBLIC_KEY_DIGITS:
        return
    is_own = message.direction == "out"
    packet.source_key = own_key if is_own else peer_key
    packet.destination_key = peer_key if is_own else own_key


# Columns added to a table after its first release: create_all leaves a table that exists alone.
_ADDED_COLUMNS = (
    ("mesh_radios", "default_scope", "VARCHAR"),
    ("mesh_channel_scopes", "channel_name", "VARCHAR NOT NULL DEFAULT ''"),
)


def _add_missing_columns(connection: Connection) -> None:
    for table, column, definition in _ADDED_COLUMNS:
        if column not in {present["name"] for present in inspect(connection).get_columns(table)}:
            connection.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


class MeshStore:
    """The live map's memory, in whatever database its host hands it."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine
        self._sessions = async_sessionmaker(engine, expire_on_commit=False)
        # Several sources can hear one packet at once; recording reads before it writes.
        self._write_lock = asyncio.Lock()

    async def create_tables(self) -> None:
        """Create the tables that don't exist yet."""
        async with self._engine.begin() as connection:
            await connection.run_sync(MeshBase.metadata.create_all)
            await connection.run_sync(_add_missing_columns)
            # Handed to the radio when this last stopped, so nobody knows what became of them.
            await connection.execute(update(MeshMessage).where(MeshMessage.status == "queued").values(status="unknown"))

    async def record(self, observation: PacketObservation, decoded: DecodedPacket) -> RecordedPacket:
        """Store one hearing of a packet, and what the packet says when it is new."""
        async with self._write_lock, self._sessions.begin() as session:
            packet_hash = decoded.envelope.packet_hash
            packet = await session.get(MeshPacket, packet_hash)
            is_new_packet = packet is None
            node = None
            new_observation = None
            if packet is None:
                packet = self._new_packet(observation, decoded)
                session.add(packet)
                node = await self._record_contents(session, observation, decoded)
            is_new_observation = is_new_packet or not await self._is_recorded(session, observation, decoded)
            if is_new_observation:
                new_observation = self._new_observation(observation, decoded)
                session.add(new_observation)
                if observation.transmitted:
                    # A channel message only claims a name, but this one's sender is known for certain.
                    packet.source_key = observation.observer_key
                else:
                    packet.observation_count += 1
                # Sources can deliver out of order.
                packet.first_heard_ms = min(packet.first_heard_ms, observation.received_at_ms)
                packet.last_heard_ms = max(packet.last_heard_ms, observation.received_at_ms)
                is_direct_message = decoded.envelope.payload_type is PayloadType.TXT_MSG
                if is_direct_message and observation.source_id == COMPANION_SOURCE_ID:
                    # Not only for a new packet: a broker may have passed it on first.
                    await self._find_message_passed_on(session, packet, observation)
            return RecordedPacket(packet_hash, is_new_packet, is_new_observation, packet, new_observation, node)

    async def record_reported_nodes(self, nodes: Sequence[ReportedNode], now_ms: int) -> list[MeshNode]:
        """Add or update nodes a companion radio reported, and return those that changed.

        One last heard too long ago to be kept is left out.
        """
        changed: list[MeshNode] = []
        async with self._write_lock, self._sessions.begin() as session:
            for reported in nodes:
                if reported.last_heard_ms < now_ms - NODE_RETENTION_MS:
                    continue
                node = await session.get(MeshNode, reported.public_key)
                if node is None:
                    node = MeshNode(
                        public_key=reported.public_key, first_heard_ms=reported.last_heard_ms, advert_timestamp=0
                    )
                    session.add(node)
                elif 0 < reported.advert_timestamp <= node.advert_timestamp:
                    # We heard this advert, or a later one, ourselves.
                    continue
                node.name = reported.name
                node.role = reported.role
                node.latitude = reported.latitude
                node.longitude = reported.longitude
                node.advert_timestamp = max(node.advert_timestamp, reported.advert_timestamp)
                node.last_heard_ms = max(node.last_heard_ms or 0, reported.last_heard_ms)
                changed.append(node)
        return changed

    async def record_message(
        self, message: ReadableMessage, recorded_at_ms: int, arrival: MessageArrival | None = None
    ) -> None:
        """Store a message that came without its packet, unless it is already stored."""
        async with self._write_lock, self._sessions.begin() as session:
            same_message = select(MeshMessage.id).where(
                MeshMessage.direction == "in",
                MeshMessage.channel_name.is_not_distinct_from(message.channel_name),
                MeshMessage.peer_public_key.is_not_distinct_from(message.peer_public_key),
                MeshMessage.sender_name.is_not_distinct_from(message.sender_name),
                MeshMessage.sender_timestamp == message.sender_timestamp,
                MeshMessage.text == message.text,
            )
            if (await session.scalars(same_message.limit(1))).first() is None:
                received = MeshMessage(
                    direction="in", status="received", recorded_at_ms=recorded_at_ms, **asdict(message)
                )
                session.add(received)
                if arrival is not None:
                    await self._find_direct_packet(session, received, arrival)

    async def add_outgoing(self, message: ReadableMessage, recorded_at_ms: int) -> MeshMessage:
        """Store a message about to be sent."""
        async with self._write_lock, self._sessions.begin() as session:
            outgoing = MeshMessage(direction="out", status="queued", recorded_at_ms=recorded_at_ms, **asdict(message))
            session.add(outgoing)
        return outgoing

    async def settle_outgoing(self, message_id: int, status: str) -> MeshMessage | None:
        """Record what became of a message handed to the radio, unless its delivery is already confirmed."""
        async with self._write_lock, self._sessions.begin() as session:
            message = await session.get(MeshMessage, message_id)
            if message is not None and message.status == "queued":
                message.status = status
        return message

    async def confirm_delivery(self, message_id: int) -> None:
        """The node a direct message was sent to has it."""
        async with self._write_lock, self._sessions.begin() as session:
            message = await session.get(MeshMessage, message_id)
            if message is not None:
                message.status = "acked"

    async def delete_direct_messages(self, peer_key: str) -> list[MeshMessage]:
        """Delete the direct messages to and from one node, and return them.

        With a whole key that includes those stored under only the start of it, as the radio gives
        one it couldn't match to a node at the time.
        """
        from_peer = MeshMessage.peer_public_key == peer_key
        if len(peer_key) == _PUBLIC_KEY_DIGITS:
            from_peer = or_(from_peer, MeshMessage.peer_public_key == peer_key[:RADIO_KEY_PREFIX_DIGITS])
        async with self._write_lock, self._sessions.begin() as session:
            messages = list(await session.scalars(select(MeshMessage).where(from_peer)))
            for message in messages:
                await session.delete(message)
        return messages

    async def count_links(self, links: Iterable[tuple[str, str]], heard_at_ms: int) -> None:
        """Count one packet towards each (from, to) pair of nodes it passed between."""
        async with self._write_lock, self._sessions.begin() as session:
            for from_public_key, to_public_key in links:
                link = await session.get(MeshLink, (from_public_key, to_public_key))
                if link is None:
                    link = MeshLink(
                        from_public_key=from_public_key,
                        to_public_key=to_public_key,
                        packet_count=0,
                        first_heard_ms=heard_at_ms,
                        last_heard_ms=heard_at_ms,
                    )
                    session.add(link)
                link.packet_count += 1
                link.last_heard_ms = max(link.last_heard_ms, heard_at_ms)

    async def prune(self, now_ms: int, retention_ms: int) -> int:
        """Forget what was last heard longer than ``retention_ms`` ago, and return how many packets went.

        Nodes are kept for at least :data:`NODE_RETENTION_MS`. Both are also
        capped, oldest out first. Messages sent from here are kept for at least
        an hour: the limit on transmitting time is worked out from them.
        """
        cutoff_ms = now_ms - retention_ms
        node_cutoff_ms = now_ms - max(retention_ms, NODE_RETENTION_MS)
        async with self._write_lock, self._sessions.begin() as session:
            packets_before = await self._count_packets(session)
            await session.execute(delete(MeshPacket).where(MeshPacket.last_heard_ms < cutoff_ms))
            await session.execute(
                delete(MeshPacket).where(
                    MeshPacket.packet_hash.in_(
                        select(MeshPacket.packet_hash).order_by(MeshPacket.last_heard_ms.desc()).offset(MAX_PACKETS)
                    )
                )
            )
            await session.execute(
                delete(MeshObservation).where(MeshObservation.packet_hash.not_in(select(MeshPacket.packet_hash)))
            )
            await session.execute(
                delete(MeshMessage).where(
                    MeshMessage.recorded_at_ms < cutoff_ms,
                    or_(MeshMessage.direction != "out", MeshMessage.recorded_at_ms < now_ms - HOUR_S * 1000),
                )
            )
            await session.execute(delete(MeshChannel).where(MeshChannel.last_heard_ms < cutoff_ms))
            await session.execute(delete(MeshLink).where(MeshLink.last_heard_ms < cutoff_ms))
            oldest_kept_link_ms = await session.scalar(
                select(MeshLink.last_heard_ms).order_by(MeshLink.last_heard_ms.desc()).offset(MAX_LINKS - 1).limit(1)
            )
            if oldest_kept_link_ms is not None:
                await session.execute(delete(MeshLink).where(MeshLink.last_heard_ms < oldest_kept_link_ms))
            await session.execute(delete(MeshNode).where(MeshNode.last_heard_ms < node_cutoff_ms))
            await session.execute(
                delete(MeshNode).where(
                    MeshNode.public_key.in_(
                        select(MeshNode.public_key).order_by(MeshNode.last_heard_ms.desc()).offset(MAX_NODES)
                    )
                )
            )
            return packets_before - await self._count_packets(session)

    @staticmethod
    async def _count_packets(session: AsyncSession) -> int:
        return (await session.execute(select(func.count()).select_from(MeshPacket))).scalar_one()

    @staticmethod
    async def _is_recorded(session: AsyncSession, observation: PacketObservation, decoded: DecodedPacket) -> bool:
        """Whether this observer is already stored as hearing this packet over this path."""
        found = await session.execute(
            select(MeshObservation.id).where(
                MeshObservation.packet_hash == decoded.envelope.packet_hash,
                MeshObservation.observer_key == observation.observer_key,
                MeshObservation.path == ",".join(decoded.envelope.hops),
            )
        )
        return found.scalar_one_or_none() is not None

    @staticmethod
    def _new_packet(observation: PacketObservation, decoded: DecodedPacket) -> MeshPacket:
        source_key, destination_key = _packet_ends(decoded.payload)
        channel_name = decoded.payload.channel_name if isinstance(decoded.payload, ChannelPayload) else None
        return MeshPacket(
            packet_hash=decoded.envelope.packet_hash,
            payload_type=decoded.envelope.payload_type.name.lower(),
            source_key=source_key,
            destination_key=destination_key,
            channel_name=channel_name,
            details=json.dumps(asdict(decoded.payload)),
            observation_count=0,
            first_heard_ms=observation.received_at_ms,
            last_heard_ms=observation.received_at_ms,
        )

    @staticmethod
    def _new_observation(observation: PacketObservation, decoded: DecodedPacket) -> MeshObservation:
        return MeshObservation(
            packet_hash=decoded.envelope.packet_hash,
            observer_key=observation.observer_key,
            source_id=observation.source_id,
            route_type=decoded.envelope.route_type.name.lower(),
            path=",".join(decoded.envelope.hops),
            snr=observation.snr,
            rssi=observation.rssi,
            raw_hex=observation.raw_bytes.hex(),
            received_at_ms=observation.received_at_ms,
        )

    async def _record_contents(
        self, session: AsyncSession, observation: PacketObservation, decoded: DecodedPacket
    ) -> MeshNode | None:
        """Store what a new packet tells us beyond itself; the node, when it added or changed one."""
        payload = decoded.payload
        if isinstance(payload, AdvertPayload):
            if observation.source_id == COMPANION_SOURCE_ID and payload.public_key == observation.observer_key:
                # The companion's own advert, passed back by a repeater. It told us about itself
                # already, with its position even when it keeps that out of its adverts.
                return None
            return await self._record_node(session, payload, observation.received_at_ms)
        elif isinstance(payload, ChannelPayload):
            await self._record_channel(session, payload, observation.received_at_ms)
            if payload.message is not None:
                await self._record_channel_message(session, payload.message, observation, decoded.envelope.packet_hash)
        return None

    @staticmethod
    async def _find_direct_packet(session: AsyncSession, message: MeshMessage, arrival: MessageArrival) -> None:
        """Tie a direct message the companion radio handed over to the packet it was just heard in.

        Left alone when more than one packet fits: no route is better than another message's.
        """
        heard = await session.execute(
            select(MeshPacket, MeshObservation)
            .join(MeshObservation, MeshObservation.packet_hash == MeshPacket.packet_hash)
            .where(
                MeshPacket.payload_type == PayloadType.TXT_MSG.name.lower(),
                MeshPacket.source_key == (message.peer_public_key or "")[:2],
                MeshPacket.destination_key == func.substr(MeshObservation.observer_key, 1, 2),
                MeshObservation.source_id == COMPANION_SOURCE_ID,
                MeshObservation.received_at_ms >= message.recorded_at_ms - _DIRECT_PACKET_WINDOW_MS,
                MeshPacket.packet_hash.not_in(
                    select(MeshMessage.packet_hash).where(MeshMessage.packet_hash.is_not(None))
                ),
            )
        )
        fitting = {
            packet.packet_hash: (packet, observation.observer_key)
            for packet, observation in heard
            if is_packet_of_arrival(bytes.fromhex(observation.raw_hex), observation.snr, arrival)
        }
        if len(fitting) == 1:
            [(packet, own_key)] = fitting.values()
            _tie_direct(message, packet, own_key)

    @staticmethod
    async def _find_message_passed_on(
        session: AsyncSession, packet: MeshPacket, observation: PacketObservation
    ) -> None:
        """Tie a direct packet the companion radio heard to the message sent from here that it passes on.

        Left alone when more than one message fits, as in :meth:`_find_direct_packet`.
        """
        own_key = observation.observer_key
        already_tied = select(MeshMessage.id).where(MeshMessage.packet_hash == packet.packet_hash)
        if packet.source_key != own_key[:2] or (await session.scalars(already_tied)).first() is not None:
            return
        without_packet = await session.scalars(
            select(MeshMessage).where(
                MeshMessage.direction == "out",
                MeshMessage.packet_hash.is_(None),
                func.substr(MeshMessage.peer_public_key, 1, 2) == packet.destination_key,
                MeshMessage.recorded_at_ms >= observation.received_at_ms - _DIRECT_PACKET_WINDOW_MS,
            )
        )
        fitting = [message for message in without_packet if is_packet_passed_on(observation.raw_bytes, message.text)]
        if len(fitting) == 1:
            _tie_direct(fitting[0], packet, own_key)

    @staticmethod
    async def _record_channel_message(
        session: AsyncSession, message: ChannelMessage, observation: PacketObservation, packet_hash: str
    ) -> None:
        """Store a channel packet's message, or tie it to the copy already here without its packet.

        That copy is one a companion radio handed over first, or one sent from
        here that a repeater was then heard passing on.
        """
        without_packet = await session.scalars(
            select(MeshMessage)
            .where(
                MeshMessage.packet_hash.is_(None),
                MeshMessage.channel_name == message.channel_name,
                MeshMessage.sender_name.is_not_distinct_from(message.sender_name),
                MeshMessage.sender_timestamp == message.timestamp,
                MeshMessage.text == message.text,
            )
            .limit(1)
        )
        stored_copy = without_packet.first()
        if stored_copy is not None:
            stored_copy.packet_hash = packet_hash
            return
        session.add(
            MeshMessage(
                direction="in",
                status="received",
                packet_hash=packet_hash,
                channel_name=message.channel_name,
                sender_name=message.sender_name,
                text=message.text,
                sender_timestamp=message.timestamp,
                recorded_at_ms=observation.received_at_ms,
            )
        )

    @staticmethod
    async def _record_node(session: AsyncSession, advert: AdvertPayload, heard_at_ms: int) -> MeshNode | None:
        """Add or update the node behind an advert, unless the advert is forged or a replay (then None)."""
        if not advert.signature_valid:
            return None
        node = await session.get(MeshNode, advert.public_key)
        if node is None:
            node = MeshNode(public_key=advert.public_key, first_heard_ms=heard_at_ms, last_heard_ms=heard_at_ms)
            session.add(node)
        elif advert.timestamp < node.advert_timestamp:
            # An old advert sent again, as the firmware also judges it. It doesn't count as
            # heard either, so a node whose clock went back is forgotten and then starts afresh.
            return None
        node.name = advert.name
        node.role = advert.role.name.lower()
        node.latitude = advert.latitude
        node.longitude = advert.longitude
        node.advert_timestamp = advert.timestamp
        node.last_heard_ms = max(node.last_heard_ms, heard_at_ms)
        return node

    @staticmethod
    async def _record_channel(session: AsyncSession, payload: ChannelPayload, heard_at_ms: int) -> None:
        """Count a packet towards its channel."""
        name = payload.channel_name or ""
        channel = await session.get(MeshChannel, (payload.channel_hash, name))
        if channel is None:
            channel = MeshChannel(
                channel_hash=payload.channel_hash,
                name=name,
                packet_count=0,
                first_heard_ms=heard_at_ms,
                last_heard_ms=heard_at_ms,
            )
            session.add(channel)
        channel.packet_count += 1
        channel.last_heard_ms = max(channel.last_heard_ms, heard_at_ms)
