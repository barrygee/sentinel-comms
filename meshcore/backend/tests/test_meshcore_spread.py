"""The way a sent message is expected to take (``topology.spread``).

What matters: it follows only links known to exist, in the direction they were
heard, and the ways packets came here, backwards; only repeaters and rooms pass
it on; and a direct message goes the shortest way to its one reader.
"""

from __future__ import annotations

import pytest
from mesh_nodes import directory_of, node_at, whole_key

from sentinel_meshcore.topology import spread
from sentinel_meshcore.topology.route import ResolvedRoute, RouteMeaning, RouteStop
from sentinel_meshcore.topology.spread import HeardWay, expected_hops, heard_ways

RADIO, HILL, TOWER, COAST, ALICE = "aa", "b1", "b2", "b3", "cc"
DIRECTORY = directory_of(
    node_at(RADIO, role="companion"),
    node_at(HILL),
    node_at(TOWER, role="room"),
    node_at(COAST),
    node_at(ALICE, role="companion"),
)


def way(from_prefix: str, to_prefix: str, hop_count: int) -> HeardWay:
    return HeardWay(whole_key(from_prefix), whole_key(to_prefix), hop_count)


def hops(*links: tuple[str, str], to: str | None = None, ways: tuple[HeardWay, ...] = ()) -> list[tuple[int, str, str]]:
    """The expected hops along ``links`` and back along ``ways``, with every key by its first byte."""
    whole_links = [(whole_key(heard), whole_key(hearer)) for heard, hearer in links]
    found = expected_hops(whole_key(RADIO), whole_links, DIRECTORY, whole_key(to) if to else None, ways)
    return [(hop.step, hop.from_public_key[:2], hop.to_public_key[:2]) for hop in found]


class TestAChannelMessage:
    def test_spreads_step_by_step_to_each_repeater_once(self):
        links = [(RADIO, HILL), (RADIO, TOWER), (HILL, TOWER), (HILL, COAST), (TOWER, COAST), (COAST, HILL)]
        assert hops(*links) == [(0, RADIO, HILL), (0, RADIO, TOWER), (1, HILL, COAST)]

    def test_starts_with_the_repeaters_the_radio_hears(self):
        assert hops((HILL, RADIO)) == [(0, RADIO, HILL)]

    def test_goes_on_only_the_way_a_link_was_heard(self):
        assert hops((RADIO, HILL), (COAST, HILL)) == [(0, RADIO, HILL)]

    def test_is_passed_on_by_no_companion_nor_a_node_never_heard_of(self):
        assert hops((RADIO, ALICE), (ALICE, HILL), (RADIO, "dd"), ("dd", COAST)) == []

    def test_goes_nowhere_without_links(self):
        assert hops() == []

    def test_keeps_the_nearest_hops_of_a_long_way(self, monkeypatch):
        monkeypatch.setattr(spread, "MAX_EXPECTED_HOPS", 2)
        links = [(TOWER, COAST), (HILL, TOWER), (RADIO, HILL)]
        assert hops(*links) == [(0, RADIO, HILL), (1, HILL, TOWER)]


class TestADirectMessage:
    LINKS = ((RADIO, HILL), (HILL, TOWER), (TOWER, COAST), (HILL, COAST), (COAST, ALICE))

    def test_takes_the_shortest_way_and_nothing_else(self):
        assert hops(*self.LINKS, to=ALICE) == [(0, RADIO, HILL), (1, HILL, COAST), (2, COAST, ALICE)]

    def test_reaches_someone_only_ever_heard_sending(self):
        assert hops((RADIO, HILL), (ALICE, HILL), to=ALICE) == [(0, RADIO, HILL), (1, HILL, ALICE)]

    def test_goes_every_way_when_none_to_them_is_known(self):
        links = self.LINKS[:-1]
        assert hops(*links, to=ALICE) == hops(*links)
        assert len(hops(*links)) == 3


class TestBackAlongTheWaysPacketsCame:
    def test_reaches_past_nodes_nobody_knows(self):
        ways = (way(COAST, HILL, 4), way(HILL, RADIO, 1))
        assert hops(ways=ways) == [(0, RADIO, HILL), (1, HILL, COAST)]

    def test_does_not_go_the_way_the_packet_went(self):
        assert hops((RADIO, HILL), ways=(way(HILL, COAST, 1),)) == [(0, RADIO, HILL)]

    def test_prefers_a_known_way_to_a_longer_one_with_a_gap(self):
        ways = (way(COAST, RADIO, 3), way(COAST, HILL, 1), way(HILL, RADIO, 1))
        assert hops(ways=ways) == [(0, RADIO, HILL), (1, HILL, COAST)]

    def test_prefers_a_way_with_a_gap_to_a_longer_known_one(self):
        ways = (way(COAST, RADIO, 2), way(COAST, TOWER, 1))
        assert hops((RADIO, HILL), (HILL, TOWER), ways=ways) == [
            (0, RADIO, HILL),
            (0, RADIO, COAST),
            (1, HILL, TOWER),
        ]

    @pytest.mark.parametrize("hop_counts", [(5, 1), (1, 5)])
    def test_takes_the_shortest_of_several_ways_between_two_nodes(self, hop_counts):
        ways = (*(way(COAST, RADIO, hop_count) for hop_count in hop_counts), way(TOWER, RADIO, 2))
        assert hops(ways=ways) == [(0, RADIO, COAST), (0, RADIO, TOWER)]

    def test_a_way_with_a_gap_does_not_lengthen_a_known_link(self):
        ways = (way(HILL, RADIO, 5), way(TOWER, RADIO, 2))
        assert hops((RADIO, HILL), ways=ways) == [(0, RADIO, HILL), (0, RADIO, TOWER)]

    def test_ends_before_the_companion_that_sent_the_packet(self):
        ways = (way(ALICE, HILL, 1), way(HILL, RADIO, 1))
        assert hops(ways=ways) == [(0, RADIO, HILL)]

    def test_a_direct_message_finds_its_reader(self):
        ways = (way(ALICE, HILL, 3), way(HILL, RADIO, 1), way(TOWER, RADIO, 1))
        assert hops(to=ALICE, ways=ways) == [(0, RADIO, HILL), (1, HILL, ALICE)]


def route_through(*prefixes: str | None, ambiguous: str = "", meaning: RouteMeaning = "travelled") -> ResolvedRoute:
    """A route whose stops are the nodes with ``prefixes``; None is a stop nobody knows."""
    stops = tuple(
        RouteStop(
            kind="hop",
            named_as=prefix or "ee",
            public_key=whole_key(prefix) if prefix else None,
            node=DIRECTORY.get(whole_key(prefix)) if prefix else None,
            ambiguous=prefix == ambiguous,
        )
        for prefix in prefixes
    )
    return ResolvedRoute(meaning, stops, sender=None, destination=None, observer=stops[-1])


class TestTheWaysOfARoute:
    def test_join_each_known_stop_to_the_next(self):
        assert heard_ways(route_through(COAST, HILL, RADIO)) == [way(COAST, HILL, 1), way(HILL, RADIO, 1)]

    def test_count_the_stops_nobody_knows(self):
        assert heard_ways(route_through(None, COAST, None, None, RADIO)) == [way(COAST, RADIO, 3)]

    def test_pass_over_a_stop_that_could_be_several_nodes(self):
        assert heard_ways(route_through(COAST, HILL, RADIO, ambiguous=HILL)) == [way(COAST, RADIO, 2)]

    def test_never_join_a_node_to_itself(self):
        assert heard_ways(route_through(RADIO, None, RADIO)) == []

    def test_leave_out_a_route_still_to_be_travelled(self):
        assert heard_ways(route_through(HILL, COAST, meaning="ahead")) == []
