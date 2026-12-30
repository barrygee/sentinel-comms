# CLAUDE.md

`sentinel-comms` is the standalone Sentinel Comms app: the Comms section (APRS, UK repeaters and the MeshCore live map)
on the shared platform, `sentinel-platform`, mounted as a git submodule at `sentinel/` and pinned to a tag.

**Status: complete as an app of its own**: the backend, the web app and the native install. The other sections are still being split out of
Sentinel. The plan and the handoff are in the platform repo: `docs/split/PLAN.md` and `docs/split/HANDOFF.md`, newest on its `main`, not in the pinned submodule.

## Rules
- `~/code/Sentinel` is the original app and is **read-only**.
- Never edit files in `sentinel/`: change the platform in its own repo, tag it, then move the pin here.
- Comms imports the platform's `backend` and MeshCore, and nothing else: no other section, hub, docs or composer.
  MeshCore (`sentinel_meshcore`) imports nothing from Sentinel, so it can also run alone. import-linter checks both.
- Comms starts and stops its decoder only through the bus (`services/aprs_receiver.py`), and tries the chosen SDR again
  every minute while its last start failed (`module.py`). `GET /api/comms/aprs/stations` gives the reason in `receiverError`,
  which `CommsSourceNotice.vue` shows on the map.
- The APRS parser is the platform's, `backend.platform.aprs_packet`, because its decoder uses it too.
- Core checks the `comms.mesh*` settings with its own copy of MeshCore's rules. Change both together:
  `test_mesh_settings_contract.py` compares them.
- A new API route also needs a rule in the platform's `backend/security/guard-policy.json`, or the app won't start.
- Comms runs without the SDR section. It tunes a radio only for its APRS decoder. In the web app, hide anything else that
  tunes or records while `useListening().available` is false.
- `spa-dist/` is committed, because an install serves it: run `npm run build` and commit the result with every web change.
- Feature branches, Conventional Commits, PRs. No tests until the owner confirms at push time.

## Where things are
| Path | What |
|---|---|
| `section/backend/` | `sentinel_comms` and its tests |
| `section/backend/sentinel_comms/data/uk_repeaters.json` | The bundled repeater list. `refresh_repeaters.py` regenerates it |
| `section/frontend/` | `@sentinel/section-comms` |
| `meshcore/backend/` | `sentinel_meshcore`, the MeshCore live map's backend, and its tests |
| `meshcore/frontend/` | `@sentinel/meshcore`, its map and panels. The section imports it |
| `e2e/` | Browser and accessibility specs, with a stubbed API (`support/commsApp.ts`, on the platform's stubs) |
| `spa-dist/` | The built web app |
| `package.json`, `package-lock.json` | The npm workspace: the section's and MeshCore's packages and the platform's. Run `npm` from here |
| `sentinel-app.json` | The app's id, title, ports (8140 to 8149), components and decoders |
| `pyproject.toml`, `uv.lock` | One venv for the whole app, at the platform's tested versions |
| `conftest.py`, `app_tests/` | Loads the platform's test fixtures from the submodule; the tests of the app's own files |
| `install.sh` | A copy of the platform's `scripts/install/app-install.sh` |
| `docs/getting-started.md` | The guide the app shows at `/getting-started/`. Links must be full `https://` addresses |
| `README.md` | For users: install, first settings, the radios, everyday commands. Update it when any of them change |

## Commands
```bash
git submodule update --init          # fetch the platform
uv sync                              # make .venv/
uv run sentinel dev                  # http://127.0.0.1:8140, data in .dev-data/
uv run pytest
uv run ruff check . && uv run ruff format --check .
uv run lint-imports --config pyproject.toml

npm ci                               # Node 24 or 25
npm run dev                          # hot reload on :5173; needs `sentinel dev` running
npm run build                        # writes spa-dist/
npm run lint && npm run typecheck
npm run test:coverage                # both packages, held at 100%
npm run test:e2e                     # tests spa-dist/, so build first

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
command), match the `decoders` group to the platform's, and run `uv lock`. For npm, copy any change to the platform's `overrides` into `package.json` (npm reads them only
from the root) and run `npm install`. Then run `npm run build` and the checks above.

`npm install` on a Mac drops `@emnapi/core` and `@emnapi/runtime` from `package-lock.json`, which Linux needs. Copy both
entries back from `sentinel/package-lock.json`.
