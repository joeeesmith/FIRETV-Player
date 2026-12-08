# IPTV Player for Fire TV

Fire TV / Android TV version of IPTV Player: a player for Xtream Codes-compatible services. It doesn't include any channels; you sign in with your own provider details on first launch.

## Install with Downloader

1. On the Fire TV, go to **Settings → My Fire TV → Developer options** and allow **Install unknown apps** for **Downloader**. If Developer options is missing, go to **Settings → My Fire TV → About** and press OK on the device name 7 times.
2. Open **Downloader** and enter:
   `https://github.com/joeeesmith/firetv-player/releases/latest/download/IPTV-Player.apk`
3. Choose **Install**. After it installs, you can delete the APK to save space.

To update, enter the same link again. Every build is signed with the same key, so updates install over the old version and keep your login and favourites.

## Remote controls

| Where | Button | Action |
|---|---|---|
| Menus | ▲ ▼ ◀ ▶ | Move |
| Menus | OK | Open / play |
| Menus | ☰ Menu | Add to or remove from Favourites |
| Menus | Back | Go back (press twice on Home to exit) |
| Live TV | ▲ ▼ | Previous / next channel |
| Live TV | OK | Show what's on now and next |
| Films & episodes | ◀ ▶ | Back 10 s / forward 30 s (hold to go faster) |
| Films & episodes | OK or ⏯ | Pause / play |
| Player | ☰ Menu | Audio track, subtitles, picture size |
| Player | Back | Stop watching |

## How it's built

* `app/src/main/assets/www/`: the TV interface. `core.js` is the same shared logic as the Mac app (language filter, favourites, resume, Match Finder rules).
* `MainActivity.kt`: native loading screen (UP THE SAINTS + bouncing ball) and the WebView hosting the interface.
* `Bridge.kt`: streams provider data straight into the interface and caches the catalogue on the device, so the app opens instantly from cache.
* `Guide.kt`: downloads and parses the full TV guide as a stream (low memory) for Match Finder.
* `PlayerActivity.kt`: ExoPlayer (Media3), which plays HLS, MPEG-TS, MKV, MP4 and Dolby audio using the Fire TV's hardware decoders. It also handles fast channel zapping, automatic reconnect and resume.
* `Xtream.kt`: sign-in, URL building, and encrypted storage of your login using the Android Keystore.

GitHub Actions builds `IPTV-Player.apk` on every push to `main` and publishes it as the latest release.
