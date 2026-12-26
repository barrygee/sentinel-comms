"""COMMS's host for the MeshCore live map (ADR 0012).

The MeshCore code is the self-contained `sentinel_meshcore` package; this module
is the Sentinel side of it. It turns the ``comms.mesh*`` settings into a
:class:`~sentinel_meshcore.config.MeshcoreConfig`, keeps the one container COMMS
runs, and re-reads the settings when they change. Its ``mesh_*`` tables live in the
same database as COMMS's own. The router is mounted under
``/api/comms/mesh`` by :mod:`sentinel_comms.router`.
"""

from __future__ import annotations

import asyncio
import logging
from contextvars import ContextVar
from typing import Any

from backend.database import AsyncSessionLocal, engine
from backend.platform.bus import bus
from backend.platform.settings_client import write_setting
from backend.utils import domain_settings_map
from pydantic import ValidationError
from sentinel_meshcore.api.router import create_meshcore_router
from sentinel_meshcore.config import MeshcoreConfig
from sentinel_meshcore.container import MeshcoreContainer

logger = logging.getLogger(__name__)

# The COMMS settings that make up the MeshCore configuration, and the field each fills.
_SETTING_FIELDS: dict[str, str] = {
    "meshCompanion": "companion",
    "meshBrokers": "brokers",
    "meshChannelKeys": "channelKeys",
    "meshRetentionMinutes": "retentionMinutes",
}

# The COMMS settings that mirror the choices kept in the mesh tables, and the part of the document each holds.
_MIRRORED_FIELDS: dict[str, str] = {
    "meshScopes": "scopes",
    "meshChannelScopes": "channelScopes",
    "meshRadios": "radios",
}

container = MeshcoreContainer(engine)
router = create_meshcore_router(container)


def config_document(settings_map: dict[str, Any]) -> dict[str, Any]:
    """The MeshCore configuration document the ``comms.mesh*`` settings describe (unset keys left out)."""
    document: dict[str, Any] = {}
    for setting_key, field_name in _SETTING_FIELDS.items():
        value = settings_map.get(f"comms.{setting_key}")
        if value is not None:
            document[field_name] = value
    return document


def apply_settings(settings_map: dict[str, Any]) -> None:
    """Give the container the configuration the settings describe, or record why it can't be used.

    COMMS switched off means nothing listens, whatever the mesh settings say; how long to
    keep what was already heard still applies.
    """
    try:
        config = MeshcoreConfig.model_validate(config_document(settings_map))
        container.apply_config(config, listening=bool(settings_map.get("comms.enabled", True)))
    except ValidationError as exc:
        error = "; ".join(f"{'.'.join(str(part) for part in issue['loc'])}: {issue['msg']}" for issue in exc.errors())
        logger.warning("COMMS: the MeshCore settings can't be used: %s", error)
        container.refuse_config(error)


async def reload_settings() -> None:
    """Re-read the ``comms.mesh*`` settings (through core) and apply them."""
    async with AsyncSessionLocal() as db:
        apply_settings(await domain_settings_map("comms", db))
    await container.forget_removed_sources()


# What each mirrored setting was last given or taken from, so that saving one isn't taken for an edit of it.
_mirrored: dict[str, Any] = {}
_mirroring = asyncio.Lock()
# True in the task that is saving them: each write announces itself to this very module.
_is_saving: ContextVar[bool] = ContextVar("comms_mesh_is_saving", default=False)


async def save_choices() -> None:
    """Write the scopes and the radios' own settings to the ``comms.mesh*`` settings, where they changed."""
    async with _mirroring, AsyncSessionLocal() as db:
        saving = _is_saving.set(True)
        try:
            document = await container.operator_settings.document()
            for setting_key, field_name in _MIRRORED_FIELDS.items():
                value = document[field_name]
                previous = _mirrored.get(setting_key)
                if previous == value:
                    continue
                # First, as writing it announces it.
                _mirrored[setting_key] = value
                try:
                    await write_setting(db, "comms", setting_key, value)
                except Exception:
                    _mirrored[setting_key] = previous
                    raise
        finally:
            _is_saving.reset(saving)


async def take_edited_choices() -> None:
    """Carry out what was edited in the settings, by hand in the config file or by an upload of one.

    A setting that is null was never written, so what the mesh tables hold is saved to it instead.
    """
    async with AsyncSessionLocal() as db:
        settings_map = await domain_settings_map("comms", db)
    edited: dict[str, Any] = {}
    for setting_key, field_name in _MIRRORED_FIELDS.items():
        value = settings_map.get(f"comms.{setting_key}")
        if value is not None and value != _mirrored.get(setting_key):
            edited[field_name] = value
        _mirrored[setting_key] = value
    if edited:
        await container.operator_settings.apply(edited)
    elif None not in (settings_map.get(f"comms.{setting_key}") for setting_key in _MIRRORED_FIELDS):
        return
    await save_choices()


async def _save_choices_safely() -> None:
    """A choice is made and in use even when the settings can't be written just now."""
    try:
        await save_choices()
    except Exception:
        logger.warning("COMMS: could not save the MeshCore choices to the settings", exc_info=True)


container.operator_settings.on_change = _save_choices_safely


async def _on_settings_changed(payload: dict) -> None:
    if set(_MIRRORED_FIELDS) & set(payload.get("keys", ())) and not _is_saving.get():
        try:
            await take_edited_choices()
        except Exception:
            logger.warning("COMMS: could not carry out the edited MeshCore choices", exc_info=True)
    if {"enabled", *_SETTING_FIELDS} & set(payload.get("keys", ())):
        try:
            await reload_settings()
        except Exception:  # core unreachable: keep the configuration in force
            logger.warning("COMMS: could not re-read the MeshCore settings", exc_info=True)


# Registered at import time, like every other subscriber (tests skip lifespan).
bus.subscribe("settings.changed.comms", _on_settings_changed)
