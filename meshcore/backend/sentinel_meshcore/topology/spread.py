"""Works out the way a message sent from here is expected to take.

A radio never learns how far its own messages go: it hears only the repeaters
near it pass them on, and often not even those. What is known is which nodes
have heard one another, so a message can be followed along those links. It is an
expectation, never a record of what happened.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass

from sentinel_meshcore.topology.directory import RELAY_ROLES, NodeDirectory
from sentinel_meshcore.topology.links import Link

# The nearest hops of a flood. Further out it is guesswork, and too much to draw.
MAX_EXPECTED_HOPS = 40


@dataclass(frozen=True)
class ExpectedHop:
    """One node passing the message to the next."""

    # Hops that happen at once share a step; the first is 0.
    step: int
    from_public_key: str
    to_public_key: str


def expected_hops(
    sender_key: str, links: Iterable[Link], directory: NodeDirectory, recipient_key: str | None = None
) -> list[ExpectedHop]:
    """The hops a message from ``sender_key`` is expected to make, nearest first.

    With a ``recipient_key`` they are the shortest way to that node. Where no way
    to it is known they are the same as for a channel message, to every repeater
    in reach: a radio that knows no way sends by all of them.

    Args:
        links: (from, to) keys of nodes the second of which heard the first, the busiest first.
    """
    # The two ends seldom report what they hear, so whoever they hear is taken to hear them too.
    ends = {sender_key, recipient_key}
    hearers: defaultdict[str, dict[str, None]] = defaultdict(dict)
    for heard, hearer in links:
        hearers[heard][hearer] = None
        if heard in ends or hearer in ends:
            hearers[hearer][heard] = None

    hop_to: dict[str, ExpectedHop] = {}
    reached = [sender_key]
    step = 0
    while reached:
        newly_reached: list[str] = []
        for passer in reached:
            for hearer in hearers[passer]:
                if hearer == sender_key or hearer in hop_to:
                    continue
                if hearer != recipient_key and not _passes_on(directory, hearer):
                    continue
                hop_to[hearer] = ExpectedHop(step, passer, hearer)
                if hearer == recipient_key:
                    return _way_to(hearer, hop_to)
                newly_reached.append(hearer)
        reached = newly_reached
        step += 1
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
