"""The packet log: stored packets with their routes worked out, and the search over them."""

from __future__ import annotations

import contextlib
import json
from dataclasses import dataclass, replace
from typing import Any

from sentinel_meshcore.packet.kinds import PayloadType, RouteType
from sentinel_meshcore.store.mesh_reader import MeshReader, PacketCriteria, PacketWithObservations
from sentinel_meshcore.store.tables import MeshObservation, MeshPacket
from sentinel_meshcore.topology.directory import NodeDirectory
from sentinel_meshcore.topology.route import Hearing, PacketEnds, ResolvedRoute, RouteResolver

_PAGE_SIZE = 200
# How many stored packets one search looks through before it answers with what it has found.
MAX_SCANNED = 5_000
_ADVERT = PayloadType.ADVERT.name.lower()
_TRACE = PayloadType.TRACE.name.lower()


@dataclass(frozen=True)
class RoutedHearing:
    """One observer's hearing of a packet, and the route it shows."""

    observation: MeshObservation
    route: ResolvedRoute


@dataclass(frozen=True)
class LoggedPacket:
    """A packet, what it says, and the hearings asked for (at least one)."""

    packet: MeshPacket
    details: dict[str, Any]
    hearings: tuple[RoutedHearing, ...]


@dataclass(frozen=True)
class PacketSearchResult:
    """The packets found, and the time to go on looking back from, or None when there are no more."""

    packets: list[LoggedPacket]
    next_until_ms: int | None


def _is_sent_by(route: ResolvedRoute, key: str | None, name: str | None) -> bool:
    sender = route.sender
    if sender is None:
        return False
    return sender.named_as == name or (key is not None and sender.could_be(key))


def _is_passed_on_by(route: ResolvedRoute, key: str) -> bool:
    return any(stop.kind == "hop" and stop.could_be(key) for stop in route.stops)


def _is_received_by(route: ResolvedRoute, key: str) -> bool:
    if route.observer.public_key == key:
        return True
    return route.destination is not None and route.destination.could_be(key)


def _is_inbound_to(route: ResolvedRoute, key: str, name: str | None, channel_name: str | None) -> bool:
    """Whether a packet came in to the operator's radio ``key``: addressed to it, or a channel message it heard."""
    if _is_sent_by(route, key, name):
        return False
    if route.destination is not None and route.destination.could_be(key):
        return True
    return channel_name is not None and route.observer.public_key == key


def _meets(route: ResolvedRoute, criteria: PacketCriteria) -> bool:
    """Whether a route agrees with the criteria that short names left open.

    A node counts when it is chosen or among an ambiguous stop's candidates, so a
    filter never hides a packet that may well be the one wanted.
    """
    sender_key, sender_name, node_key = criteria.sender_key, criteria.sender_name, criteria.node_key
    if (sender_key is not None or sender_name is not None) and not _is_sent_by(route, sender_key, sender_name):
        return False
    if criteria.via_key is not None and not _is_passed_on_by(route, criteria.via_key):
        return False
    if criteria.receiver_key is not None and not _is_received_by(route, criteria.receiver_key):
        return False
    return (
        node_key is None
        or _is_sent_by(route, node_key, criteria.node_name)
        or _is_passed_on_by(route, node_key)
        or _is_received_by(route, node_key)
    )


class PacketLog:
    """Reads packets out of the store with their routes, resolved against the nodes known now."""

    def __init__(self, reader: MeshReader, directory: NodeDirectory) -> None:
        self._reader = reader
        self._directory = directory
        self._resolver = RouteResolver(directory)

    def describe(self, packet: MeshPacket, observations: list[MeshObservation]) -> LoggedPacket:
        """Work out the route each of ``observations`` shows."""
        details = json.loads(packet.details)
        ends = self._ends(packet, details)
        trace_hops = tuple(details["route_hops"][: len(details["hop_snrs"])]) if "route_hops" in details else None
        return LoggedPacket(
            packet,
            details,
            tuple(
                RoutedHearing(observation, self._resolver.resolve(ends, self._hearing(observation, trace_hops)))
                for observation in observations
            ),
        )

    async def find(self, packet_hash: str) -> LoggedPacket | None:
        """One packet with every hearing of it."""
        found = await self._reader.packet(packet_hash)
        return self.describe(found.packet, list(found.observations)) if found is not None else None

    async def latest_routes_to(self, observer_key: str, packet_limit: int) -> list[ResolvedRoute]:
        """The routes by which the latest ``packet_limit`` packets one node heard reached it."""
        routes: list[ResolvedRoute] = []
        packets_read = 0
        criteria = PacketCriteria(observer_key=observer_key)
        page_size = min(_PAGE_SIZE, packet_limit)
        async with contextlib.aclosing(self._reader.packets(criteria, page_size)) as pages:
            async for page in pages:
                for stored in page[: packet_limit - packets_read]:
                    heard = [seen for seen in stored.observations if seen.observer_key == observer_key]
                    routes.extend(hearing.route for hearing in self.describe(stored.packet, heard).hearings)
                packets_read += len(page)
                if packets_read >= packet_limit:
                    break
        return routes

    def _is_own_traffic(self, logged: LoggedPacket, criteria: PacketCriteria) -> bool:
        """Whether a packet is what the operator asked for of their own radios' traffic, if they did."""
        if not criteria.outbound_from_keys and not criteria.inbound_to_keys:
            return True
        route = logged.hearings[0].route
        return any(_is_sent_by(route, key, self._name_of(key)) for key in criteria.outbound_from_keys) or any(
            _is_inbound_to(route, key, self._name_of(key), logged.packet.channel_name)
            for key in criteria.inbound_to_keys
        )

    async def search(self, criteria: PacketCriteria, limit: int) -> PacketSearchResult:
        """The latest ``limit`` packets meeting ``criteria``, each with the first hearing that does."""
        # Channel messages name their sender in words, not by key.
        if criteria.sender_name is None:
            criteria = replace(criteria, sender_name=self._name_of(criteria.sender_key))
        own_names = [self._name_of(key) for key in criteria.outbound_from_keys]
        criteria = replace(
            criteria,
            node_name=self._name_of(criteria.node_key),
            outbound_from_names=tuple(name for name in own_names if name is not None),
        )
        matches: list[LoggedPacket] = []
        scanned = 0
        async with contextlib.aclosing(self._reader.packets(criteria, _PAGE_SIZE)) as pages:
            async for page in pages:
                for stored in page:
                    match = self._first_match(stored, criteria)
                    if match is None:
                        continue
                    if len(matches) == limit:
                        return PacketSearchResult(matches, stored.packet.last_heard_ms)
                    matches.append(match)
                scanned += len(page)
                if scanned >= MAX_SCANNED:
                    return PacketSearchResult(matches, page[-1].packet.last_heard_ms)
        return PacketSearchResult(matches, None)

    def _name_of(self, public_key: str | None) -> str | None:
        node = self._directory.get(public_key) if public_key is not None else None
        return (node.name or None) if node is not None else None

    def _first_match(self, stored: PacketWithObservations, criteria: PacketCriteria) -> LoggedPacket | None:
        # How a packet was sent says less than how it was heard, so that comes last.
        for observation in sorted(
            stored.observations,
            key=lambda heard: not heard.path and heard.observer_key == stored.packet.source_key,
        ):
            if criteria.observer_key not in (None, observation.observer_key):
                continue
            logged = self.describe(stored.packet, [observation])
            if _meets(logged.hearings[0].route, criteria) and self._is_own_traffic(logged, criteria):
                return logged
        return None

    @staticmethod
    def _ends(packet: MeshPacket, details: dict[str, Any]) -> PacketEnds:
        message = details.get("message") or {}
        # A forged advert names a node that didn't send it.
        is_forged = packet.payload_type == _ADVERT and not details.get("signature_valid", False)
        return PacketEnds(
            sender_key=None if is_forged else packet.source_key,
            destination_key=packet.destination_key,
            sender_name=message.get("sender_name"),
        )

    @staticmethod
    def _hearing(observation: MeshObservation, trace_hops: tuple[str, ...] | None) -> Hearing:
        return Hearing(
            observer_key=observation.observer_key,
            is_flood=RouteType[observation.route_type.upper()].is_flood,
            hops=tuple(observation.path.split(",")) if observation.path else (),
            trace_hops=trace_hops,
        )
