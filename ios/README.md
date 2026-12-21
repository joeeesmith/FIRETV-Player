# Halo Play for iPhone and iPad

The app is a thin Swift shell (`HaloPlay/`) around the same interface as the Mac app (`www/`).
GitHub Actions builds it (`.github/workflows/ios.yml`) and uploads each build to TestFlight —
no Mac or Xcode needed.

- `www/ios-bridge.js` — the API the shared interface expects, implemented for iOS.
- `HaloPlay/WebViewController.swift` — hosts the interface, serves `app://local/`, proxies provider requests, Keychain/files.
- `HaloPlay/PlayerViewController.swift` + `Engines.swift` — native player (AVPlayer for HLS/MP4 with AirPlay and
  picture-in-picture; VLC for MKV/AVI/TS), skip credits, next episode, automatic recovery.
- `sync-www.sh /path/to/mac-app` — copies the shared interface from the Mac app source.

Secrets needed for TestFlight: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `APPLE_TEAM_ID`.
