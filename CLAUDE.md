# CLAUDE.md

`sentinel-comms` is the standalone Sentinel Comms app: the Comms section (APRS, UK repeaters and the MeshCore live map)
on the shared platform, `sentinel-platform`, mounted as a git submodule at `sentinel/` and pinned to a tag.

**Status: the backend runs; the web app doesn't yet.** `section/frontend` and `meshcore/frontend` are as they were in Sentinel.
The web app, `spa-dist/`, install, CI, README and guide are step 17 of the split. The plan and the handoff are in the
platform repo: `docs/split/PLAN.md` and `docs/split/HANDOFF.md`, newest on its `main`, not in the pinned submodule.

## Rules
- `~/code/Sentinel` is the original app and is **read-only**.
- Never edit files in `sentinel/`: change the platform in its own repo, tag it, then move the pin here.
- Comms imports the platform's `backend` and MeshCore, and nothing else: no other section, hub, docs or composer.
  MeshCore (`sentinel_meshcore`) imports nothing from Sentinel, so it can also run alone. import-linter checks both.
- Comms starts and stops its decoder only through the bus (`services/aprs_receiver.py`), and tries the chosen SDR again
  every minute while its last start failed (`module.py`). `GET /api/comms/aprs/stations` gives the reason in `receiverError`.
- The APRS parser is the platform's, `backend.platform.aprs_packet`, because its decoder uses it too.
- Core checks the `comms.mesh*` settings with its own copy of MeshCore's rules. Change both together:
  `test_mesh_settings_contract.py` compares them.
- A new API route also needs a rule in the platform's `backend/security/guard-policy.json`, or the app won't start.
- Comms runs without the SDR section. It tunes a radio only for its APRS decoder. In the web app, hide anything else that
  tunes or records while `useListening().available` is false.
- Feature branches, Conventional Commits, PRs. No tests until the owner confirms at push time.

## Where things are
| Path | What |
|---|---|
| `section/backend/` | `sentinel_comms` and its tests |
| `section/backend/sentinel_comms/data/uk_repeaters.json` | The bundled repeater list. `refresh_repeaters.py` regenerates it |
| `section/frontend/` | `@sentinel/section-comms` (not built here yet) |
| `meshcore/backend/` | `sentinel_meshcore`, the MeshCore live map's backend, and its tests |
| `meshcore/frontend/` | `@sentinel/meshcore`, its map and panels (not built here yet) |
| `sentinel-app.json` | The app's id, title, ports (8140 to 8149), components and decoders |
| `pyproject.toml`, `uv.lock` | One venv for the whole app, at the platform's tested versions |
| `conftest.py`, `app_tests/` | Loads the platform's test fixtures from the submodule; the tests of the app's own files |
| `install.sh` | A copy of the platform's `scripts/install/app-install.sh` |

## Commands
```bash
git submodule update --init          # fetch the platform
uv sync                              # make .venv/
uv run sentinel dev                  # http://127.0.0.1:8140, data in .dev-data/
uv run pytest
uv run ruff check . && uv run ruff format --check .
uv run lint-imports --config pyproject.toml

PYTHONPATH=sentinel uv run python -m sentinel_comms.refresh_repeaters   # downloads from ukrepeater.net
```

## APRS without a dongle
SDR Manager can pretend to have two dongles, so the app runs without touching real ones. Use a port other than 8000,
which an installed Sentinel's SDR Manager has, and an internal range other than 14000, where real dongles' `rtl_tcp` listens:

```bash
SDR_MANAGER_LOCAL_HARDWARE=fake SDR_MANAGER_LOCAL_INTERNAL_PORT_BASE=15000 SDR_MANAGER_LOCAL_HTTP_PORT=8149 uv run sentinel run sdr-manager-local
SDR_MANAGER_LOCAL_HTTP_PORT=8149 uv run sentinel run app
```

`sentinel dev --with-local-sdrs` runs both too, but doesn't forward `/api/sdr-manager/local/*`, so the dongles can't be set up in its Settings.

The decoder is a process of its own. It needs aprslib, and Direwolf from the platform's build script:

```bash
uv sync --group decoders
sentinel/scripts/install/decoders/build-direwolf.sh
PATH="$PWD/sentinel/.native/bin:$PATH" uv run --group decoders sentinel run decoder aprs
```

A pretend dongle can be added and chosen, but sends no signal. To see stations, serve `rtl_tcp` with APRS
(1200 baud AFSK, FM) on 144.800 MHz, and add its host and port as a radio. The request guard answers `curl` with 404 unless it sends
`Sec-Fetch-Site: same-origin`, as a browser does.

## MeshCore on its own
`python -m sentinel_meshcore` starts its own server at once, whatever arguments it gets, on `127.0.0.1:8000`. That is
SDR Manager's port, so on a machine running Sentinel it takes SDR Manager's local requests. Give it another:

```bash
MESHCORE_PORT=8148 uv run python -m sentinel_meshcore
```

## Moving the platform pin
Check out the new tag in `sentinel/`, refresh `constraint-dependencies` in `pyproject.toml` (its comment gives the
command), match the `decoders` group to the platform's, and run `uv lock`.
