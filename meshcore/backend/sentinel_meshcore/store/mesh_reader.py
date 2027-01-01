"""Reads what the live map has stored. Nothing here writes."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass

from sqlalchemy import ColumnElement, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from sentinel_meshcore.packet.kinds import RouteType
from sentinel_meshcore.store.tables import MeshLink, MeshMessage, MeshNode, MeshObservation, MeshPacket

# A path names a hop by the first 1, 2 or 3 bytes of its key.
_HOP_PREFIX_DIGITS = (2, 4, 6)

# On a flooded packet the path is the repeaters it came through; on a direct one, those still to come.
_TRAVELLED_ROUTE_TYPES = tuple(route_type.name.lower() for route_type in RouteType if route_type.is_flood)


@dataclass(frozen=True)
class PacketCriteria:
    """Which packets to look for. Every criterion set must hold; keys are whole public keys."""

    payload_types: tuple[str, ...] = ()
    since_ms: int | None = None
    until_ms: int | None = None
    sender_key: str | None = None
    # The name a channel message's sender claims: the sender's own node's name, or one typed in.
    sender_name: str | None = None
    receiver_key: str | None = None
    via_key: str | None = None
    observer_key: str | None = None
    # A node with any part in the packet (sent it, passed it on, was to receive it or heard it), and its name.
    node_key: str | None = None
    node_name: str | None = None
    # The operator's own traffic: what any of these radios sent, or any of those received for the operator.
    outbound_from_keys: tuple[str, ...] = ()
    inbound_to_keys: tuple[str, ...] = ()
    # The names the radios in ``outbound_from_keys`` go by.
    outbound_from_names: tuple[str, ...] = ()


@dataclass(frozen=True)
class PacketWithObservations:
    """A packet and everyone who heard it, the first to hear it first."""

    packet: MeshPacket
    observations: Sequence[MeshObservation]


def _named_by(key: str) -> tuple[str, str]:
    """The ways a packet's payload can name the node with ``key``: whole, or by its first byte."""
    return key, key[:2]


def _heard_by(observer_key: str) -> ColumnElement[bool]:
    return MeshPacket.packet_hash.in_(
        select(MeshObservation.packet_hash).where(MeshObservation.observer_key == observer_key)
    )


def _sent_by(key: str | None, name: str | None) -> list[ColumnElement[bool]]:
    """The ways a packet can show who sent it: a key, or the name a channel message claims."""
    ways: list[ColumnElement[bool]] = []
    if key is not None:
        ways.append(MeshPacket.source_key.in_(_named_by(key)))
    if name is not None:
        ways.append(
            MeshPacket.packet_hash.in_(
                select(MeshMessage.packet_hash).where(
                    MeshMessage.sender_name == name, MeshMessage.packet_hash.is_not(None)
                )
            )
        )
    return ways


def _received_by(key: str) -> ColumnElement[bool]:
    return or_(MeshPacket.destination_key.in_(_named_by(key)), _heard_by(key))


def _passed_on_by(key: str) -> ColumnElement[bool]:
    path = "," + MeshObservation.path + ","
    through = select(MeshObservation.packet_hash).where(
        or_(*(path.contains(f",{key[:digits]},") for digits in _HOP_PREFIX_DIGITS))
    )
    # A trace's hops are in its payload, not its path.
    return or_(MeshPacket.packet_hash.in_(through), MeshPacket.payload_type == "trace")


def _own_traffic(criteria: PacketCriteria) -> list[ColumnElement[bool]]:
    """The ways a packet can be the operator's own: sent by one of their radios, or in to one."""
    ways = [way for key in criteria.outbound_from_keys for way in _sent_by(key, None)]
    ways += [way for name in criteria.outbound_from_names for way in _sent_by(None, name)]
    for key in criteria.inbound_to_keys:
        ways.append(MeshPacket.destination_key.in_(_named_by(key)))
        ways.append(and_(MeshPacket.channel_name.is_not(None), _heard_by(key)))
    return ways


def _conditions(criteria: PacketCriteria) -> list[ColumnElement[bool]]:
    """The criteria as SQL.

    Names in packets are short, so for ``sender_key``, ``receiver_key``,
    ``via_key``, ``node_key`` and the operator's own radios this also lets other nodes' packets through: the caller resolves
    each route to tell.
    """
    conditions: list[ColumnElement[bool]] = []
    if criteria.payload_types:
        conditions.append(MeshPacket.payload_type.in_(criteria.payload_types))
    if criteria.since_ms is not None:
        conditions.append(MeshPacket.last_heard_ms >= criteria.since_ms)
    if criteria.until_ms is not None:
        conditions.append(MeshPacket.last_heard_ms <= criteria.until_ms)
    if from_sender := _sent_by(criteria.sender_key, criteria.sender_name):
        conditions.append(or_(*from_sender))
    if criteria.receiver_key is not None:
        conditions.append(_received_by(criteria.receiver_key))
    if criteria.observer_key is not None:
        conditions.append(_heard_by(criteria.observer_key))
    if criteria.via_key is not None:
        conditions.append(_passed_on_by(criteria.via_key))
    if criteria.node_key is not None:
        conditions.append(
            or_(
                *_sent_by(criteria.node_key, criteria.node_name),
                _received_by(criteria.node_key),
                _passed_on_by(criteria.node_key),
            )
        )
    if own_traffic := _own_traffic(criteria):
        conditions.append(or_(*own_traffic))
    return conditions


class MeshReader:
    """Read-only questions to the live map's tables."""

    def __init__(self, engine: AsyncEngine) -> None:
        self._sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def nodes(self) -> list[MeshNode]:
        """Every known node, latest heard first."""
        async with self._sessions() as session:
            return list(await session.scalars(select(MeshNode).order_by(MeshNode.last_heard_ms.desc())))

    async def last_linked_ms(self) -> dict[str, int]:
        """When each node last passed on or received a packet over a certain link, by key."""
        latest: dict[str, int] = {}
        async with self._sessions() as session:
            for key_column in (MeshLink.from_public_key, MeshLink.to_public_key):
                rows = await session.execute(select(key_column, func.max(MeshLink.last_heard_ms)).group_by(key_column))
                for public_key, heard_ms in rows:
                    latest[public_key] = max(latest.get(public_key, 0), heard_ms)
        return latest

    async def links(self, since_ms: int | None, limit: int) -> list[MeshLink]:
        """The links heard since ``since_ms``, busiest first."""
        query = select(MeshLink).order_by(MeshLink.packet_count.desc(), MeshLink.last_heard_ms.desc()).limit(limit)
        if since_ms is not None:
            query = query.where(MeshLink.last_heard_ms >= since_ms)
        async with self._sessions() as session:
            return list(await session.scalars(query))

    async def messages(self, channel_name: str | None, since_ms: int | None, limit: int) -> list[MeshMessage]:
        """Readable messages, newest first."""
        query = select(MeshMessage).order_by(MeshMessage.recorded_at_ms.desc(), MeshMessage.id.desc()).limit(limit)
        if channel_name is not None:
            query = query.where(MeshMessage.channel_name == channel_name)
        if since_ms is not None:
            query = query.where(MeshMessage.recorded_at_ms >= since_ms)
        async with self._sessions() as session:
            return list(await session.scalars(query))

    async def passed_on(self, messages: Sequence[MeshMessage]) -> set[int]:
        """The ids of the messages that someone heard after a repeater had passed them on.

        Having a packet isn't enough: one sent from here has it as soon as the radio transmits.
        """
        packet_hashes = [message.packet_hash for message in messages if message.packet_hash is not None]
        async with self._sessions() as session:
            heard_through_repeater = set(
                await session.scalars(
                    select(MeshObservation.packet_hash)
                    .where(
                        MeshObservation.packet_hash.in_(packet_hashes),
                        MeshObservation.route_type.in_(_TRAVELLED_ROUTE_TYPES),
                        MeshObservation.path != "",
                    )
                    .distinct()
                )
            )
        return {message.id for message in messages if message.packet_hash in heard_through_repeater}

    async def sent_since(self, since_ms: int) -> list[MeshMessage]:
        """The messages sent from here since then, oldest first, with any that may have been sent."""
        query = (
            select(MeshMessage)
            .where(
                MeshMessage.direction == "out", MeshMessage.status != "failed", MeshMessage.recorded_at_ms >= since_ms
            )
            .order_by(MeshMessage.recorded_at_ms, MeshMessage.id)
        )
        async with self._sessions() as session:
            return list(await session.scalars(query))

    async def packet(self, packet_hash: str) -> PacketWithObservations | None:
        """One packet by its hash."""
        async with self._sessions() as session:
            packet = await session.get(MeshPacket, packet_hash)
            if packet is None:
                return None
            observations = await session.scalars(
                select(MeshObservation)
                .where(MeshObservation.packet_hash == packet_hash)
                .order_by(MeshObservation.received_at_ms, MeshObservation.id)
            )
            return PacketWithObservations(packet, list(observations))

    async def packets(self, criteria: PacketCriteria, page_size: int) -> AsyncIterator[list[PacketWithObservations]]:
        """Pages of the packets that may meet ``criteria``, latest heard first."""
        query = (
            select(MeshPacket)
            .where(*_conditions(criteria))
            .order_by(MeshPacket.last_heard_ms.desc(), MeshPacket.packet_hash)
            .limit(page_size)
        )
        # One session, so one view of the database: packets arriving meanwhile don't shift the pages.
        async with self._sessions() as session:
            offset = 0
            while packets := list(await session.scalars(query.offset(offset))):
                observations_by_packet: defaultdict[str, list[MeshObservation]] = defaultdict(list)
                for observation in await session.scalars(
                    select(MeshObservation)
                    .where(MeshObservation.packet_hash.in_([packet.packet_hash for packet in packets]))
                    .order_by(MeshObservation.received_at_ms, MeshObservation.id)
                ):
                    observations_by_packet[observation.packet_hash].append(observation)
                yield [PacketWithObservations(packet, observations_by_packet[packet.packet_hash]) for packet in packets]
                if len(packets) < page_size:
                    return
                offset += page_size
