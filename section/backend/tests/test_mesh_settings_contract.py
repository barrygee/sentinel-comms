"""Core's rules for the ``comms.mesh*`` settings and the MeshCore package's own are two copies that must agree.

Core can't import the package, so each checks for itself. From the platform's
``test_mesh_brokers.py``, ``test_mesh_companion.py`` and ``test_mesh_choices.py``.
"""

import pytest
from backend.platform import mesh_choices
from backend.platform.mesh_brokers import validated_mesh_brokers
from backend.platform.mesh_companion import validated_mesh_companion
from sentinel_meshcore.config import MeshcoreConfig
from sentinel_meshcore.sending import scopes

BLUETOOTH = {"transport": "ble", "bleAddress": "AA:BB:CC:DD:EE:FF"}
SERIAL = {"transport": "serial", "serialDevice": "/dev/ttyUSB0"}
NETWORK = {"transport": "tcp", "tcpHost": "192.168.1.30"}


def broker(**fields) -> dict:
    return {"id": "lan", "host": "192.168.1.20", **fields}


class TestBrokers:
    @pytest.mark.parametrize(
        "fields",
        [
            {"host": "[fd00::1]"},
            {"host": "fd00::1"},
            {"port": 1},
            {"port": 65535},
            {"topic": "#"},
            {"topic": "meshcore/EU/#"},
            {"transport": "wss", "websocketPath": "/"},
        ],
    )
    def test_what_core_accepts_the_mesh_package_accepts_too(self, fields):
        # Two copies of the contract (core can't import the package): they must agree.
        brokers = validated_mesh_brokers([broker(**fields)])
        assert MeshcoreConfig.model_validate({"brokers": brokers}).has_source


class TestCompanion:
    @pytest.mark.parametrize(
        "radio",
        [
            BLUETOOTH,
            {**BLUETOOTH, "bleAddress": "12345678-ABCD-ABCD-ABCD-1234567890AB"},
            SERIAL,
            {**SERIAL, "serialDevice": "/dev/serial/by-id/usb-Heltec_T096:1"},
            NETWORK,
            {**NETWORK, "tcpPort": 65535},
        ],
    )
    def test_what_core_accepts_the_mesh_package_accepts_too(self, radio):
        # Two copies of the contract (core can't import the package): they must agree.
        companion = validated_mesh_companion(radio)
        assert MeshcoreConfig.model_validate({"companion": companion}).has_source


def test_the_limits_are_those_of_the_mesh_code():
    assert mesh_choices.MAX_SCOPES == scopes.MAX_SCOPES
    assert mesh_choices._MAX_SCOPE_BYTES == scopes.MAX_SCOPE_BYTES
