# Halo Play — source

A Mac IPTV player for Xtream Codes-compatible services. It's built with Electron, so no Xcode is needed. Its shared core is written to be reused by the Fire TV app.

```
core/core.js        Shared logic (no UI): Xtream API, parsing, ALL/ENG filter, library, search,
                    favourites/history/resume, next episode, live capabilities, log redaction
main/               Electron main process: Keychain-encrypted credentials (safeStorage), API bridge,
                    local storage, menus, external-player hand-off
renderer/           Interface + PlayerEngine (hls.js for .m3u8, mpegts.js for live .ts, native for MP4)
test/core.test.js   Core unit tests:  npm test
build/package-mac.js  Builds dist/Halo Play-darwin-{arm64,x64}
```

**Develop:** `npm install`, then `npm start`. `LocalTestConfig.json` in the project root pre-fills the login screen. It's git-ignored and never packaged.

**Build:** `npm run package:mac`. Before distributing the app, sign and notarise it with a Developer ID.

**Fire TV (phase 2):** `core/core.js` runs unchanged in an Android WebView (Capacitor). The TV interface and ExoPlayer (Media3) playback are separate pieces made for the TV, as the spec asks.
