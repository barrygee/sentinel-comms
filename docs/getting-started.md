# Getting started: Sentinel Comms

Sentinel Comms shows radio repeaters, APRS stations and a MeshCore mesh on live maps, heard by your own radios. This guide takes you from a fresh install to your first stations. Do each step in order, and check you see what it says before going on.

You need:

- Sentinel Comms installed and running. [How to install it](https://github.com/barrygee/sentinel-comms#install).
- An internet connection for step 3, to download maps. After that it works without one.
- For APRS (steps 5 and 6), an RTL-SDR dongle, plugged in, with an aerial for the 2 metre band. The higher the aerial, the more it hears.
- For the mesh (step 8), a MeshCore companion radio.

Repeaters need no radio. If they are all you want, stop after step 4.

## 1. Open Sentinel Comms

Open **http://localhost:8140** in your browser. From a phone or another computer, use this computer's IP address instead, such as `http://192.168.1.20:8140`.

**You should see:** the Sentinel Comms page, with a card saying **No map tiles downloaded**.

## 2. Set your location

1. Open **Settings**: the gear at the bottom right.
2. Go to **App Settings** and open **NAME & LOCATION**.
3. Under **Location**, type your latitude and longitude. To find them, right-click your home in Google Maps: the first line of the menu is the latitude, then the longitude.
4. Click **APPLY CHANGES**.

**You should see:** your latitude and longitude still there after you reload the page. The map opens on this place.

## 3. Download a map

1. In **Settings**, go to **App Settings**, open **MAP** and find **Offline Maps**.
2. Press **DRAW AREA** and draw on the map, or press **WHOLE WORLD**. The whole world needs up to 2.6 GB; a smaller area is quicker.
3. Press **DOWNLOAD**.

**You should see:** the download finish. When you close Settings, the map shows.

## 4. Find a repeater

1. Open the **FILTER** tab in the side panel. If you can't see the panel, the button at the bottom left opens it.
2. Choose **REPEATERS**, below **FILTER**.
3. Type a callsign, town, band or mode in the search box, or pick a repeater from the list. The list holds the repeaters in the part of the map you can see.

**You should see:** the repeater's details open, with its output and input frequencies, its tone and its modes. The list is built in and covers the UK. For the newest one, press **UPDATE NOW** in **Settings › COMMS › REPEATERS** while you have internet.

## 5. Set up your dongle

SDR Manager looks after the dongles. One runs on each computer, shared by all its Sentinel apps. In **Settings**, go to **SDR** and open **DEVICES**.

**If This machine is listed**, Sentinel Comms runs SDR Manager:

1. Go to **App Settings**, open **ACCESS** and find **SDR Manager Password**. Type a password of 8 characters or more twice, then click **SAVE PASSWORD**.
2. Go back to **SDR**, open **DEVICES**, and click the pencil beside your dongle.
3. Type a **NAME**, such as `APRS`. Leave **OUTPUT PORT** as it is, and click **APPLY CHANGES**.
4. Click **ADD** beside the dongle.

**If This machine is not listed**, another Sentinel app on this computer runs SDR Manager. Set the dongle up in that app, as above, then add it here:

1. Click **+ ADD A NEW SENTINEL HOST**.
2. Type `127.0.0.1` as the **IP address**, a **Label**, and the **SDR Manager password** you set in the other app. Leave **Port** at 8000.
3. Click **ADD**. A certificate fingerprint appears.
4. In the other app, go to **App Settings**, open **ACCESS** and find **Secure Connection**. If the fingerprint there is the same, click **TRUST AND ADD**.
5. Click **ADD** beside the dongle.

**You should see:** your dongle listed by its name, with its switch on and no **ADD** beside it any more. If it isn't listed, unplug it, plug it in again, and run `sentinel-comms doctor`.

## 6. Choose the dongle for APRS

1. In **Settings**, go to **COMMS**, open **APRS** and find **APRS SDR**.
2. Choose your dongle.
3. Outside the UK and Europe, type your country's frequency under **APRS Channel**. It starts at 144.800 MHz.
4. Click **APPLY CHANGES** and close Settings.
5. Choose **APRS**, below **FILTER** in the side panel.

**You should see:** the map, with stations on it as they are heard. Many send only every 10 to 30 minutes, so give it time. A station leaves the map 5 minutes after it was last heard; to keep it longer, change **APRS Retention** on the same settings page. Sentinel Comms keeps listening after you close the page.

If a yellow notice says the APRS SDR could not be reached, check that the dongle is plugged in and switched on in **Settings › SDR**. Sentinel Comms tries it again every minute.

If you already run a KISS TNC on your network, such as Direwolf, put its address under **KISS TNC** instead of choosing a dongle.

## 7. See how a station reached you

1. Click a station on the map, or pick it from the list. The buttons under **APRS** show one kind at a time, such as weather.
2. Look under **ROUTE** in its details.

**You should see:** the packet's way drawn on the map from the station, through each digipeater that passed it on, to you, then fading. Packets also move across the map like this as they are heard. A dashed line means part of the way isn't known.

## 8. Add a MeshCore radio

1. Disconnect the radio from your phone: it talks to one app at a time.
2. In **Settings**, go to **COMMS**, open **MESHCORE** and then **COMPANION RADIO**.
3. Click **+ ADD A COMPANION RADIO**, then **SCAN**, and choose your radio. On Linux, type its **PIN** too: six digits, on the radio's screen.
4. Click **APPLY CHANGES** and close Settings.
5. Choose **MESHCORE**, below **FILTER** in the side panel.

**You should see:** the mesh's nodes on the map as they are heard. **All Traffic**, **Channels**, **Direct Messages** and **Nodes**, below **MESHCORE**, open lists beside the map.

[Connecting a MeshCore radio](https://github.com/barrygee/sentinel-platform/blob/main/docs/meshcore-radio.md) covers Bluetooth permissions, USB, and transmitting messages, which is off until you set a login for it. In its commands, type `sentinel-comms` where it says `sentinel`, but keep `sentinel` as the account's name in `usermod`.

## Everyday use

On Linux, starting, stopping and restarting need `sudo`; on a Mac, leave it out.

| To | Run |
| --- | --- |
| Start | `sudo sentinel-comms start` |
| Stop | `sudo sentinel-comms stop` (your settings are kept) |
| Update | `sentinel-comms update` |
| See what's wrong | `sentinel-comms status`, then `sentinel-comms doctor` |
| Read the log | `sentinel-comms logs` |

For backups, HTTPS and removing it, see the [README](https://github.com/barrygee/sentinel-comms#everyday-use).
