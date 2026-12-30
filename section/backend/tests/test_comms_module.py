"""Comms's lifecycle, from the platform's test_modules_lifecycle.py before the sections got repos of their own."""

import asyncio
import logging
from types import SimpleNamespace

import pytest

from sentinel_comms import module as comms


class _FakeFeed:
    """Stands in for the KISS TNC feed, recording start/stop/wake."""

    def __init__(self) -> None:
        self.started = 0
        self.stopped = 0
        self.woken = 0

    def wake(self) -> None:
        self.woken += 1

    async def start(self) -> None:
        self.started += 1

    async def stop(self) -> None:
        self.stopped += 1


class TestCommsModule:
    @pytest.fixture(autouse=True)
    def no_leftover_task(self, monkeypatch):
        monkeypatch.setattr(comms, "_cleanup_task", None)
        monkeypatch.setattr(comms, "_receiver_task", None)

    @pytest.fixture(autouse=True)
    def fake_feed_and_receiver(self, monkeypatch):
        """Keep the lifecycle off the network, the radio hub and core's settings."""
        feed = _FakeFeed()
        monkeypatch.setattr(comms, "aprs_kiss_feed", feed)
        reconciles: list[bool] = []

        async def reconcile_now() -> bool:
            outcome = self.reconcile_outcomes.pop(0) if self.reconcile_outcomes else True
            reconciles.append(outcome)
            return outcome

        self.reconcile_outcomes: list[bool] = []
        monkeypatch.setattr(comms.aprs_receiver, "reconcile_now", reconcile_now)
        self.mesh_reloads = 0

        async def reload_mesh_settings() -> None:
            self.mesh_reloads += 1

        monkeypatch.setattr(comms.mesh, "reload_settings", reload_mesh_settings)
        self.edits_taken_after: list[int] = []

        async def take_edited_choices() -> None:
            self.edits_taken_after.append(self.mesh_reloads)

        monkeypatch.setattr(comms.mesh, "take_edited_choices", take_edited_choices)
        self.feed = feed
        self.reconciles = reconciles

    async def reconciled(self, *, times: int) -> None:
        """Wait until the background task has reconciled `times` times."""

        async def enough() -> None:
            while len(self.reconciles) < times:
                await asyncio.sleep(0)

        await asyncio.wait_for(enough(), timeout=1)

    async def test_start_reads_the_meshcore_settings_once_then_takes_edited_choices(self, monkeypatch):
        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", lambda now_ms: asyncio.sleep(0))
        await comms.lifecycle.start()
        assert self.mesh_reloads == 1
        assert self.edits_taken_after == [1]
        await comms.lifecycle.stop()

    async def test_prepare_creates_the_comms_and_meshcore_tables(self, monkeypatch):
        created: list[str] = []

        async def create_comms_tables() -> None:
            created.append("comms")

        async def create_mesh_tables() -> None:
            created.append("mesh")

        monkeypatch.setattr(comms, "create_comms_tables", create_comms_tables)
        monkeypatch.setattr(comms.mesh.container, "create_tables", create_mesh_tables)
        await comms.lifecycle.prepare()
        assert created == ["comms", "mesh"]

    async def test_meshcore_pruning_runs_only_between_start_and_stop(self, monkeypatch):
        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", lambda now_ms: asyncio.sleep(0))
        calls: list[str] = []

        async def start_mesh() -> None:
            # After the settings are read, so the first prune uses the operator's retention.
            calls.append(f"start after {self.mesh_reloads} reload")

        async def stop_mesh() -> None:
            calls.append("stop")

        monkeypatch.setattr(comms.mesh.container, "start", start_mesh)
        monkeypatch.setattr(comms.mesh.container, "stop", stop_mesh)
        await comms.lifecycle.start()
        assert calls == ["start after 1 reload"]
        await comms.lifecycle.stop()
        assert calls == ["start after 1 reload", "stop"]

    async def test_unreadable_meshcore_settings_do_not_stop_comms_starting(self, monkeypatch, caplog):
        """Core's settings can be unreachable at start: the mesh is left with no
        sources, and the KISS feed and receiver still start."""
        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", lambda now_ms: asyncio.sleep(0))

        async def failing_reload() -> None:
            raise RuntimeError("core is down")

        monkeypatch.setattr(comms.mesh, "reload_settings", failing_reload)
        with caplog.at_level(logging.WARNING):
            await comms.lifecycle.start()
        assert "could not read the MeshCore settings" in caplog.text
        assert self.feed.started == 1
        await self.reconciled(times=1)
        assert self.reconciles == [True]
        await comms.lifecycle.stop()

    async def test_start_starts_the_feed_and_reconciles_the_receiver_once(self, monkeypatch):
        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", lambda now_ms: asyncio.sleep(0))
        await comms.lifecycle.start()
        assert self.feed.started == 1
        # The reconcile runs in the background, whose task then waits to check again.
        await self.reconciled(times=1)
        assert self.reconciles == [True]
        assert not comms._receiver_task.done()
        await comms.lifecycle.stop()
        assert self.feed.stopped == 1

    def test_wake_lets_go_of_every_connection_for_shutdown(self, monkeypatch):
        woken: list[str] = []
        monkeypatch.setattr(comms, "aprs_kiss_feed", SimpleNamespace(wake=lambda: woken.append("kiss")))
        monkeypatch.setattr(comms.mesh, "container", SimpleNamespace(wake=lambda: woken.append("mesh")))
        comms.lifecycle.wake()
        assert woken == ["kiss", "mesh"]

    async def test_a_failed_startup_reconcile_is_retried_until_it_works(self, monkeypatch):
        """Comms can start before core or the radio hub; the receiver must still
        be put right without waiting for a settings change."""
        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", lambda now_ms: asyncio.sleep(0))
        sleeps: list[float] = []
        real_sleep = asyncio.sleep

        async def record_sleep(seconds: float) -> None:
            sleeps.append(seconds)
            await real_sleep(0)

        self.reconcile_outcomes = [False, False, True]
        await comms.lifecycle.start()
        retry = comms._receiver_task
        assert retry is not None
        monkeypatch.setattr(comms.asyncio, "sleep", record_sleep)
        # Two more checks after the one that worked: it is not sent again.
        while sleeps.count(comms.RECEIVER_RETRY_S) < 4 and not retry.done():
            await real_sleep(0)
        assert self.reconciles == [False, False, True]
        await comms.lifecycle.stop()

    async def test_a_start_the_hub_refused_is_retried_until_it_works(self, monkeypatch):
        """The hub answered (the reconcile worked) but the dongle was away: try again each minute."""
        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", lambda now_ms: asyncio.sleep(0))
        failures = iter(["The APRS SDR could not be reached", "The APRS SDR could not be reached"])
        monkeypatch.setattr(comms.aprs_receiver, "start_failure", lambda: next(failures, None))
        sleeps: list[float] = []
        real_sleep = asyncio.sleep

        async def record_sleep(seconds: float) -> None:
            sleeps.append(seconds)
            await real_sleep(0)

        monkeypatch.setattr(comms.asyncio, "sleep", record_sleep)
        await comms.lifecycle.start()
        while sleeps.count(comms.RECEIVER_RETRY_S) < 5 and not comms._receiver_task.done():
            await real_sleep(0)
        # The first try, then one for each check that found it still failing.
        assert self.reconciles == [True, True, True]
        await comms.lifecycle.stop()

    async def test_stop_cancels_a_pending_receiver_retry(self, monkeypatch):
        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", lambda now_ms: asyncio.sleep(0))
        self.reconcile_outcomes = [False]
        await comms.lifecycle.start()
        retry = comms._receiver_task
        assert retry is not None and not retry.done()
        await comms.lifecycle.stop()
        assert retry.cancelled()
        assert comms._receiver_task is None
        assert self.feed.stopped == 1

    async def test_start_runs_cleanup_immediately_and_stop_cancels_the_loop(self, monkeypatch):
        ran = asyncio.Event()

        async def cleanup_expired(now_ms: int) -> None:
            ran.set()

        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", cleanup_expired)

        await comms.lifecycle.start()
        task = comms._cleanup_task
        await asyncio.wait_for(ran.wait(), timeout=1)
        # Still alive: it is sleeping until the next daily run.
        assert task is not None and not task.done()

        await comms.lifecycle.stop()

        assert task.cancelled()
        assert comms._cleanup_task is None

    async def test_a_failed_cleanup_is_logged_and_the_loop_keeps_running(self, monkeypatch, caplog):
        ran = asyncio.Event()

        async def cleanup_expired(now_ms: int) -> None:
            ran.set()
            raise RuntimeError("db locked")

        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", cleanup_expired)

        with caplog.at_level(logging.ERROR, logger="sentinel_comms.module"):
            await comms.lifecycle.start()
            task = comms._cleanup_task
            await asyncio.wait_for(ran.wait(), timeout=1)
            await asyncio.sleep(0)
            assert task is not None and not task.done()
            await comms.lifecycle.stop()

        assert "APRS station cleanup failed" in caplog.text

    async def test_a_failed_cleanup_is_retried_after_a_minute_not_a_day(self, monkeypatch):
        """When Comms runs in its own container its first run can fall while
        core (which holds the retention setting) is still starting."""
        outcomes = iter([RuntimeError("core not up yet"), None, None])
        sleeps: list[float] = []

        async def cleanup_expired(now_ms: int) -> None:
            outcome = next(outcomes)
            if outcome is not None:
                raise outcome

        async def record_sleep(seconds: float) -> None:
            sleeps.append(seconds)
            if len(sleeps) == 2:
                raise asyncio.CancelledError

        monkeypatch.setattr(comms.aprs_store, "cleanup_expired", cleanup_expired)
        monkeypatch.setattr(comms.asyncio, "sleep", record_sleep)

        with pytest.raises(asyncio.CancelledError):
            await comms._daily_cleanup_loop()

        assert sleeps == [comms.CLEANUP_RETRY_S, comms.CLEANUP_INTERVAL_S]
        assert comms.CLEANUP_RETRY_S == 60
        assert comms.CLEANUP_INTERVAL_S == 24 * 60 * 60

    async def test_stop_without_start_is_a_no_op(self):
        await comms.lifecycle.stop()

        assert comms._cleanup_task is None
