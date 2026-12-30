"""COMMS's host for the MeshCore live map (``sentinel_comms.services.mesh``).

What matters: the ``comms.mesh*`` settings become the package's configuration,
and a change reaches it live (through the settings bus) without a restart; a
bad value is refused with a reason the operator can act on and leaves no
sources rather than a half-applied set; COMMS switched off means nothing
listens; a failed re-read keeps the configuration in force; and the status
endpoint is served under ``/api/comms/mesh``.
"""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path

import pytest
from backend import config as backend_config
from backend.platform.bus import bus
from backend.platform.security.access import AccessRules
from backend.platform.security.policy import GuardPolicy
from backend.platform.settings_client import write_setting
from sentinel_meshcore.config import MeshcoreConfig
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import sessionmaker

from sentinel_comms.services import mesh

SHIPPED_POLICY = Path(backend_config.__file__).parent / "security" / "guard-policy.json"
BROKER = {"id": "lan", "host": "192.168.1.20", "label": "Shed observer"}


@pytest.fixture(autouse=True)
def fresh_container():
    """Every test starts from an empty, accepted configuration, and leaves it so."""
    mesh.container.apply_config(MeshcoreConfig())
    yield
    mesh.container.apply_config(MeshcoreConfig())


class TestConfigDocument:
    def test_maps_each_setting_to_its_field_and_leaves_unset_ones_out(self):
        document = mesh.config_document(
            {
                "comms.meshCompanion": None,
                "comms.meshBrokers": [BROKER],
                "comms.meshChannelKeys": [],
                "comms.meshRetentionMinutes": 12,
                "comms.aprsKissServer": "ignored",
            }
        )
        assert document == {"brokers": [BROKER], "channelKeys": [], "retentionMinutes": 12}

    def test_no_settings_give_an_empty_document(self):
        assert mesh.config_document({}) == {}


class TestApplySettings:
    def test_valid_settings_are_applied(self):
        mesh.apply_settings({"comms.enabled": True, "comms.meshBrokers": [BROKER]})
        assert mesh.container.config.has_source is True
        assert mesh.container.config_error is None

    def test_comms_switched_off_means_nothing_listens(self):
        mesh.apply_settings({"comms.enabled": False, "comms.meshBrokers": [BROKER]})
        assert [status.state for status in mesh.container.source_statuses()] == ["disabled"]
        assert mesh.container.config_error is None

    def test_comms_switched_off_still_keeps_history_as_long_as_asked(self):
        mesh.apply_settings({"comms.enabled": False, "comms.meshRetentionMinutes": 20160})
        assert mesh.container.config.retention_minutes == 20160

    def test_missing_enabled_key_counts_as_on(self):
        mesh.apply_settings({"comms.meshBrokers": [BROKER]})
        assert mesh.container.config.has_source is True

    def test_invalid_settings_are_refused_with_where_and_why(self, caplog):
        mesh.apply_settings({"comms.meshBrokers": [BROKER]})
        with caplog.at_level(logging.WARNING):
            mesh.apply_settings(
                {"comms.meshBrokers": [{"id": "bad", "host": "http://x/y"}], "comms.meshRetentionMinutes": 0}
            )
        error = mesh.container.config_error
        assert error is not None
        assert "brokers.0.host" in error and "without a scheme" in error
        assert "retentionMinutes" in error
        # The earlier good broker is not kept alongside the refusal.
        assert mesh.container.config.has_source is False
        assert "can't be used" in caplog.text


class TestReload:
    @pytest.fixture()
    def settings_on_test_engine(self, monkeypatch, test_engine, db_setup):
        monkeypatch.setattr(
            mesh, "AsyncSessionLocal", sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)
        )

    async def test_reads_the_stored_settings(self, monkeypatch):
        seen: list[str] = []

        class FakeSession:
            async def __aenter__(self):
                return "session"

            async def __aexit__(self, *exc_info):
                return False

        async def fake_settings_map(namespace, db):
            seen.append(f"{namespace}:{db}")
            return {"comms.meshBrokers": [BROKER]}

        monkeypatch.setattr(mesh, "AsyncSessionLocal", FakeSession)
        monkeypatch.setattr(mesh, "domain_settings_map", fake_settings_map)
        await mesh.reload_settings()
        assert seen == ["comms:session"]
        assert mesh.container.config.has_source is True

    @pytest.mark.parametrize(
        "key", ["meshBrokers", "meshCompanion", "meshChannelKeys", "meshRetentionMinutes", "enabled"]
    )
    async def test_a_change_to_a_mesh_key_or_enabled_reloads(self, monkeypatch, key):
        reloads: list[int] = []

        async def counting_reload():
            reloads.append(1)

        monkeypatch.setattr(mesh, "reload_settings", counting_reload)
        await bus.publish("settings.changed.comms", {"keys": [key]})
        assert reloads == [1]

    async def test_a_change_to_another_comms_key_does_not_reload(self, monkeypatch):
        reloads: list[int] = []

        async def counting_reload():
            reloads.append(1)

        monkeypatch.setattr(mesh, "reload_settings", counting_reload)
        await bus.publish("settings.changed.comms", {"keys": ["aprsKissServer"]})
        await bus.publish("settings.changed.comms", {})
        assert reloads == []

    async def test_a_failed_reload_keeps_the_configuration_in_force(self, monkeypatch, caplog):
        mesh.apply_settings({"comms.meshBrokers": [BROKER]})

        async def failing_reload():
            raise RuntimeError("core is down")

        monkeypatch.setattr(mesh, "reload_settings", failing_reload)
        with caplog.at_level(logging.WARNING):
            await bus.publish("settings.changed.comms", {"keys": ["meshBrokers"]})
        assert mesh.container.config.has_source is True
        assert "could not re-read the MeshCore settings" in caplog.text

    def test_saving_a_setting_reaches_the_status_endpoint(self, client, settings_on_test_engine):
        headers = {"Sec-Fetch-Site": "same-origin"}
        before = client.get("/api/comms/mesh/status", headers=headers).json()
        assert (before["configured"], before["configError"], before["sources"]) == (False, None, [])
        assert client.put("/api/settings/comms/meshBrokers", json={"value": [BROKER]}).status_code == 200
        body = client.get("/api/comms/mesh/status", headers=headers).json()
        assert body["configured"] is True
        assert body["sources"] == [
            {
                "id": "mqtt:lan",
                "kind": "mqtt",
                "label": "Shed observer",
                "state": "connecting",
                "error": None,
                "packets": 0,
                "lastPacketAt": None,
                "nextAttemptAt": None,
                "passwordSet": False,
                "condition": None,
            }
        ]

        # Core refuses a bad list, so the brokers in force stay as they were.
        refused = client.put("/api/settings/comms/meshBrokers", json={"value": [{"id": "x", "host": "http://x/"}]})
        assert refused.status_code == 400
        assert client.get("/api/comms/mesh/status", headers=headers).json() == body

    async def test_forgets_the_passwords_of_removed_brokers(self, monkeypatch, settings_on_test_engine):
        forgotten: list[list[str]] = []

        async def forget_removed_sources():
            forgotten.append([broker.id for broker in mesh.container.config.brokers])

        mesh.apply_settings({"comms.meshBrokers": [BROKER]})
        monkeypatch.setattr(mesh.container, "forget_removed_sources", forget_removed_sources)
        await mesh.reload_settings()
        # Once the new list, here empty, is in force.
        assert forgotten == [[]]


class TestMirroredChoices:
    """The scopes and radio settings, kept the same in the mesh tables and in the settings."""

    CHOSEN = {"scopes": ["wales"], "channelScopes": [], "radios": []}

    @pytest.fixture(autouse=True)
    def mesh_choices(self, monkeypatch, test_engine, db_setup):
        """What the mesh tables hold, and what they were asked to take over."""
        sessions = sessionmaker(bind=test_engine, class_=AsyncSession, expire_on_commit=False)
        monkeypatch.setattr(mesh, "AsyncSessionLocal", sessions)
        monkeypatch.setattr(mesh, "_mirrored", {})
        self.sessions = sessions
        self.chosen = dict(self.CHOSEN)
        self.applied: list[dict] = []

        async def document():
            return dict(self.chosen)

        async def apply(edited):
            self.applied.append(edited)
            self.chosen.update(edited)

        monkeypatch.setattr(mesh.container.operator_settings, "document", document)
        monkeypatch.setattr(mesh.container.operator_settings, "apply", apply)

    async def stored(self) -> dict:
        async with self.sessions() as db:
            settings_map = await mesh.domain_settings_map("comms", db)
        return {key: settings_map.get(f"comms.{key}") for key in mesh._MIRRORED_FIELDS}

    async def write(self, key: str, value) -> None:
        async with self.sessions() as db:
            await write_setting(db, "comms", key, value)

    async def test_a_choice_is_saved_without_being_taken_for_an_edit(self):
        # Saving announces itself, which must neither wait for the save nor apply it again.
        async with asyncio.timeout(5):
            await mesh.container.operator_settings.notify()
        assert await self.stored() == {"meshScopes": ["wales"], "meshChannelScopes": [], "meshRadios": []}
        assert self.applied == []

    async def test_only_what_changed_is_written(self, monkeypatch):
        await mesh.save_choices()
        written: list[str] = []

        async def note_write(_db, _namespace, key, _value):
            written.append(key)

        monkeypatch.setattr(mesh, "write_setting", note_write)
        await mesh.save_choices()
        assert written == []
        self.chosen["scopes"] = ["kent"]
        await mesh.save_choices()
        assert written == ["meshScopes"]

    async def test_one_that_cannot_be_saved_is_tried_again(self, monkeypatch, caplog):
        async def failing_write(*_arguments):
            raise RuntimeError("core is down")

        with monkeypatch.context() as patch:
            patch.setattr(mesh, "write_setting", failing_write)
            await mesh.container.operator_settings.notify()
        assert "could not save the MeshCore choices" in caplog.text
        await mesh.container.operator_settings.notify()
        assert (await self.stored())["meshScopes"] == ["wales"]

    async def test_an_edited_setting_is_carried_out_alone(self):
        await mesh.save_choices()
        await self.write("meshScopes", ["kent"])
        assert self.applied == [{"scopes": ["kent"]}]

    async def test_what_the_mesh_did_not_take_over_is_put_back(self, monkeypatch):
        await mesh.save_choices()

        async def refuse(_edited):
            return None

        monkeypatch.setattr(mesh.container.operator_settings, "apply", refuse)
        await self.write("meshScopes", ["kent"])
        assert (await self.stored())["meshScopes"] == ["wales"]

    async def test_settings_never_written_take_what_the_mesh_holds(self):
        await self.write("meshScopes", None)
        assert self.applied == []
        assert await self.stored() == {"meshScopes": ["wales"], "meshChannelScopes": [], "meshRadios": []}

    async def test_at_a_start_the_settings_win_and_are_not_applied_twice(self):
        await mesh.save_choices()
        mesh._mirrored.clear()
        await mesh.take_edited_choices()
        assert self.applied == [{"scopes": ["wales"], "channelScopes": [], "radios": []}]
        await mesh.take_edited_choices()
        assert len(self.applied) == 1

    async def test_an_edit_that_fails_is_logged_and_the_other_settings_still_apply(self, monkeypatch, caplog):
        async def failing_apply(_edited):
            raise RuntimeError("database is locked")

        reloads: list[int] = []

        async def counting_reload():
            reloads.append(1)

        await mesh.save_choices()
        monkeypatch.setattr(mesh.container.operator_settings, "apply", failing_apply)
        monkeypatch.setattr(mesh, "reload_settings", counting_reload)
        await self.write("meshScopes", ["kent"])
        await bus.publish("settings.changed.comms", {"keys": ["meshScopes", "meshBrokers"]})
        assert reloads == [1]
        assert "could not carry out the edited MeshCore choices" in caplog.text


class TestGuardRule:
    def test_only_a_same_origin_browser_may_save_a_brokers_password(self):
        """The shipped policy, not the test one: the endpoint has a rule of its own."""
        policy = GuardPolicy.model_validate_json(SHIPPED_POLICY.read_text(encoding="utf-8"))
        rule = AccessRules(policy, "sentinel").explicit_rule_for("PUT", "/api/comms/mesh/brokers/{broker_id}/password")
        assert rule is not None
        assert (rule.rule.access, rule.rule.group) == (["browser"], "settings_write")
