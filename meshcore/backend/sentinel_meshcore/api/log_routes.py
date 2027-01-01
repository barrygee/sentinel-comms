"""The log: packets by sender, receiver and path, and the readable messages."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from sentinel_meshcore.api.parameters import (
    Limit,
    NameFilter,
    OwnRadioKeys,
    PacketHash,
    PacketTypeName,
    PublicKeyFilter,
    SinceMs,
)
from sentinel_meshcore.container import MeshcoreContainer
from sentinel_meshcore.store.mesh_reader import PacketCriteria
from sentinel_meshcore.views import MessageView, PacketDetailView, PacketView


class PacketsResponse(BaseModel):
    """Packets, latest heard first."""

    packets: list[PacketView]
    has_more: bool = Field(serialization_alias="hasMore", description="Older packets may match too")
    next_until: int | None = Field(
        serialization_alias="nextUntil",
        description="The `until` to ask for the older ones with; they may include some already listed",
    )


class MessagesResponse(BaseModel):
    """Readable messages, newest first."""

    messages: list[MessageView]


def create_log_router(container: MeshcoreContainer) -> APIRouter:
    """Build the routes behind the live log."""
    router = APIRouter()

    @router.get("/packets", response_model=PacketsResponse)
    async def list_packets(
        node: PublicKeyFilter = None,
        sender: PublicKeyFilter = None,
        sender_name: Annotated[NameFilter, Query(alias="senderName")] = None,
        receiver: PublicKeyFilter = None,
        via: PublicKeyFilter = None,
        observer: PublicKeyFilter = None,
        outbound_from: Annotated[OwnRadioKeys, Query(alias="outboundFrom")] = None,
        inbound_to: Annotated[OwnRadioKeys, Query(alias="inboundTo")] = None,
        packet_type: Annotated[list[PacketTypeName] | None, Query(alias="type", max_length=16)] = None,
        since: SinceMs = None,
        until: SinceMs = None,
        limit: Limit = 100,
    ) -> PacketsResponse:
        """The latest packets that meet every filter given, each with the first hearing that does.

        ``node`` is one with any part in a packet: it sent it, passed it on, was to
        receive it or heard it. ``sender`` is the node a packet came from, and ``senderName`` the name a
        channel message's sender claims (given both, either will do).
        ``receiver`` is the node it is for, or one that heard it. ``via`` is a
        repeater on its path. Packets often name nodes by a byte or two of their
        key: one that may well be the node asked for is included, marked ambiguous.

        ``outboundFrom`` and ``inboundTo`` are the operator's own radios, and any one of
        them will do: a packet one of the first sent, or that came in to one of the second, which is one
        addressed to it or a readable channel message it heard from someone else.
        """
        result = await container.packet_log.search(
            PacketCriteria(
                payload_types=tuple(kind.value for kind in packet_type or ()),
                since_ms=since,
                until_ms=until,
                sender_key=sender,
                sender_name=sender_name,
                receiver_key=receiver,
                via_key=via,
                observer_key=observer,
                node_key=node,
                outbound_from_keys=tuple(outbound_from or ()),
                inbound_to_keys=tuple(inbound_to or ()),
            ),
            limit,
        )
        return PacketsResponse(
            packets=[PacketView.of(logged) for logged in result.packets],
            has_more=result.next_until_ms is not None,
            next_until=result.next_until_ms,
        )

    @router.get("/packets/{packet_hash}", response_model=PacketDetailView)
    async def get_packet(packet_hash: PacketHash) -> PacketDetailView:
        """One packet: its decoded payload, and every hearing with its route and raw bytes."""
        logged = await container.packet_log.find(packet_hash)
        if logged is None:
            raise HTTPException(status_code=404, detail="no such packet")
        return PacketDetailView.of(logged)

    @router.get("/messages", response_model=MessagesResponse)
    async def list_messages(channel: NameFilter = None, since: SinceMs = None, limit: Limit = 100) -> MessagesResponse:
        """The readable messages, on every channel or one."""
        messages = await container.reader.messages(channel, since, limit)
        passed_on = await container.reader.passed_on(messages)
        return MessagesResponse(
            messages=[MessageView.of(message, passed_on=message.id in passed_on) for message in messages]
        )

    return router
