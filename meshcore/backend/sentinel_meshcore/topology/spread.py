"""Works out the way a message sent from here is expected to take.

A radio never learns how far its own messages go: it hears only the repeaters
near it pass them on, and often not even those. What is known is which nodes
have heard one another, and the ways other nodes' packets took to get here, so a
message can be followed along the first and back along the second. It is an
expectation, never a record of what happened.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from heapq import heappop, heappush
from itertools import count, pairwise

from sentinel_meshcore.topology.directory import RELAY_ROLES, NodeDirectory
from sentinel_meshcore.topology.links import Link
from sentinel_meshcore.topology.route import ResolvedRoute

# The nearest hops of a flood. Further out it is guesswork, and too much to draw.
MAX_EXPECTED_HOPS = 40


@dataclass(frozen=True)
class ExpectedHop:
    """One node passing the message to the next."""

    # Hops that happen at once share a step; the first is 0.
    step: int
    from_public_key: str
    to_public_key: str


@dataclass(frozen=True)
class HeardWay:
    """Two known nodes next to each other on a packet's way to the radio, and how far apart they were."""

    from_public_key: str
    to_public_key: str
    # 1 when the second heard the first itself; more when nodes nobody knows passed the packet between them.
    hop_count: int


def heard_ways(route: ResolvedRoute) -> list[HeardWay]:
    """The way a packet took to its observer, from each stop known for sure to the next."""
    if route.meaning != "travelled":
        return []
    known_stops = [
        (index, stop.node.public_key)
        for index, stop in enumerate(route.stops)
        if stop.node is not None and not stop.ambiguous
    ]
    return [
        HeardWay(from_key, to_key, to_index - from_index)
        for (from_index, from_key), (to_index, to_key) in pairwise(known_stops)
        if from_key != to_key
    ]


def expected_hops(
    sender_key: str,
    links: Iterable[Link],
    directory: NodeDirectory,
    recipient_key: str | None = None,
    ways_to_sender: Iterable[HeardWay] = (),
) -> list[ExpectedHop]:
    """The hops a message from ``sender_key`` is expected to make, nearest first.

    With a ``recipient_key`` they are the shortest way to that node. Where no way
    to it is known they are the same as for a channel message, to every repeater
    in reach: a radio that knows no way sends by all of them.

    Args:
        links: (from, to) keys of nodes the second of which heard the first, the busiest first.
        ways_to_sender: The ways packets took to reach the sender. A message is taken to be able to go
            back along them. They may pass over nodes nobody knows, which links never do: on a mesh
            whose repeaters are mostly unknown, links alone end at the nearest few.
    """
    # The two ends seldom report what they hear, so whoever they hear is taken to hear them too.
    ends = {sender_key, recipient_key}
    # How many hops it is from each node to each that hears it, or hears of it.
    hearers: defaultdict[str, dict[str, int]] = defaultdict(dict)
    for heard, hearer in links:
        hearers[heard][hearer] = 1
        if heard in ends or hearer in ends:
            hearers[hearer][heard] = 1
    for way in ways_to_sender:
        known_count = hearers[way.to_public_key].get(way.from_public_key, way.hop_count)
        hearers[way.to_public_key][way.from_public_key] = min(known_count, way.hop_count)

    # Nearest first by the hops really made, those by unknown nodes among them, so that a long way
    # with a gap in it never stands in for a shorter one that is known.
    hop_to: dict[str, ExpectedHop] = {}
    arrivals_found = count()
    arrivals: list[tuple[int, int, ExpectedHop]] = []

    def pass_on(passer: str, hops_made: int, step: int) -> None:
        for hearer, hop_count in hearers[passer].items():
            if hearer == sender_key or hearer in hop_to:
                continue
            if hearer != recipient_key and not _passes_on(directory, hearer):
                continue
            # The count keeps equally near nodes in the order they were found.
            heappush(arrivals, (hops_made + hop_count, next(arrivals_found), ExpectedHop(step, passer, hearer)))

    pass_on(sender_key, 0, 0)
    while arrivals:
        hops_made, _, hop = heappop(arrivals)
        if hop.to_public_key in hop_to:
            continue
        hop_to[hop.to_public_key] = hop
        if hop.to_public_key == recipient_key:
            return _way_to(recipient_key, hop_to)
        pass_on(hop.to_public_key, hops_made, hop.step + 1)
    return list(hop_to.values())[:MAX_EXPECTED_HOPS]


def _passes_on(directory: NodeDirectory, public_key: str) -> bool:
    node = directory.get(public_key)
    return node is not None and node.role in RELAY_ROLES


def _way_to(public_key: str, hop_to: dict[str, ExpectedHop]) -> list[ExpectedHop]:
    """The hops that led to a node, in the order they are made."""
    way: list[ExpectedHop] = []
    hop = hop_to.get(public_key)
    while hop is not None:
        way.append(hop)
        hop = hop_to.get(hop.from_public_key)
    return way[::-1]
