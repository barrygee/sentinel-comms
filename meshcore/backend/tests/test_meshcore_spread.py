"""The way a sent message is expected to take (``topology.spread``).

What matters: it follows only links known to exist, in the direction they were
heard; only repeaters and rooms pass it on; and a direct message goes the
shortest way to its one reader.
"""

from __future__ import annotations

from mesh_nodes import directory_of, node_at, whole_key

from sentinel_meshcore.topology import spread
from sentinel_meshcore.topology.spread import expected_hops

RADIO, HILL, TOWER, COAST, ALICE = "aa", "b1", "b2", "b3", "cc"
DIRECTORY = directory_of(
    node_at(RADIO, role="companion"),
    node_at(HILL),
    node_at(TOWER, role="room"),
    node_at(COAST),
    node_at(ALICE, role="companion"),
)


def hops(*links: tuple[str, str], to: str | None = None) -> list[tuple[int, str, str]]:
    """The expected hops along ``links``, with every key by its first byte."""
    whole_links = [(whole_key(heard), whole_key(hearer)) for heard, hearer in links]
    found = expected_hops(whole_key(RADIO), whole_links, DIRECTORY, whole_key(to) if to else None)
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
