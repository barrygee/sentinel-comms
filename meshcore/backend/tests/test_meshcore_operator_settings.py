"""The choices a host keeps with its settings (``operator_settings``, ``store.radio_changes``).

What matters: the document says what is in use, an edited one is carried out in full, and a
radio's own settings reach it once, now or when it next connects, unless a newer choice
was made meanwhile.
"""

from __future__ import annotations

import asyncio
import sqlite3

import pytest

from sentinel_meshcore.config import MeshcoreConfig
from sentinel_meshcore.container import MeshcoreContainer
from sentinel_meshcore.packet.channels import ChannelKey
from sentinel_meshcore.radio_reports import ReportedRadio
from sentinel_meshcore.sending.airtime import RadioSettings
from sentinel_meshcore.sending.outgoing import (
    ChannelTarget,
    OutcomeUnknownError,
    RadioRefusedError,
    ReadyRadio,
    SendingRefusedError,
)
from sentinel_meshcore.sources.companion import CompanionSource
from sentinel_meshcore.sources.supervisor import SourceSupervisor
from sentinel_meshcore.store.engine import create_mesh_engine

BASE_KEY, VAN_KEY = "ab" * 32, "cd" * 32
TEST_CHANNEL = ChannelKey("#test", bytes(range(16)))
PLACE = {"latitude": 54.9, "longitude": -1.6}
NO_PLACE = {"latitude": None, "longitude": None}


class FakeRadio(CompanionSource):
    """A companion connection that does what it is asked, and reports it as the real one does."""

    def __init__(self, container: MeshcoreContainer) -> None:
        self._container = container
        self.connected = True
        self.location: tuple[float, float] | None = None
        self.default_scope: str | None = ""
        self.given: list[tuple] = []
        self.failure: Exception | None = None
        self.leaves_on_failure = False

    def ready_radio(self):
        if not self.connected:
            return None
        channels = (ChannelTarget(1, TEST_CHANNEL),)
        return ReadyRadio(BASE_KEY, "Base", RadioSettings(869.618, 62.5, 8, 8), channels, (), self.default_scope)

    async def report(self) -> None:
        self._container.learn_channels([TEST_CHANNEL])
        await self._container.learn_radio(
            ReportedRadio(BASE_KEY, "Base", "ble", self.location, False, self.default_scope)
        )

    async def set_location(self, latitude, longitude):
        await self._take("location", (latitude, longitude))
        self.location = None if (latitude, longitude) == (0, 0) else (latitude, longitude)
        await self.report()

    async def set_default_scope(self, scope):
        await self._take("scope", scope)
        self.default_scope = scope
        await self.report()

    async def _take(self, *given) -> None:
        self.given.append(given)
        if self.failure is not None:
            self.connected = not self.leaves_on_failure
            raise self.failure


@pytest.fixture()
async def container(tmp_path):
    engine = create_mesh_engine(tmp_path / "mesh.db")
    companion = {"transport": "tcp", "tcpHost": "radio.lan"}
    container = MeshcoreContainer(engine, MeshcoreConfig.model_validate({"companion": companion}))
    await container.create_tables()
    yield container
    await container.operator_settings.stop()
    await engine.dispose()


@pytest.fixture()
async def radio(container, monkeypatch):
    """The Base radio, connected; the Van was connected before it."""
    radio = FakeRadio(container)
    monkeypatch.setattr(SourceSupervisor, "source_for", lambda _self, _config: radio)
    await container.learn_radio(ReportedRadio(VAN_KEY, "Van", "serial", (1.0, 2.0), False, None))
    await radio.report()
    await settle(container)
    return radio


async def settle(container) -> None:
    """Wait until nothing is being given to the radio."""
    async with asyncio.timeout(5):
        while container.operator_settings._tasks:
            await asyncio.gather(*container.operator_settings._tasks)


async def radios_of(container) -> dict[str, dict]:
    return {radio["name"]: radio for radio in (await container.operator_settings.document())["radios"]}


async def edit_base(container, **fields) -> None:
    """Edit the Base radio in the document, as a host's file would be."""
    radios = await radios_of(container)
    radios["Base"].update(fields)
    await container.operator_settings.apply({"radios": list(radios.values())})
    await settle(container)


async def still_waiting(container) -> dict:
    return dict(await container.operator_settings._radio_changes.waiting())


class TestTheDocument:
    async def test_is_empty_before_anything_is_chosen(self, container):
        assert await container.operator_settings.document() == {"scopes": [], "channelScopes": [], "radios": []}

    async def test_says_what_each_radio_keeps_in_order_of_their_keys(self, container, radio):
        assert (await container.operator_settings.document())["radios"] == [
            {"publicKey": BASE_KEY, "name": "Base", **NO_PLACE, "defaultScope": ""},
            {"publicKey": VAN_KEY, "name": "Van", "latitude": 1.0, "longitude": 2.0, "defaultScope": None},
        ]

    async def test_names_a_choice_by_its_channel(self, container, radio):
        scopes = container.operator_settings._scopes
        await scopes.add("wales")
        await scopes.choose(TEST_CHANNEL, "wales")
        [choice] = (await container.operator_settings.document())["channelScopes"]
        assert (choice["channel"], choice["scope"], len(choice["id"])) == ("#test", "wales", 64)
        # The id stands for the channel's key, and never gives it away.
        assert choice["id"] != TEST_CHANNEL.key.hex()


class TestScopes:
    async def test_an_edited_list_and_choices_replace_what_was_there(self, container):
        settings = container.operator_settings
        await settings.apply({"scopes": ["old"], "channelScopes": [{"channel": "Public", "scope": "old"}]})
        await settings.apply({"scopes": ["wales"], "channelScopes": [{"channel": "#test", "scope": "kent"}]})
        assert await settings.document() == {
            # One in use is always in the list.
            "scopes": ["kent", "wales"],
            "channelScopes": [{"channel": "#test", "scope": "kent"}],
            "radios": [],
        }

    async def test_a_part_left_out_stays(self, container):
        settings = container.operator_settings
        choice = {"channel": "#test", "scope": "kent"}
        await settings.apply({"scopes": ["wales"], "channelScopes": [choice]})
        await settings.apply({"scopes": ["wales", "york"]})
        assert (await settings.document())["channelScopes"] == [choice]
        await settings.apply({"channelScopes": []})
        assert (await settings.document())["scopes"] == ["kent", "wales", "york"]

    async def test_one_chosen_by_name_applies_until_another_is_chosen_here(self, container):
        scopes = container.operator_settings._scopes
        other = ChannelKey("#other", bytes(16))
        await container.operator_settings.apply(
            {"scopes": ["wales"], "channelScopes": [{"channel": "#test", "scope": "kent"}]}
        )
        assert await scopes.scopes_of([TEST_CHANNEL, other]) == ["kent", ""]
        await scopes.choose(TEST_CHANNEL, "wales")
        # Not two choices for one channel.
        assert [choice["scope"] for choice in await scopes.choices()] == ["wales"]
        await scopes.choose(TEST_CHANNEL, "")
        assert await scopes.scopes_of([TEST_CHANNEL]) == [""]

    async def test_a_choice_keeps_up_with_its_channels_name(self, container, radio):
        scopes = container.operator_settings._scopes
        await scopes.add("wales")
        await scopes.choose(ChannelKey("Before", TEST_CHANNEL.key), "wales")
        await radio.report()
        assert [choice["channel"] for choice in await scopes.choices()] == ["#test"]
        # One the radio doesn't have keeps the name it had.
        await scopes.name_channels([])
        assert [choice["channel"] for choice in await scopes.choices()] == ["#test"]


class TestARadiosSettings:
    async def test_reach_the_connected_radio_at_once_and_only_once(self, container, radio):
        await edit_base(container, **PLACE, defaultScope="wales")
        assert sorted(radio.given) == [("location", (54.9, -1.6)), ("scope", "wales")]
        assert await still_waiting(container) == {}
        # Unedited, there is nothing to give.
        await edit_base(container)
        assert len(radio.given) == 2

    async def test_no_location_is_given_as_the_firmwares_zeros(self, container, radio):
        await edit_base(container, **PLACE)
        await edit_base(container, **NO_PLACE)
        assert radio.given[-1] == ("location", (0.0, 0.0))
        assert (await radios_of(container))["Base"]["latitude"] is None

    async def test_wait_for_a_radio_that_is_away_and_show_meanwhile(self, container, radio):
        radio.connected = False
        await edit_base(container, **PLACE, defaultScope="wales")
        assert radio.given == []
        base = (await radios_of(container))["Base"]
        assert (base["latitude"], base["longitude"], base["defaultScope"]) == (54.9, -1.6, "wales")
        radio.connected = True
        await radio.report()
        await settle(container)
        assert sorted(radio.given) == [("location", (54.9, -1.6)), ("scope", "wales")]
        assert await still_waiting(container) == {}

    async def test_are_given_to_no_other_radio(self, container, radio):
        radios = await radios_of(container)
        radios["Van"].update(latitude=10, longitude=20)
        await container.operator_settings.apply({"radios": list(radios.values())})
        await settle(container)
        assert radio.given == []
        assert await still_waiting(container) == {(VAN_KEY, "location"): [10, 20]}

    async def test_edited_back_no_longer_wait(self, container, radio):
        radio.connected = False
        await edit_base(container, **PLACE)
        await edit_base(container, **NO_PLACE)
        assert await still_waiting(container) == {}

    async def test_an_unknown_default_scope_changes_nothing(self, container, radio):
        await edit_base(container, defaultScope=None)
        assert radio.given == []

    async def test_a_refused_one_goes_back_to_what_the_radio_has(self, container, radio, caplog):
        radio.failure = RadioRefusedError("The radio refused it.")
        await edit_base(container, **PLACE)
        assert (await radios_of(container))["Base"]["latitude"] is None
        assert await still_waiting(container) == {}
        assert "The radio refused it." in caplog.text

    @pytest.mark.parametrize(
        ("failure", "leaves"),
        [(OutcomeUnknownError("perhaps"), False), (RadioRefusedError("gone"), True)],
    )
    async def test_one_it_may_not_have_got_is_tried_again_when_it_connects(self, container, radio, failure, leaves):
        radio.failure, radio.leaves_on_failure = failure, leaves
        await edit_base(container, **PLACE)
        assert await still_waiting(container) == {(BASE_KEY, "location"): [54.9, -1.6]}
        radio.failure, radio.connected = None, True
        await radio.report()
        await settle(container)
        assert radio.location == (54.9, -1.6)
        assert await still_waiting(container) == {}


class TestRemovedRadios:
    async def test_one_that_is_away_is_forgotten_with_what_waited_for_it(self, container, radio):
        radios = await radios_of(container)
        radios["Van"].update(latitude=10, longitude=20)
        await container.operator_settings.apply({"radios": list(radios.values())})
        await container.operator_settings.apply({"radios": []})
        await settle(container)
        # The connected one stays.
        assert list(await radios_of(container)) == ["Base"]
        assert await still_waiting(container) == {}

    async def test_one_never_connected_is_left_out(self, container, radio):
        radios = [*(await radios_of(container)).values()]
        stranger = {"publicKey": "ef" * 32, "name": "Stranger", **PLACE, "defaultScope": "wales"}
        await container.operator_settings.apply({"radios": [*radios, stranger]})
        await settle(container)
        assert list(await radios_of(container)) == ["Base", "Van"]
        assert await still_waiting(container) == {}


class TestChoicesMadeInTheApp:
    @pytest.fixture()
    async def token(self, container):
        return await container.sender.login.change("", "barney", "long enough")

    @pytest.fixture()
    def told(self, container, radio):
        """How often the host was told."""
        told: list[int] = []

        async def note() -> None:
            told.append(1)

        container.operator_settings.on_change = note
        return told

    async def test_each_tells_the_host(self, container, token, told):
        sender = container.sender
        for choose in (
            lambda: sender.add_scope(token, "wales"),
            lambda: sender.choose_scope(token, 1, "#test", "wales"),
            lambda: sender.choose_scope(token, 1, "#test", ""),
            lambda: sender.remove_scope(token, "wales"),
            lambda: sender.forget_radio(token, VAN_KEY),
        ):
            told.clear()
            await choose()
            assert told == [1]

    async def test_a_radio_reporting_itself_tells_the_host(self, container, radio, told):
        await radio.report()
        await settle(container)
        assert told == [1]

    async def test_are_newer_than_what_waits(self, container, radio, token):
        changes = container.operator_settings._radio_changes
        await changes.put(BASE_KEY, "location", [1, 1])
        await changes.put(BASE_KEY, "default_scope", "old")
        await container.sender.set_location(token, BASE_KEY, (5.0, 6.0))
        await container.sender.set_default_scope(token, "wales")
        await settle(container)
        assert (radio.location, radio.default_scope) == ((5.0, 6.0), "wales")
        assert await still_waiting(container) == {}

    async def test_forgetting_a_radio_forgets_what_waits_for_it(self, container, radio, token):
        changes = container.operator_settings._radio_changes
        await changes.put(VAN_KEY, "location", [1, 1])
        await container.sender.forget_radio(token, VAN_KEY)
        assert await still_waiting(container) == {}

    async def test_a_default_scope_needs_a_connected_radio(self, container, radio, token):
        radio.connected = False
        with pytest.raises(SendingRefusedError):
            await container.sender.set_default_scope(token, "wales")
        assert radio.given == []


async def test_stopping_leaves_the_rest_for_the_next_start(container, radio):
    asked = asyncio.Event()

    async def never_answers(_latitude, _longitude):
        asked.set()
        await asyncio.Event().wait()

    radio.set_location = never_answers
    radios = await radios_of(container)
    radios["Base"].update(PLACE)
    await container.operator_settings.apply({"radios": list(radios.values())})
    async with asyncio.timeout(5):
        await asked.wait()
        await container.operator_settings.stop()
    assert await still_waiting(container) == {(BASE_KEY, "location"): [54.9, -1.6]}


async def test_tables_from_before_these_settings_gain_their_columns_and_keep_their_rows(tmp_path):
    database = tmp_path / "older.db"
    with sqlite3.connect(database) as connection:
        connection.executescript(
            f"""
            CREATE TABLE mesh_channel_scopes (channel_id VARCHAR PRIMARY KEY NOT NULL, scope VARCHAR NOT NULL);
            INSERT INTO mesh_channel_scopes VALUES ('{"12" * 32}', 'wales');
            CREATE TABLE mesh_radios (
                public_key VARCHAR PRIMARY KEY NOT NULL, name VARCHAR NOT NULL, transport VARCHAR NOT NULL,
                latitude FLOAT, longitude FLOAT, shares_location BOOLEAN NOT NULL, last_connected_ms INTEGER NOT NULL
            );
            INSERT INTO mesh_radios VALUES ('{VAN_KEY}', 'Van', 'ble', 1.0, 2.0, 0, 5);
            """
        )
    connection.close()
    engine = create_mesh_engine(database)
    container = MeshcoreContainer(engine, MeshcoreConfig())
    # Twice, as every start does it.
    await container.create_tables()
    await container.create_tables()
    document = await container.operator_settings.document()
    await engine.dispose()
    assert document["channelScopes"] == [{"channel": "", "scope": "wales", "id": "12" * 32}]
    assert document["radios"] == [
        {"publicKey": VAN_KEY, "name": "Van", "latitude": 1.0, "longitude": 2.0, "defaultScope": None}
    ]
