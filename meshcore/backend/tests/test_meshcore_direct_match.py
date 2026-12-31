"""Which packet a direct message was in (``sentinel_meshcore.store.direct_match``).

What matters: a message is never given a packet it can't have been in, and the firmware's ways of
padding, retrying and cutting off a text don't hide the one it was in.
"""

from __future__ import annotations

import meshcore_packets as build
import pytest

from sentinel_meshcore.store.direct_match import MessageArrival, is_packet_of_arrival, is_packet_passed_on

TWO_HOPS = b"\x01\x02"
SNR = 6.25


def packet(text: str = "hello", path: bytes = TWO_HOPS, route: int = build.FLOOD, **fields) -> bytes:
    return build.packet(build.TXT_MSG, build.direct_text(text, 0xBB, 0xAA, **fields), route, path)


def arrival(text: str = "hello", **fields) -> MessageArrival:
    return MessageArrival(**{"text_bytes": len(text.encode()), "hop_count": 2, "snr": SNR, **fields})


class TestPacketOfArrival:
    # The body has 5 bytes ahead of the text, so 11 more fill a block and 12 need another.
    @pytest.mark.parametrize(
        "text", ["", "hello", "x" * 9, "x" * 10, "x" * 11, "x" * 12, "caf\u00e9 \U0001f4e1", "x" * 148]
    )
    def test_knows_its_packet(self, text):
        assert is_packet_of_arrival(packet(text), SNR, arrival(text))

    def test_knows_a_packet_whose_attempt_number_fills_another_block(self):
        text = "x" * 11
        assert is_packet_of_arrival(packet(text, late_attempt=5), SNR, arrival(text))

    def test_counts_a_room_posts_author(self):
        text = "x" * 8
        post = packet(text, room_author=b"\xcc" * 4)
        assert is_packet_of_arrival(post, SNR, arrival(text, is_room_post=True))
        assert not is_packet_of_arrival(post, SNR, arrival(text))

    @pytest.mark.parametrize(
        "told",
        [
            pytest.param({"snr": 6.0}, id="another signal"),
            pytest.param({"hop_count": 1}, id="another number of hops"),
            pytest.param({"hop_count": None}, id="along a set route"),
            pytest.param({"text_bytes": 12}, id="a longer text"),
        ],
    )
    def test_refuses_another_packet(self, told):
        assert not is_packet_of_arrival(packet(), SNR, arrival(**told))

    def test_refuses_a_shorter_text(self):
        assert not is_packet_of_arrival(packet("x" * 40), SNR, arrival())

    def test_a_set_route_has_no_hop_count(self):
        along_route = packet(route=build.DIRECT, path=b"")
        assert is_packet_of_arrival(along_route, SNR, arrival(hop_count=None))
        assert not is_packet_of_arrival(along_route, SNR, arrival(hop_count=0))

    def test_older_firmware_tells_no_signal(self):
        assert is_packet_of_arrival(packet(), SNR, arrival(snr=None))
        assert not is_packet_of_arrival(packet(), None, arrival())

    def test_a_text_the_radio_cut_off_is_shorter_than_its_packet(self):
        whole = packet("x" * 160)
        assert is_packet_of_arrival(whole, SNR, arrival("x" * 149))
        assert not is_packet_of_arrival(whole, SNR, arrival("x" * 148))
        assert not is_packet_of_arrival(packet("x" * 100), SNR, arrival("x" * 149))


class TestPacketPassedOn:
    def test_knows_ours_by_its_length(self):
        assert is_packet_passed_on(packet("caf\u00e9"), "caf\u00e9")
        assert not is_packet_passed_on(packet("x" * 40), "hello")

    def test_a_flooded_packet_straight_from_its_sender_is_another_nodes(self):
        assert not is_packet_passed_on(packet(path=b""), "hello")

    def test_along_a_set_route_the_last_hop_leaves_no_path(self):
        assert is_packet_passed_on(packet(route=build.DIRECT, path=b""), "hello")
