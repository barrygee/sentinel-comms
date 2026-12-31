# Sentinel Comms

See the radio activity around you on a live map, off grid. Sentinel Comms has three maps:

- **APRS:** stations, weather, objects and messages heard by your own radio, and the way each one reached you.
- **Repeaters:** the UK's amateur radio repeaters, with their frequencies, tones and modes. The list is built in.
- **Mesh:** the MeshCore mesh your companion radio hears: its nodes, packets and messages. You can send messages too, once you turn that on.

It reads no live feeds from the internet, which it uses only when you ask it to download map areas or a newer repeater list. Repeaters need no radio. APRS needs an RTL-SDR dongle with an aerial for the 2 metre band (144.800 MHz in the UK and Europe), or a KISS TNC on your network. Mesh needs a MeshCore companion radio or an MQTT broker.

Sentinel Comms is one section of [Sentinel](https://github.com/barrygee/Sentinel) as an app of its own, built on [sentinel-platform](https://github.com/barrygee/sentinel-platform).

## Install

You need Git, and one of:

- **Linux:** Debian, Ubuntu or Raspberry Pi OS 64-bit, on x86_64 or arm64.
- **Mac:** Apple Silicon, with [Homebrew](https://brew.sh).

Run these as yourself, not with `sudo`. `install.sh` asks for your password when a step needs it:

```bash
sudo mkdir -p /opt/sentinel-comms && sudo chown "$USER" /opt/sentinel-comms
git clone https://github.com/barrygee/sentinel-comms.git /opt/sentinel-comms
cd /opt/sentinel-comms
./install.sh
```

Open **http://localhost:8140**. From another device, use this computer's address instead, such as `http://192.168.1.20:8140`.

The first install takes longest, as it builds the APRS decoder (Direwolf) and the dongle driver. Both stay in this folder. Sentinel Comms then starts by itself when the computer starts (Linux) or when you log in (Mac). `./install.sh --help` lists the options, and [Installing Sentinel](https://github.com/barrygee/sentinel-platform/blob/main/docs/native-install.md) explains them.

## First settings

Open **Settings**, the gear at the bottom right:

1. **App Settings › NAME & LOCATION:** set your latitude and longitude, then **APPLY CHANGES**.
2. **App Settings › MAP › Offline Maps:** draw an area, or press **WHOLE WORLD**.
3. **For APRS:** set up your dongle under **SDR › DEVICES** and press **ADD** beside it ([below](#your-dongle)). Then choose it under **COMMS › APRS › APRS SDR**, and **APPLY CHANGES**. If you have a KISS TNC instead, put its address under **KISS TNC**.
4. **For Mesh:** add your radio under **COMMS › MESHCORE › Companion Radio** ([below](#your-meshcore-radio)).

Outside the UK and Europe, change **COMMS › APRS › APRS Channel** to your own country's.

The [Getting started guide](docs/getting-started.md) goes through this step by step, up to your first stations. It is also inside the app, at `/getting-started/`.

## Your dongle

SDR Manager looks after the dongles. **One runs on each computer**, on port 8000, started by the first Sentinel app installed that uses a radio.

- **Sentinel Comms runs it:** the dongle is under **SDR › DEVICES › This machine**. Set a password under **App Settings › ACCESS › SDR Manager Password**, name the dongle with its pencil, then press **ADD** beside it.
- **Another Sentinel app already runs it:** set the dongle up there. In Sentinel Comms, press **+ ADD A NEW SENTINEL HOST** and give `127.0.0.1`, port 8000 and that app's SDR Manager password. Then compare the certificate fingerprint with the one in that app, under **App Settings › ACCESS › Secure Connection**, and press **TRUST AND ADD**. Last, press **ADD** beside the dongle. If you later uninstall that app, run `./install.sh` here again, and Sentinel Comms takes the dongles over.
- **The dongle is on another computer:** add that computer the same way, by its address.

**A dongle serves one app at a time.** Sentinel Comms keeps its dongle on the APRS channel all the time, even with no page open, so the map is ready when you come back. To get the dongle back, set **APRS SDR** to **Not set**. To use APRS and another radio feature together, use two dongles.

## Your MeshCore radio

A MeshCore companion radio connects over Bluetooth, USB or your network, and talks to one app at a time, so disconnect it from your phone first. [Connecting a MeshCore radio](https://github.com/barrygee/sentinel-platform/blob/main/docs/meshcore-radio.md) covers the PIN, permissions, USB and transmitting. In it, read `sentinel-comms` for `sentinel` in commands and service names, but leave the `sentinel` account's name as it is.

Transmitting is off until you set a login for it. Keeping within your country's rules is up to you.

## Everyday use

On Linux, put `sudo` before the commands marked *. On a Mac, none need it.

| To | Run |
|---|---|
| Start, stop or restart * | `sentinel-comms start`, `sentinel-comms stop`, `sentinel-comms restart` |
| See whether it is running | `sentinel-comms status` |
| Find out what is wrong | `sentinel-comms doctor` |
| Read the log | `sentinel-comms logs` |
| Switch the APRS decoder on, if it is off * | `sentinel-comms decoders enable aprs` |
| Remove a forgotten transmit login * | `sentinel-comms reset-transmit-login` |
| Change a setting in `sentinel.env` * | `sentinel-comms config edit`, then `sentinel-comms restart` |
| Update | `sentinel-comms update` |

An update keeps your data. Reload the page in your browser afterwards.

**Backup:** your data is in `data/` and `sentinel.env`, in the install folder. Stop the app before you copy them.

**HTTPS:** the page is also on `https://localhost:8142`. Each device must trust its certificate once: follow [HTTPS](https://github.com/barrygee/sentinel-platform/blob/main/docs/https.md), using port 8142 where it says 8444, 8140 where it says 8080, and `sentinel-comms` for `sentinel`.

**Beside other Sentinel apps:** Sentinel Comms has its own command, services, data and ports (8140 to 8149), so it can run on the same computer as Sentinel or its other apps.

## Uninstall

This deletes your data and settings too. Add `--keep-data` to keep them.

```bash
sentinel-comms uninstall             # on Linux: sudo sentinel-comms uninstall
sudo rm /usr/local/bin/sentinel-comms
```

Then delete `/opt/sentinel-comms`, unless you kept your data, which is in it. On Linux the `sentinel` account stays, as other Sentinel apps may use it.

## Development

You need [uv](https://docs.astral.sh/uv/) and Node 24 or 25. Work in a separate clone from the installed one. If the app is installed on the same computer, stop it first, as both use port 8140.

```bash
git clone --recurse-submodules https://github.com/barrygee/sentinel-comms.git
cd sentinel-comms
uv sync
npm ci
```

| Task | Command |
|---|---|
| Run it | `uv run sentinel dev`, then open http://127.0.0.1:8140 |
| Hot reload for the web app | `npm run dev` as well, then open http://localhost:5173 |
| Build the web app | `npm run build`, then commit `spa-dist/` |
| Backend tests and checks | `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run lint-imports --config pyproject.toml` |
| Web tests and checks | `npm run lint`, `npm run typecheck`, `npm run test:coverage` |
| Browser and accessibility tests | `npx playwright install chromium` once, then `npm run test:e2e`, which tests the last build |

- **Deployment build:** none beyond `npm run build`. `./install.sh` serves the committed `spa-dist/`, so installing needs no Node.
- **Database:** SQLite. The app creates and updates its tables when it starts, so there is no migration step.
- **Docker:** not used. The app runs directly on the machine, under systemd or launchd.

The Comms section is in `section/`, and the MeshCore map it shows is in `meshcore/`. The shared platform is the `sentinel/` submodule: change it in [its own repo](https://github.com/barrygee/sentinel-platform). [CLAUDE.md](CLAUDE.md) has the project's rules and how to move to a newer platform.

## Licence and disclaimer

Open source under the [Apache License 2.0](LICENSE). Copyright 2026 Barry Gee and the Sentinel contributors. Keep the [NOTICE](NOTICE) file with any copy you share; it also lists the third-party software and data. One part has another licence: the APRS decoder, in the platform, is under the GPL v3 or later.

Provided "as is", without warranty of any kind. Positions and messages may be delayed, inaccurate or incomplete: **do not use Sentinel Comms for navigation, emergencies or any safety-of-life purpose.** Make sure your use of radio follows the law where you are.
